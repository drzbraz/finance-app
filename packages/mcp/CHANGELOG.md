# MCP server changelog

## Unreleased

- First version: stdio MCP server "financas" that proxies the app's tools (`GET /api/tools`, `POST /api/tools/:name`, and `/apply` for write tools) to Claude Desktop and Claude Code. Read tools carry `readOnlyHint`, write tools `destructiveHint`. `FINANCE_API` must point at a loopback host.
