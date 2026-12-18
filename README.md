# Substack Newsletter Archive & Full-Text Markdown API ($1.00 / 1k)

Fast, pure-HTTP Substack archive and full-text Markdown extractor built for **AI / RAG knowledge bases, newsletter research, media monitoring, and MCP agents** — zero browser rendering, works across both `*.substack.com` and custom domains.

## Key Features

- **Pure Substack JSON API (zero headless browser)**: Queries `/api/v1/archive` and `/api/v1/posts/{slug}` directly across custom domains (`lennysnewsletter.com`, `oneusefulthing.org`, `newsletter.pragmaticengineer.com`), `*.substack.com` subdomains, bare handles, and direct `/p/slug` post links.
- **Clean LLM & RAG Markdown**: Converts post HTML into crisp Markdown (headings, links, bold/italic, blockquotes, lists, code blocks) while stripping subscribe buttons, scripts, and widget clutter.
- **Full engagement & author signals**: Returns `reactions`, `commentCount`, `restacks`, `audience` (`everyone` / `only_paid`), `isPaywalled`, `wordCount`, `readingTimeMin`, `authors[]` (with name, handle, bio, X link), `podcastUrl`, and `coverImage`.
- **Transparent Pay-Per-Event pricing**: **`$0.001` per extracted post (`$1.00 / 1,000 posts`)**, zero startup fee, and failed or empty targets cost `$0`.

## Input Example

```json
{
  "publications": [
    "https://www.lennysnewsletter.com",
    "https://www.oneusefulthing.org"
  ],
  "sort": "new",
  "includeBodyMarkdown": true,
  "maxPostsPerPublication": 10,
  "maxTotalPosts": 20
}
```

## Pricing (Pay Per Event)

- **`post-extracted`**: `$0.001` per matched post (`$1.00 / 1,000 posts`).
- **No startup fee**. Empty or unreachable targets cost **$0**.
