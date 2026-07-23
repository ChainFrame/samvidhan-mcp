# samvidhan-mcp

An [MCP](https://modelcontextprotocol.io) server for **[Samvidhan](https://github.com/ChainFrame/samvidhan)** — a rigorously-sourced, non-partisan archive of Indian governance. It gives an AI assistant read access to the Constitution, amendments, bills, debates, questions, MPs, committees, ministries, elections, and the analysis layer, over Samvidhan's public HTTP API.

It is a **thin, stateless client over the public `/api/v1` contract** — no database, no credentials, no scraping. Every response is Samvidhan's sourced, CC-BY data; unknown values come back as marked gaps, never guesses.

## Install

Run straight from npm with `npx` (no install), or clone and build:

```bash
# from source
git clone https://github.com/ChainFrame/samvidhan-mcp.git
cd samvidhan-mcp && npm install && npm run build
```

## Configure

Two environment variables, both optional:

| Variable | Default | Purpose |
|---|---|---|
| `SAMVIDHAN_API_BASE` | `http://localhost:3000/api/v1` | Base URL of the Samvidhan API. Point at your running instance, or the hosted API once it's live. |
| `SAMVIDHAN_API_KEY` | _(none)_ | Optional. Reads are public; a key only raises your rate limit (anon 120/h → 2000/h). |

> The API must be reachable. During local development, run the Samvidhan app (`npm run dev` in that repo) and leave the default base URL.

### Claude Desktop / Claude Code

Add to your MCP client config (e.g. `claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "samvidhan": {
      "command": "npx",
      "args": ["-y", "samvidhan-mcp"],
      "env": { "SAMVIDHAN_API_BASE": "http://localhost:3000/api/v1" }
    }
  }
}
```

Or, from a local build, use `"command": "node"`, `"args": ["/path/to/samvidhan-mcp/dist/index.js"]`.

### HTTP mode (optional)

The same tools are served over the Streamable HTTP transport for a hosted deployment:

```bash
PORT=8787 npm run start:http   # POST /mcp ; GET /healthz
```

## Tools

All tools are read-only. Detail tools return a 404 error for unknown ids (an honest gap), and lists are paginated (`limit` 1–500, `offset`).

**Constitution & law** — `samvidhan_articles_list`, `samvidhan_article_get`, `samvidhan_amendments_list`, `samvidhan_amendment_get`, `samvidhan_acts_list`
**Legislation** — `samvidhan_bills_list`, `samvidhan_bill_get`, `samvidhan_sessions_list`, `samvidhan_committees_list`, `samvidhan_committee_get`
**Proceedings** — `samvidhan_debates_list`, `samvidhan_questions_list`, `samvidhan_press_list`
**People & seats** — `samvidhan_people_list`, `samvidhan_person_get`, `samvidhan_governments_list`, `samvidhan_government_get`, `samvidhan_constituencies_list`, `samvidhan_constituency_get`, `samvidhan_ministries_list`, `samvidhan_ministry_get`, `samvidhan_elections_get`
**Analysis** — `samvidhan_trends_get`, `samvidhan_scrutiny_get`, `samvidhan_activity_get`, `samvidhan_insights_get`, `samvidhan_changelog_get`
**Search** — `samvidhan_search`
**News** — `samvidhan_news_list` — external news matched to entities (link-back only; filter by entity/source/date/query)

## Data & licence

The **client code** is MIT (see `LICENSE`). The **data** it returns is Samvidhan's compilation, licensed **CC-BY-4.0** — attribute Samvidhan. Upstream sources keep their own licences (Wikipedia CC-BY-SA, Wikidata CC0, India Code & PRS © their bodies). Activity figures are descriptive volume, not a verdict on any member.
