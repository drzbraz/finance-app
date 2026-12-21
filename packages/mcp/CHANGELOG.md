# MCP server changelog

## Unreleased

- Review fixes: server `instructions` carry a glossary (EUR/BRL, fractions 0-1, transaction types, Portuguese categories, health reason codes, answer in Portuguese); if the app is not up yet, `tools/list` answers an empty list instead of an error, retries every 10s and sends `notifications/tools/list_changed` when the tools appear (the last good catalog is kept); an unknown tool while the catalog is empty gets the "start the app" hint; tool results are compact JSON.
- First version: stdio MCP server "financas" that proxies the app's tools (`GET /api/tools`, `POST /api/tools/:name`, and `/apply` for write tools) to Claude Desktop and Claude Code. Read tools carry `readOnlyHint`, write tools `destructiveHint`. `FINANCE_API` must point at a loopback host.
