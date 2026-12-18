# Substack Newsletter Archive & Full-Text Markdown API ($1.00 / 1k)

Fast, pure-HTTP Substack archive and full-text Markdown extractor built for **AI / RAG knowledge bases, newsletter research, media monitoring, and MCP agents** — zero browser rendering, works across both `*.substack.com` and custom domains.

## Key Features

- **Pure Substack JSON API (zero headless browser)**: Queries `/api/v1/archive` and `/api/v1/posts/{slug}` directly across custom domains (`lennysnewsletter.com`, `oneusefulthing.org`, `newsletter.pragmaticengineer.com`), `*.substack.com` subdomains, bare handles, and direct `/p/slug` post links.
- **Clean LLM & RAG Markdown**: Converts post HTML into crisp Markdown (headings, links, bold/italic, blockquotes, lists, code blocks) while stripping subscribe buttons, scripts, and widget clutter.
- **Full engagement & author signals**: Returns `reactions`, `commentCount`, `restacks`, `audience` (`everyone` / `only_paid`), `isPaywalled`, `wordCount`, `readingTimeMin`, `authors[]` (with name, handle, bio, X link), `podcastUrl`, and `coverImage`.
- **Transparent Pay-Per-Event pricing**: **`$0.001` per extracted post (`$1.00 / 1,000 posts`)**, zero startup fee, and failed or empty targets cost `$0`.

## What Data Is Extracted Per Post?

| Category | Fields |
| :--- | :--- |
| **Post Metadata** | `postId`, `publicationDomain`, `publicationId`, `slug`, `title`, `subtitle`, `type`, `publishedAt`, `canonicalUrl` |
| **Content & LLM/RAG** | `bodyMarkdown` (clean Markdown), `bodyText`, `bodyHtml` (optional), `wordCount`, `readingTimeMin`, `coverImage`, `podcastUrl` |
| **Engagement & Access** | `reactions`, `commentCount`, `restacks`, `audience` (`everyone` / `only_paid`), `isPaywalled` |
| **Author Profiles** | `authorName`, `authors[]` (`name`, `handle`, `bio`, `twitter`) |

## Input Example

```json
{
  "publications": [
    "https://www.lennysnewsletter.com",
    "https://www.oneusefulthing.org",
    "importai"
  ],
  "sort": "new",
  "freeOnly": true,
  "includeBodyMarkdown": true,
  "maxPostsPerPublication": 10,
  "maxTotalPosts": 20
}
```

Pass custom domains, `*.substack.com` URLs, bare handles (`importai`), or single post URLs (`/p/slug`), plus optional `keyword` and `publishedAfter` (`YYYY-MM-DD`) filters.

## Output Sample

```json
{
  "postId": "substack:www.oneusefulthing.org:152345678",
  "publicationDomain": "www.oneusefulthing.org",
  "slug": "the-cybernetic-teammate",
  "title": "The Cybernetic Teammate",
  "subtitle": "What happens when AI joins a team?",
  "type": "newsletter",
  "audience": "everyone",
  "isPaywalled": false,
  "publishedAt": "2026-11-18T14:00:00.000Z",
  "authorName": "Ethan Mollick",
  "reactions": 642,
  "commentCount": 58,
  "restacks": 114,
  "wordCount": 1840,
  "readingTimeMin": 8,
  "canonicalUrl": "https://www.oneusefulthing.org/p/the-cybernetic-teammate",
  "bodyMarkdown": "# The Cybernetic Teammate\n\n..."
}
```

## Pricing (Pay Per Event)

- **`post-extracted`**: `$0.001` per matched post (`$1.00 / 1,000 posts`).
- **No startup fee**. Empty or unreachable targets cost **$0**.
- **Automatic budget protection**: Respects `maxTotalPosts` and Apify `maxTotalChargeUsd` (`eventChargeLimitReached`).

## Popular Use Cases & Integrations (MCP, n8n, RAG)

- **LLM & RAG Knowledge Ingestion**: Feed clean `bodyMarkdown` directly into Pinecone, Qdrant, Supabase pgvector, NotebookLM, or LangChain without noisy subscribe banners or HTML widgets.
- **Newsletter Intelligence & Trend Tracking**: Track `reactions`, `commentCount`, and `restacks` across top industry Substacks on a weekly n8n or Make schedule.
- **Apify MCP Tool for Research Agents**: Connect `https://mcp.apify.com/?actors=dreamy_dobsonfly/apify-substack-scraper` in Claude Desktop or Cursor to pull fresh essays on demand.

```bash
curl -X POST "https://api.apify.com/v2/acts/dreamy_dobsonfly~apify-substack-scraper/run-sync-get-dataset-items?token=YOUR_APIFY_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "publications": ["https://www.oneusefulthing.org"],
    "sort": "new",
    "freeOnly": true,
    "maxPostsPerPublication": 5
  }'
```

## FAQ

**Does it work on custom Substack domains like `lennysnewsletter.com` or `oneusefulthing.org`?**
Yes. It queries Substack's native JSON archive and post endpoints directly on both custom domains and `*.substack.com` subdomains using cursor pagination.

**Does it bypass paywalls?**
No. It extracts public full text for free posts (`audience: "everyone"`) and public metadata/previews for subscriber-only posts (`isPaywalled: true`). Set `freeOnly: true` to skip paywalled entries entirely.

**Can I pass individual article URLs instead of whole archives?**
Yes. Any URL containing `/p/<slug>` fetches that exact post directly.
