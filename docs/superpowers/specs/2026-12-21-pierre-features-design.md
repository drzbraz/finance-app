# Pierre-inspired insights and a Claude assistant: design

Date: 2026-12-21 · Branch: `feat/pierre-insights`

## Intent

Pierre (CloudWalk's personal-finance assistant) is built around three promises: tell me **if I'm
doing okay**, **alert me when something is wrong**, and **help me decide**. It does this with
scheduled "agents" (Albert: daily unusual charges; Marie: biweekly trends; Galileu: monthly
projections) plus user-made agents, all behind a chat. Its best-known moment is finding forgotten
subscriptions.

The owner wants the same value in this app: the detections and summaries as part of the normal UI,
and Claude answering questions **inside the app**, including making changes, **always after an
explicit confirmation**.

## Goals

1. **Subscription audit (#1)**: find recurring charges not registered as bills; flag price rises,
   possible duplicates, and stopped ones; show the yearly cost.
2. **Charge alerts (#2)**: per-transaction anomalies: possible double charge, a charge far above
   that description's usual amount, a large first-time description.
3. **Trends (#3)**: categories rising over consecutive months; "at this pace X passes its limit in
   <month>".
4. **Watches (#4)**: user-defined rules that produce cards on Início.
5. **Month-end report (#5)**: one page summarising a closed month.
6. **"Am I doing okay?" (#6)**: one verdict line at the top of Início.
7. **Patrimony projection (#8)**: 12–60 month projection with what-if inputs and the BR/EU split.
8. **Claude assistant**: a side panel where Claude answers lookups, advice and action requests
   using app tools; every change is proposed as a card and applied only on confirm, with undo.
9. **MCP server (later step)**: the same tool registry exposed over MCP (stdio) so Claude Desktop /
   Claude Code can use it.

#7 from the original list (local natural-language ask box) is **dropped**: the Claude panel
replaces it.

## Non-goals

- Open Finance / bank connections, card, cashback, investments products, purchases.
- Scheduled background jobs or push notifications: detections are computed when a page loads
  (the app is opened, not running unattended).
- Live exchange rates: the rate stays the manual setting.
- Multi-user, login.

## Anti-goals (failure even if it "works")

- Anything reaching the network while the assistant is **off**. With it off, the app behaves and
  promises exactly what it does today.
- Claude changing data without a confirm click, or a change that can't be undone.
- The screen and Claude disagreeing on a number (two implementations of the same rule).
- Noisy alerts: a single dinner flagged as "680% above". Thresholds must keep cards rare and
  meaningful (same philosophy as `unusual.ts`).

## Constraints (from the project)

- Frontend React 18 + Vite + Tailwind; backend NestJS 12 + Mongoose; MongoDB replica set; shared
  pure code in `packages/shared` (ESM, built with tsc, consumed by both).
- Each backend feature = controller (HTTP) / service (rules) / repository (Mongo). Multi-collection
  writes go through `UnitOfWork`.
- Transactions are loaded per year (`GET transactions?year=`); analytics take `Transaction[]`
  and often both years for cross-year history (see `unusual.ts`, `typicalDailyFlexible`).
- `Transaction` has **no merchant field**: matching uses a normalised `description`
  (`packages/shared/src/text/normalize.ts`).
- Sheet-imported variable entries have **coarse dates** (comment timestamp or the 1st of the month).
  Date-proximity rules (double charge) only apply to entries with a real day: statement imports
  and app-created entries; others are skipped, not guessed.
- Every bug fix ships with a test that fails without the fix; `npm run check` must stay green with
  coverage thresholds.
- UI copy in Portuguese, consistent with existing pages; amounts via existing `eur()` helpers.
- nginx proxies `/api/` with `proxy_read_timeout 120s` and default buffering; the frontend CSP only
  allows its own origin.

## Approaches considered

**Claude loop**
- **A. Backend runs a manual agent loop on the Messages API (chosen).** Full control to pause on
  write tools for confirmation; conversations stay in local Mongo; only questions and tool results
  are sent to Anthropic. One tool registry, later reused by an MCP server.
- B. Managed Agents: less loop code, but beta, Anthropic stores session history until deleted, and
  bills session runtime. Wrong fit for a local-first app.
- C. Anthropic MCP connector pointed at our server: needs a public URL; the app is bound to
  127.0.0.1. Ruled out.
- SDK Tool Runner was not chosen over the manual loop because write tools must stop the loop and
  wait for a human.

**Where analytics live**: one sensible way: move the analytics needed by both UI and assistant
into `packages/shared/src/analytics/` so there is exactly one implementation.

## Design

### 1. Shared analytics move

Move to `packages/shared/src/analytics/` (with their tests): `aggregate`, `metrics`, `bills`,
`budgets`, `insights` (forecast), `unusual`, `goals`, `free`, `receivables`, `yoy`. UI-only helpers
(`calendar` heat levels, `flow` chart shaping, `checklist`) may stay in the frontend. Frontend
imports switch to `@finance/shared`. Anything using `util.ts` money helpers takes the pure parts
(`round2`) along; formatting (`eur`, `pct`) stays in the frontend, so shared functions return
numbers and structured data, **not** Portuguese strings, except where an existing function already
returns copy (`insights()` cards): those keep returning copy and move as-is.

Pure-move commit first (no behaviour change, all tests green), then features.

### 2. Detections (#1–#3), in `packages/shared/src/analytics/`

All take `txs` covering the current and previous year, plus `year`, `month`, `today`.

**`subscriptions.ts`: `findSubscriptions(txs, recurring, today)`**
- Candidates: expense entries (`variable`, `additional`) grouped by normalised description key
  (lowercase, accents stripped, digits/dates/card suffixes removed).
- A group is a subscription when it appears in ≥3 of the last 6 months, at most once per month in
  most months, and amounts are within ±15% of the group median.
- Excluded if its key matches a `RecurringItem` description (already a bill).
- Output per item: `key`, `label` (most recent description), `monthly` (latest amount),
  `yearly` (monthly × 12), `lastSeen`, `months` seen, and flags:
  `priceRise` (latest > previous by ≥5% and ≥ €1, with `from`/`to`),
  `duplicateMonth` (two charges in the same month),
  `stopped` (expected this month by its usual day + 7 and not seen, only when today is past that).
- Total yearly cost of all found subscriptions.
- UI: a **Assinaturas** section on the Contas page (list + flags + "Transformar em conta"
  that opens the existing BillSheet prefilled) and an insight card on Início when there's a
  price rise, duplicate, or a newly detected one.

**`charges.ts`: `chargeAlerts(txs, year, month, today)`** for the selected month:
- `double`: same key and same amount (±€0.01) within 3 days, both with real dates.
  "Real date" = `date` present and not equal to the 1st-of-month fallback for sheet-sourced
  entries (`source` set and day 1 → treat as coarse).
- `spike`: amount ≥ 2.5× the median of that key's previous ≥3 charges and ≥ €30 more.
- `firstLarge`: key never seen in the previous 12 months and amount ≥ €150.
- Thresholds are constants in one place, tested.
- UI: cards on Início (Atenção tone) linking to the transaction (opens TransactionSheet); a small
  ⚠ marker on the row in Transações.

**`trends.ts`: `categoryTrends(txs, budgets, year, month, today)`**
- Per flexible category, monthly totals over the last 6 complete months (cross-year).
- `rising`: ≥3 consecutive increases ending last month, last month ≥ €40, and average growth
  ≥ 10%/month. Report `growth` and `months`.
- `willExceed`: category has a budget; the current month's pace (`spent / day × days`)
  projects above the limit, and it's not already exceeded; report the projected amount. (Month
  granularity: "Lazer deve passar do limite este mês".) The "passes its limit in <future month>"
  variant uses the rising trend's growth applied to the limit, capped at 6 months ahead.
- UI: cards on Início and a "Tendências" block on the Orçamentos page.

### 3. Summaries (#5, #6)

**`report.ts`: `monthReport(input)`** for a closed month: income, expenses, investments, saldo,
savings rate vs target, top 3 category changes vs the 3-month usual (reuses `unusual` machinery),
bills paid / missed, receivables outstanding, subscriptions total, goal progress (`goalStatus`),
next-month projection (`forecastMonth` style using typical spend + recurring).
- UI: new page **Relatório** (route `#/relatorio/<year>-<month>`), month switcher drives it.
  On the first app open in a new month (tracked by `settings.lastReportSeen: "YYYY-MM"`), Início
  shows a dismissible banner "O relatório de <mês> está pronto". Printable via the browser
  (print stylesheet); no PDF generation.

**`health.ts`: `monthHealth(input)`** → `{ level: 'good' | 'attention' | 'bad', reasons: string[] }`:
- bad: forecast saldo < 0, or any overdue bill, or a budget exceeded by > 20%.
- attention: any charge alert, any budget ≥ 80%, savings rate below target, or a price rise.
- good otherwise, with the positive reason ("€340 abaixo de um mês normal, contas em dia").
- Reasons are structured (code + numbers); the frontend renders Portuguese copy.
- UI: one line at the top of Início, coloured by level, tapping scrolls to the related cards.

### 4. Watches (#4)

New backend module `watches/` (controller/service/repository, collection `watches`) and type in
shared:

```ts
interface Watch {
  id: string;
  name: string;
  target: { kind: 'category' | 'tag' | 'text'; value: string };
  period: 'week' | 'month' | 'year';
  condition: { kind: 'over'; amount: number }
           | { kind: 'aboveUsual'; ratio: number }   // vs the same-period average of the last 3
           | { kind: 'anyCharge' };
  active: boolean;
  createdAt: string;
}
```

- `evaluateWatches(watches, txs, today)` in shared → triggered watches with amount/limit.
- API: `GET/PUT/DELETE watches/:id`; included in the JSON backup/restore (backup format v3,
  restore still accepts v1/v2).
- UI: **Vigias** section in Configurações (list, add/edit sheet) and triggered ones as cards
  on Início. Budgets stay as they are (watches don't replace them).

### 5. Patrimony projection (#8)

`projection.ts`: `projectPatrimony({ settings, txs, months, extraMonthly, rateOverride })`:
- Start = `patrimonyBR / rate + patrimonyEU` (EUR) and the BR/EU split.
- Monthly contribution = average saldo + investments of the last 6 complete months (cross-year),
  plus `extraMonthly`.
- Output: monthly series for 12/24/36/60 months, the month the Patrimônio goal is reached, and the
  split over time assuming contributions go to EU (stated in the UI).
- No interest/return assumptions (a 0% line), plus an optional annual return input (default 0).
- UI: a **Projeção** card on Metas with a line chart (existing `charts.tsx`), period buttons,
  sliders/inputs for extra per month, annual return, and exchange rate.

### 6. Claude assistant

**Opt-in and privacy**
- `settings.assistant = { enabled: boolean }` (default false). The API key is **not** stored in
  Mongo or backups: the backend reads `ANTHROPIC_API_KEY` from its environment (docker-compose
  passes it from the host `.env`). Configurações shows status (on/off, key present) and the toggle;
  if no key, it explains how to set it.
- When disabled or no key, the assistant endpoints return 409 and the panel shows the setup text.
  No request to Anthropic is ever made in that state.
- README privacy section rewritten: what is sent (your messages, tool results: the specific
  transactions/totals Claude asked for), to whom (Anthropic API), when (only when you use the
  panel with the assistant on).

**Backend module `assistant/`**
- Dependency: `@anthropic-ai/sdk`. Model `claude-opus-5-5`, adaptive thinking, effort `medium`,
  streaming, server-side refusal `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`).
- Conversations collection `conversations`: `{ id, title, messages: MessageParam[] (full content
  blocks, appended only), pending?: PendingAction, createdAt, updatedAt }`. Not part of the
  spreadsheet export; included in JSON backup.
- System prompt (frozen, cached): role, Portuguese replies, today's date passed in the first user
  turn (not the system prompt, to keep cache stable), currency rules, "never claim a change was
  made unless the tool result says so".
- Endpoints:
  - `POST assistant/conversations` → new id.
  - `POST assistant/conversations/:id/messages` `{ text }` → **SSE stream** of events:
    `text` (delta), `tool` (name + short status, for "a consultar transações…"), `proposal`
    (pending action card), `done`, `error`.
  - `POST assistant/conversations/:id/confirm` `{ actionId, approve: boolean }` → applies (or
    rejects) and resumes the loop, streaming like the messages endpoint.
  - `GET assistant/conversations` / `GET …/:id` / `DELETE …/:id`.
- nginx: a dedicated `location /api/assistant/` with `proxy_buffering off` and
  `proxy_read_timeout 300s`.

**Loop**
- Manual loop: call `messages.stream`; on `tool_use` blocks run **read tools** immediately (in
  parallel, all results in one user message); if any **write tool** is called, read tools in the
  same turn still run, the write call is stored as `pending` and the stream emits `proposal` and
  ends. On confirm: execute the write through the existing service, return its result as the
  `tool_result` (or `is_error` / "the user declined" on reject), then continue the loop.
- Only one pending action at a time; a new user message while one is pending counts as a decline.
- Cap of 15 tool iterations per user turn; stop reasons `max_tokens`/`refusal` surface as errors.

**Tools** (registry in `assistant/tools/`, each: name, description, JSON schema with
`strict: true`, `kind: 'read' | 'write'`, handler; write tools also have `describe(input)` →
Portuguese card text and `undo` data):
- Read: `search_transactions` (text/category/tag/type/date range/amount range, limit),
  `totals` (group by month/category/type for a range), `bills_status`, `budgets_status`,
  `goals_status`, `alerts` (subscriptions, charges, trends, watches, health for a month),
  `month_report`, `project_patrimony`, `settings_summary` (rate, patrimony, targets; no
  secrets).
- Write: `mark_paid` / `mark_unpaid` (transaction or bill), `set_budget`, `create_watch`,
  `add_transaction`, `update_transaction` (category/description/amount/tags),
  `add_contribution` to a goal.
- Handlers call existing services (TransactionsService, BudgetsService, …), never repositories
  directly. Read tools use the shared analytics, so answers match the screen.

**Undo**: each applied action returns an undo descriptor; the panel's confirmation result shows
**Desfazer**, which calls the existing restore/delete endpoints (e.g. `transactions/:id/restore`,
budget bulk-delete) through a small `assistant/undo` endpoint.

**Frontend**
- A panel opened from a new top-bar button "Perguntar" (and key `/`), right side sheet like
  TransactionSheet; streamed markdown text, tool status lines, proposal cards with
  **Confirmar / Cancelar**, applied result with **Desfazer**; conversation list.
- After a confirmed change, the relevant react-query/store data refreshes so the page behind the
  panel updates.

### 7. MCP server (last step)

New workspace `packages/mcp` (stdio, official MCP TypeScript SDK) that exposes the **read tools and
write tools** by calling the backend's HTTP API on 127.0.0.1. Write tools in MCP rely on the MCP
client's own confirmation (Claude Desktop/Code ask before running tools); documented in README
with the config snippet. The tool schemas/descriptions are imported from a shared definitions
file so both stay in sync.

## Delivery order

1. Shared analytics move (pure refactor).
2. #1 subscriptions, #2 charge alerts, #3 trends.
3. #6 health line, #5 month report.
4. #4 watches (backend + UI + backup v3).
5. #8 projection.
6. Assistant: settings/opt-in → backend loop + read tools → write tools + confirm/undo → panel.
7. MCP server.

Each step: tests first, `npm run check` green, its own commit(s), CHANGELOG "Unreleased" entries
in frontend/backend as touched.

## Left to the builder

- Exact normalisation of description keys (as long as it's one tested function).
- Component structure and visuals, following the existing pages and `ui.tsx` primitives.
- Exact Portuguese copy.
- Conversation title generation (first user message truncated is fine).
- Whether `checklist`/`flow`/`calendar` move to shared.

## Decisions after the builder check (builder's calls, marked as such)

1. **Tool registry location and MCP (call).** The tool registry (schemas + handlers) lives in the
   backend (`backend/src/tools/`), not in the assistant module. It is exposed locally as
   `GET /api/tools` (definitions) and `POST /api/tools/:name` (run a **read** tool). The assistant
   loop uses the registry in-process. `packages/mcp` is a thin stdio proxy over those two
   endpoints, so every rule has one implementation. The `settings.assistant.enabled` toggle only
   governs calls to Anthropic (assistant endpoints → 409 when off); `/api/tools` stays available
   because it never leaves the machine. Write tools over MCP go through
   `POST /api/tools/:name/apply`, relying on the MCP client's own approval prompt.
2. **"Real date" (call).** A transaction has a real date only when `date` is set **and** `source`
   is absent (statement imports and app-created entries). Sheet entries (`source` set) never take
   part in date-proximity rules, even with a comment timestamp. Section 2's "day 1" wording is
   superseded.
3. **"Transformar em conta" (call).** It is a data change, done in one backend transaction:
   creates the `RecurringItem` (type `fixed`, description = subscription label, expected amount =
   latest, due day = usual day, category kept) and converts the current year's matching variable
   entries to `fixed` with the bill's description, so history counts once and the bill shows paid.
   Endpoint `POST recurring/from-subscription` `{ key, description, category, expectedAmount,
   dueDay, transactionIds }`. Undo restores the entries and removes the bill. Statement review:
   a line whose description key matches an active fixed bill's key is typed `fixed` with the
   bill's description (the existing `bill` doubt still applies when a pending entry exists).
4. **Undo (call).** Each applied action stores before-images with their `updatedAt`. Undo is
   refused (409, "isto mudou depois") if any record's `updatedAt` changed since. Undo works even
   with the assistant off (no Anthropic call). After an undo, a user-role text note
   `"[Nota da app: o utilizador desfez: <descrição>]"` is appended to the conversation, so Claude
   knows on the next turn.
5. **"Newly detected" subscription (call).** Stateless: a subscription is "new" when it meets the
   rule this month but did not meet it evaluated as of the previous month. No stored state.
6. **Report route (call).** Page id `report`, route `#/report/<year>/<month>`, following the
   existing route shape.
