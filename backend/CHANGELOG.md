# Backend changelog

Versions follow [semver](https://semver.org). Released with `npm run release -- backend <bump>`.

## Unreleased

- Tools for Claude, review fixes: descriptions now state units (EUR, BRL fields, fractions 0-1, transaction types, Portuguese category names); `budgets_status` no longer says "percentage used"; `totals` says its saldo excludes pending reimbursements. Omitted nullable keys are filled with null before validation, so `search_transactions {"text":"netflix"}` works (non-nullable required keys still answer 400). `project_patrimony` months are 12 to 60. `search_transactions` items carry `paid` and `split`, and `date` is null for entries imported from the sheet; date inputs use ajv `format: date` (real calendar days, via `ajv-formats` 3.0.1). `ajv` is pinned to 8.20.0.
- Tools polish: `goals_status` says it uses the current year; ajv "additional properties" errors name the offending key; `project_patrimony` limits `annualReturn` to at least -0.99 and its description says null means 0 and the rate is a fraction (0.05 is 5%).
- Tools for Claude: `GET /api/tools` lists the read tools (search_transactions, totals, bills_status, budgets_status, goals_status, alerts, month_report, project_patrimony, settings_summary) with their JSON Schemas, and `POST /api/tools/:name` runs one; input is validated with ajv (400 on invalid input or a write tool, 404 for an unknown tool).
- `POST /api/recurring/from-subscription` turns a detected subscription into a fixed bill and its entries into payments; statement review types a line as fixed when it matches an active fixed bill.
- Settings accept `lastReportSeen` (`YYYY-MM`), the month whose "report ready" banner was last handled.
- Watches ("Vigias"): `GET /api/watches`, `PUT /api/watches/:id` and `DELETE /api/watches/:id`. Backups are now version 3 and carry `watches`; versions 1 and 2 still restore (leaving no watches).

## 1.0.0 (2026-10-22)

- NestJS 12 + MongoDB 8 API under `/api`, with no login (local use only).
- Transactions with soft delete, category rules (re-applied when a rule is added), settings, budgets,
  goals and recurring bills.
- Spreadsheet import with preview (`Controle financeiro` layout, comments, green "paid" cells,
  yellow grocery block) and export back into the same file, re-pointing entries to their new cells.
- Full JSON backup and restore (accepts v1 and v2 backups).
- Multi-step writes (import, export, restore, rename) run in MongoDB transactions.
