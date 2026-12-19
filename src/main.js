/**
 * Apify Pay-Per-Event + MCP Actor entrypoint:
 * Substack Newsletter Archive & Full-Text Markdown API ($1.00 / 1k posts).
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { Actor, log } from "apify";
import { parseSubstackTarget, scrapeSubstackTarget } from "./adapters/substack.js";

const DEFAULT_SAMPLE_PUBLICATIONS = [
  "https://www.lennysnewsletter.com",
  "https://www.oneusefulthing.org",
];

async function safeCharge(eventName, count = 1) {
  if (!count || count <= 0) return { eventChargeLimitReached: false };
  try {
    if (typeof Actor.charge === "function") {
      return (await Actor.charge({ eventName, count })) || { eventChargeLimitReached: false };
    }
  } catch (err) {
    log.debug(`PPE charge skipped locally (${eventName} x${count}): ${err.message}`);
  }
  return { eventChargeLimitReached: false };
}

export function coerceTargetList(val) {
  if (Array.isArray(val)) return val;
  if (typeof val === "string" && val.trim()) {
    return val
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

export async function runActor() {
  await Actor.init();
  try {
    let input = {};
    try {
      input = (await Actor.getInput()) || {};
    } catch (err) {
      log.info("No INPUT record found; running built-in 2-publication sample.", { reason: err?.message });
    }

    const rawList = [
      ...coerceTargetList(input.publications),
      ...coerceTargetList(input.postUrls),
      ...coerceTargetList(input.startUrls),
      ...coerceTargetList(input.publication),
      ...coerceTargetList(input.url),
    ];
    const targetsRaw = rawList.length > 0 ? rawList : DEFAULT_SAMPLE_PUBLICATIONS;

    const sort = input.sort === "top" ? "top" : "new";
    const maxPostsPerPublication = Math.max(1, Math.min(500, Number(input.maxPostsPerPublication) || 10));
    const maxTotalPosts = Math.max(1, Math.min(10_000, Number(input.maxTotalPosts) || 100));
    const includeBodyMarkdown = input.includeBodyMarkdown !== false;
    const includeBodyHtml = Boolean(input.includeBodyHtml);
    const maxMarkdownChars = Math.max(500, Math.min(100_000, Number(input.maxMarkdownChars) || 25_000));
    const freeOnly = Boolean(input.freeOnly);
    const keyword = input.keyword || "";
    const publishedAfter = input.publishedAfter || "";
    const concurrency = Math.max(1, Math.min(8, Number(input.concurrency) || 3));
    const timeoutMs = Math.max(5000, Math.min(25_000, Number(input.timeoutMs) || 12_000));

    log.info(`Starting Substack pure-HTTP extraction for ${targetsRaw.length} target(s)`, {
      sort,
      maxPostsPerPublication,
      maxTotalPosts,
      includeBodyMarkdown,
      freeOnly,
    });

    const summary = {
      targetsRequested: targetsRaw.length,
      targetsMatched: 0,
      targetsFailed: 0,
      postsReturned: 0,
      freePostsCount: 0,
      paywalledPostsCount: 0,
      billableEventsCharged: 0,
      startedAt: new Date().toISOString(),
    };

    const seenIds = new Set();
    let cursor = 0;
    let budgetExhausted = false;

    const workers = Array.from({ length: Math.min(concurrency, targetsRaw.length) }, async () => {
      while (cursor < targetsRaw.length && summary.postsReturned < maxTotalPosts && !budgetExhausted) {
        const raw = targetsRaw[cursor++];
        try {
          const target = parseSubstackTarget(raw);
          const remaining = maxTotalPosts - summary.postsReturned;
          const res = await scrapeSubstackTarget(target, {
            sort,
            maxPosts: Math.min(maxPostsPerPublication, remaining),
            includeBodyMarkdown,
            includeBodyHtml,
            maxMarkdownChars,
            freeOnly,
            keyword,
            publishedAfter,
            timeoutMs,
          });

          if (!res.matched || res.posts.length === 0) {
            summary.targetsFailed++;
            continue;
          }
          summary.targetsMatched++;

          const batch = [];
          for (const post of res.posts) {
            if (summary.postsReturned + batch.length >= maxTotalPosts) break;
            if (seenIds.has(post.postId)) continue;
            seenIds.add(post.postId);
            batch.push(post);
          }

          if (batch.length > 0 && !budgetExhausted) {
            summary.postsReturned += batch.length;
            for (const p of batch) {
              if (p.isPaywalled) summary.paywalledPostsCount++;
              else summary.freePostsCount++;
            }
            await Actor.pushData(batch);
            const chargeRes = await safeCharge("post-extracted", batch.length);
            summary.billableEventsCharged += batch.length;
            if (chargeRes?.eventChargeLimitReached) {
              budgetExhausted = true;
              log.info("Max total charge budget reached; stopping Substack extraction cleanly.");
            }
          }
        } catch (err) {
          summary.targetsFailed++;
          log.warning(`Substack extraction failed for ${JSON.stringify(raw)}: ${err.message}`);
        }
      }
    });

    await Promise.all(workers);

    summary.finishedAt = new Date().toISOString();
    await Actor.setValue("SUMMARY", summary);
    log.info("Substack extraction complete", summary);
    const statusText = `Extracted ${summary.postsReturned} Substack posts from ${summary.targetsMatched}/${summary.targetsRequested} target(s)`;
    if (typeof Actor.setStatusMessage === "function") {
      await Actor.setStatusMessage(statusText);
    }
    await Actor.exit();
  } catch (err) {
    log.exception(err, "Substack Scraper Actor failed");
    await Actor.fail(err?.message || "Actor failed");
  }
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).toLowerCase() === path.resolve(fileURLToPath(import.meta.url)).toLowerCase();
if (isDirectRun) {
  runActor();
}
