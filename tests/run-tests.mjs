import assert from "node:assert/strict";
import { assertSafeHttpUrl, normalizeSubstackPost, parseSubstackTarget } from "../src/adapters/substack.js";
import { coerceTargetList } from "../src/main.js";
import { htmlToMarkdown, markdownToPlainText } from "../src/utils/markdown.js";

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

console.log("Running Substack Newsletter Markdown Scraper test suite...\n");

await test("Substack target parser handles handles, custom domains, post URLs & blocks SSRF", () => {
  assert.equal(parseSubstackTarget("@importai").origin, "https://importai.substack.com");
  assert.equal(parseSubstackTarget("lennysnewsletter.com").origin, "https://lennysnewsletter.com");
  const p = parseSubstackTarget("https://www.lennysnewsletter.com/p/we-want-your-feedback");
  assert.equal(p.postSlug, "we-want-your-feedback");
  assert.throws(() => assertSafeHttpUrl("http://127.0.0.1/api/v1/archive"));
  assert.throws(() => assertSafeHttpUrl("http://169.254.169.254/latest"));
});

await test("HTML to LLM-ready Markdown strips widgets & preserves headings, links, lists, quotes", () => {
  const html = `
    <h2>Key Takeaways</h2>
    <p>Read <a href="https://example.com/guide">our guide</a> for <strong>AI teams</strong>.</p>
    <ul><li>Fast HTTP</li><li>Clean output</li></ul>
    <blockquote>Data beats opinions.</blockquote>
    <button>Subscribe now</button><script>alert(1)</script>
  `;
  const md = htmlToMarkdown(html);
  assert.ok(md.includes("## Key Takeaways"));
  assert.ok(md.includes("[our guide](https://example.com/guide)"));
  assert.ok(md.includes("**AI teams**"));
  assert.ok(md.includes("- Fast HTTP"));
  assert.ok(md.includes("> Data beats opinions."));
  assert.ok(!md.includes("Subscribe now"));
  assert.ok(!md.includes("alert(1)"));
  const plain = markdownToPlainText(md);
  assert.ok(plain.includes("our guide") && !plain.includes("https://example.com/guide"));
});

await test("Substack post normalizer extracts reactions, authors, reading time & paywall flag", () => {
  const rec = normalizeSubstackPost(
    {
      id: 99,
      publication_id: 10845,
      slug: "ai-workflows",
      title: "AI &amp; Agents",
      subtitle: "Practical playbook",
      audience: "everyone",
      post_date: "2026-12-15T12:00:00.000Z",
      reactions: { heart: 140, restack: 20 },
      comment_count: 18,
      restacks: 12,
      wordcount: 1100,
      publishedBylines: [{ name: "Jane Doe", handle: "janedoe", twitter_screen_name: "janedoe" }],
      body_html: "<h1>Hello</h1><p>World</p>",
    },
    "https://example.substack.com",
    "example.substack.com"
  );
  assert.equal(rec.title, "AI & Agents");
  assert.equal(rec.reactions, 160);
  assert.equal(rec.readingTimeMin, 5);
  assert.equal(rec.isPaywalled, false);
  assert.equal(rec.authorName, "Jane Doe");
  assert.ok(rec.bodyMarkdown.includes("# Hello"));
  assert.deepEqual(coerceTargetList("lennysnewsletter.com, importai"), ["lennysnewsletter.com", "importai"]);
});

console.log(`\nAll ${passed} tests passed!`);
