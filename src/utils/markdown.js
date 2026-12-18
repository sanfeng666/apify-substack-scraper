const ENTITY_MAP = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  ndash: "-", mdash: "—", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', hellip: "...",
};

export function decodeEntities(str) {
  if (!str) return "";
  return String(str).replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, code) => {
    if (code.startsWith("#x") || code.startsWith("#X")) {
      const cp = parseInt(code.slice(2), 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
    }
    if (code.startsWith("#")) {
      const cp = parseInt(code.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
    }
    return ENTITY_MAP[code.toLowerCase()] ?? m;
  });
}

export function htmlToMarkdown(html, maxChars = 25_000) {
  if (!html) return "";
  let s = String(html);

  // Strip scripts, styles, SVGs, Substack subscribe/button widgets
  s = s
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<svg[\s\S]*?<\/svg>/gi, "")
    .replace(/<button[\s\S]*?<\/button>/gi, "")
    .replace(/<form[\s\S]*?<\/form>/gi, "");

  // Code blocks
  s = s.replace(/<pre[^>]*>\s*<code[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/gi, (_, code) => {
    return `\n\n\`\`\`\n${decodeEntities(code.replace(/<[^>]+>/g, "")).trim()}\n\`\`\`\n\n`;
  });
  s = s.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, code) => `\`${decodeEntities(code.replace(/<[^>]+>/g, "")).trim()}\``);

  // Headings
  s = s.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, t) => `\n\n# ${decodeEntities(t.replace(/<[^>]+>/g, "")).trim()}\n\n`);
  s = s.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, t) => `\n\n## ${decodeEntities(t.replace(/<[^>]+>/g, "")).trim()}\n\n`);
  s = s.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, t) => `\n\n### ${decodeEntities(t.replace(/<[^>]+>/g, "")).trim()}\n\n`);
  s = s.replace(/<h[4-6][^>]*>([\s\S]*?)<\/h[4-6]>/gi, (_, t) => `\n\n#### ${decodeEntities(t.replace(/<[^>]+>/g, "")).trim()}\n\n`);

  // Links
  s = s.replace(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
    const text = decodeEntities(label.replace(/<[^>]+>/g, "")).trim();
    if (!text) return "";
    if (!/^https?:\/\//i.test(href)) return text;
    return `[${text}](${href})`;
  });

  // Bold & italic
  s = s.replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, t) => {
    const clean = t.replace(/<[^>]+>/g, "").trim();
    return clean ? `**${clean}**` : "";
  });
  s = s.replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, t) => {
    const clean = t.replace(/<[^>]+>/g, "").trim();
    return clean ? `*${clean}*` : "";
  });

  // Blockquotes & lists
  s = s.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner) => {
    const plain = decodeEntities(inner.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    return plain ? `\n\n> ${plain}\n\n` : "";
  });
  s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => {
    const line = inner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    return line ? `\n- ${line}` : "";
  });

  // Paragraphs, line breaks, dividers
  s = s
    .replace(/<hr[^>]*\/?>/gi, "\n\n---\n\n")
    .replace(/<br[^>]*\/?>/gi, "\n")
    .replace(/<\/(p|div|section|article|figure|figcaption|ul|ol)>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ");

  s = decodeEntities(s)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return maxChars > 0 && s.length > maxChars ? `${s.slice(0, maxChars).trimEnd()}...` : s;
}

export function markdownToPlainText(md, maxChars = 15_000) {
  if (!md) return "";
  const plain = String(md)
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_`>]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return maxChars > 0 && plain.length > maxChars ? `${plain.slice(0, maxChars).trimEnd()}...` : plain;
}
