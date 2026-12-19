import net from "node:net";
import { decodeEntities, htmlToMarkdown, markdownToPlainText } from "../utils/markdown.js";

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
};

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    return low === "::1" || low === "::" || low.startsWith("fc") || low.startsWith("fd") || low.startsWith("fe80");
  }
  return false;
}

export function assertSafeHttpUrl(rawUrl) {
  const u = new URL(rawUrl);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error(`Unsupported protocol: ${u.protocol}`);
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".") || isPrivateIp(host)) {
    throw new Error(`Blocked or invalid host: ${host}`);
  }
  return u;
}

export function parseSubstackTarget(raw) {
  const str = typeof raw === "string" ? raw.trim() : String(raw?.url || raw?.publication || "").trim();
  if (!str) throw new Error("Empty Substack target");

  // Support bare handle like "@lenny" or "importai" -> https://importai.substack.com
  let normalized = str;
  if (!normalized.includes(".") && !normalized.includes("://")) {
    const handle = normalized.replace(/^@/, "").replace(/[^a-zA-Z0-9-]/g, "");
    if (!handle) throw new Error(`Invalid handle: ${str}`);
    normalized = `https://${handle}.substack.com`;
  } else if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized.replace(/^\/+/, "")}`;
  }

  const u = assertSafeHttpUrl(normalized);
  const postMatch = u.pathname.match(/\/p\/([^/?#]+)/i);

  return {
    input: str,
    origin: u.origin,
    host: u.hostname.toLowerCase(),
    postSlug: postMatch ? postMatch[1] : null,
  };
}

async function fetchJson(url, timeoutMs = 12_000, retries = 2) {
  let lastStatus = 0;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, { headers: HEADERS, signal: controller.signal, redirect: "follow" });
      lastStatus = resp.status;
      if ((resp.status === 429 || resp.status === 502 || resp.status === 503 || resp.status === 504) && attempt < retries) {
        const retryAfterSec = Number(resp.headers.get("retry-after"));
        const delayMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(4000, retryAfterSec * 1000)
            : 700 * (attempt + 1);
        await resp.body?.cancel?.();
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      if (!resp.ok) return { ok: false, status: resp.status, data: null };
      const data = await resp.json();
      return { ok: true, status: resp.status, data };
    } catch (err) {
      if (attempt === retries) return { ok: false, status: lastStatus, data: null, error: err?.message };
      await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, status: lastStatus, data: null };
}

export function normalizeSubstackPost(raw, pubOrigin, pubHost, { includeBodyMarkdown = true, includeBodyHtml = false, maxMarkdownChars = 25_000 } = {}) {
  const bylines = Array.isArray(raw.publishedBylines) ? raw.publishedBylines : [];
  const authors = bylines.map((b) => ({
    name: b.name || null,
    handle: b.handle || null,
    bio: b.bio || null,
    twitter: b.twitter_screen_name ? `https://x.com/${b.twitter_screen_name}` : null,
  }));

  const bodyHtml = raw.body_html || "";
  const bodyMarkdown = includeBodyMarkdown && bodyHtml ? htmlToMarkdown(bodyHtml, maxMarkdownChars) : null;
  const bodyText = bodyMarkdown ? markdownToPlainText(bodyMarkdown, maxMarkdownChars) : null;
  const wordCount =
    Number.isFinite(Number(raw.wordcount)) && Number(raw.wordcount) > 0
      ? Number(raw.wordcount)
      : bodyText
        ? bodyText.split(/\s+/).filter(Boolean).length
        : null;

  const reactionTotal =
    typeof raw.reaction_count === "number"
      ? raw.reaction_count
      : raw.reactions && typeof raw.reactions === "object"
        ? Object.values(raw.reactions).reduce((acc, v) => acc + (Number(v) || 0), 0)
        : 0;

  const audience = raw.audience || "everyone";
  const isPaywalled = audience !== "everyone" || Boolean(raw.truncated_body_text && !bodyHtml);

  const rec = {
    postId: `substack:${pubHost}:${raw.id || raw.slug}`,
    publicationDomain: pubHost,
    publicationId: raw.publication_id ?? null,
    slug: raw.slug || null,
    title: decodeEntities(raw.title || ""),
    subtitle: raw.subtitle ? decodeEntities(raw.subtitle) : null,
    type: raw.type || "newsletter",
    audience,
    isPaywalled,
    publishedAt: raw.post_date || null,
    authorName: authors[0]?.name || null,
    authors,
    reactions: reactionTotal,
    commentCount: Number(raw.comment_count || 0),
    restacks: Number(raw.restacks || 0),
    wordCount,
    readingTimeMin: wordCount ? Math.max(1, Math.round(wordCount / 220)) : null,
    coverImage: raw.cover_image || null,
    podcastUrl: raw.podcast_url || null,
    canonicalUrl: raw.canonical_url || (raw.slug ? `${pubOrigin}/p/${raw.slug}` : pubOrigin),
    excerpt: raw.truncated_body_text ? decodeEntities(raw.truncated_body_text).slice(0, 600) : bodyText ? bodyText.slice(0, 600) : null,
    bodyMarkdown,
  };

  if (includeBodyHtml) {
    rec.bodyHtml = bodyHtml || null;
  }

  return rec;
}

export async function scrapeSubstackTarget(target, opts = {}) {
  const {
    sort = "new",
    maxPosts = 25,
    includeBodyMarkdown = true,
    includeBodyHtml = false,
    maxMarkdownChars = 25_000,
    freeOnly = false,
    keyword = "",
    publishedAfter = "",
    timeoutMs = 12_000,
  } = opts;

  const afterTs = publishedAfter ? Date.parse(publishedAfter) : NaN;
  const kwLower = String(keyword || "").trim().toLowerCase();

  // Direct single post URL mode (/p/slug)
  if (target.postSlug) {
    const res = await fetchJson(`${target.origin}/api/v1/posts/${encodeURIComponent(target.postSlug)}`, timeoutMs);
    if (!res.ok || !res.data || !res.data.slug) return { matched: false, posts: [] };
    return {
      matched: true,
      posts: [normalizeSubstackPost(res.data, target.origin, target.host, { includeBodyMarkdown, includeBodyHtml, maxMarkdownChars })],
    };
  }

  // Archive pagination mode (uses Substack 2026 cursor pagination: ?sort=new&limit=N&cursor=...)
  const rawSummaries = [];
  const pageLimit = Math.min(50, Math.max(12, maxPosts));
  let nextCursor = null;
  let matched = false;

  for (let page = 0; page < 20 && rawSummaries.length < maxPosts * 2; page++) {
    const cursorParam = nextCursor ? `&cursor=${encodeURIComponent(nextCursor)}` : "";
    const url = `${target.origin}/api/v1/archive?sort=${encodeURIComponent(sort)}&limit=${pageLimit}${cursorParam}`;
    const res = await fetchJson(url, timeoutMs);
    if (!res.ok || !res.data) break;

    const batch = Array.isArray(res.data) ? res.data : Array.isArray(res.data.posts) ? res.data.posts : null;
    if (!batch) break;
    matched = true;
    if (batch.length === 0) break;

    let stoppedByDate = false;
    for (const item of batch) {
      if (freeOnly && item.audience && item.audience !== "everyone") continue;
      if (Number.isFinite(afterTs) && item.post_date) {
        const postTs = Date.parse(item.post_date);
        if (Number.isFinite(postTs) && postTs < afterTs) {
          if (sort === "new") stoppedByDate = true;
          continue;
        }
      }
      if (kwLower) {
        const hay = `${item.title || ""} ${item.subtitle || ""} ${item.truncated_body_text || ""}`.toLowerCase();
        if (!hay.includes(kwLower)) continue;
      }
      rawSummaries.push(item);
      if (rawSummaries.length >= maxPosts) break;
    }

    nextCursor = !Array.isArray(res.data) ? res.data.nextCursor || null : null;
    if (rawSummaries.length >= maxPosts || stoppedByDate || !nextCursor || batch.length < pageLimit) break;
  }

  if (!matched) return { matched: false, posts: [] };

  const selected = rawSummaries.slice(0, maxPosts);
  const needFullBody = includeBodyMarkdown || includeBodyHtml;

  if (!needFullBody) {
    return {
      matched: true,
      posts: selected.map((item) =>
        normalizeSubstackPost(item, target.origin, target.host, { includeBodyMarkdown: false, includeBodyHtml: false })
      ),
    };
  }

  // Hydrate full post bodies concurrently (max 5 parallel per publication to be polite)
  const hydrated = new Array(selected.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(5, selected.length) }, async () => {
    while (cursor < selected.length) {
      const idx = cursor++;
      const summaryItem = selected[idx];
      let full = summaryItem;
      if (summaryItem.slug && !summaryItem.body_html) {
        const detail = await fetchJson(`${target.origin}/api/v1/posts/${encodeURIComponent(summaryItem.slug)}`, timeoutMs);
        if (detail.ok && detail.data) {
          full = { ...summaryItem, ...detail.data };
        }
      }
      hydrated[idx] = normalizeSubstackPost(full, target.origin, target.host, {
        includeBodyMarkdown,
        includeBodyHtml,
        maxMarkdownChars,
      });
    }
  });
  await Promise.all(workers);

  return { matched: true, posts: hydrated.filter(Boolean) };
}
