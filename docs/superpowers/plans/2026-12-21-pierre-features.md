# Pierre-inspired insights + in-app Claude assistant: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add subscription/charge/trend detections, a health line, a month report, user watches, a patrimony projection, and a Claude assistant panel that proposes changes for confirmation, plus an MCP proxy.

**Architecture:** All analytics move to `packages/shared/src/analytics/` (one implementation for UI and tools). New backend modules: `watches/`, `tools/` (registry of read/write tools over existing services), `assistant/` (manual Messages-API loop, SSE, conversations, confirm/undo). Frontend adds cards, two sections, two pages' blocks, a Relatório page and an assistant side panel. `packages/mcp` proxies `/api/tools` over stdio.

**Tech Stack:** TypeScript 6, React 18 + Vite + Tailwind, NestJS 12 + Mongoose 9, MongoDB 8, vitest, `@anthropic-ai/sdk`, `@modelcontextprotocol/sdk`.

**Spec:** `docs/superpowers/specs/2026-12-21-pierre-features-design.md` (read the "Decisions after the builder check" section: it overrides earlier wording).

## Global Constraints

- Branch `feat/pierre-insights`. Every task ends with `npm run check` green (pre-commit runs it); coverage thresholds: backend 95/95/90/95, frontend 95/95/90/80 (lines/statements/branches/functions).
- Every bug fix found along the way ships with a test that fails without the fix.
- Backend feature = `*.controller.ts` (HTTP only) / `*.service.ts` (rules) / `*.repository.ts` (Mongo only). Multi-collection writes go through `UnitOfWork`.
- Shared code is pure (no I/O, no `Date.now()`: `today: Date` is passed in). ESM imports with `.js` suffix inside `packages/shared` and `backend`.
- UI copy in Portuguese (pt-PT/pt-BR mix as in existing pages); money via `eur.format`.
- Analytics months are 1–12; cross-year history = pass current + previous year's transactions.
- "Real date" = `date` set **and** `source` absent.
- Flexible = `type` `variable` or `additional`.
- Description key = `descriptionKey(text)` (Task 2), used everywhere a "merchant" is meant.
- Claude: model `claude-opus-5-5`, `thinking: { type: 'adaptive' }`, `output_config: { effort: 'medium' }`, streaming, `max_tokens: 16000`, beta `server-side-fallback-2026-07-01` with `fallbacks: 'default'`, tools `strict: true`. No request to Anthropic when `settings.assistant.enabled` is false or `ANTHROPIC_API_KEY` is unset.
- API key only from backend env `ANTHROPIC_API_KEY`; never in Mongo, backups or responses.
- CHANGELOG "## Unreleased" entries in `frontend/CHANGELOG.md` / `backend/CHANGELOG.md` for user-visible changes in each task.

## Review Focus

1. **A year with no previous-year data loaded** (first imported year): detections must work with only the current year and never throw; tests: Task 3/4/5 "works with a single year".
2. **Deleted (`deleted: true`) and Splitwise-split entries**: soft-deleted rows must never count; split rows count only `amount` (my share); tests in Task 3 and Task 4.
3. **A subscription whose amount changes once (price rise) must stay one subscription**, not split in two groups; test in Task 3 ("price rise stays one item").
4. **Assistant turned off mid-conversation / key removed**: the panel shows setup text, pending proposal can still be cancelled, undo still works; tests in Task 13 and Task 15.
5. **Confirming a proposal twice (double click / two tabs)**: second confirm returns 409 and applies nothing; test in Task 14.

---

## Phase 1: Shared analytics

### Task 1: Move analytics and money helpers to `packages/shared`

**Files:**
- Move: `frontend/src/analytics/*.ts` → `packages/shared/src/analytics/*.ts` (all 13 files)
- Create: `packages/shared/src/analytics/index.ts` (re-exports all), `packages/shared/src/text/money.ts`
- Modify: `packages/shared/src/index.ts`, `frontend/src/util.ts`, every frontend importer of `../analytics/*` / `./analytics/*`
- Move tests: `frontend/tests/{analytics,analytics-v2,flow,free,optional,bills-edit,receivables-unusual-calendar,fallback-description}.test.ts` → `packages/shared/test/` for the parts that test analytics only (UI-free); keep anything importing React in frontend.

**Interfaces:**
- Produces: `@finance/shared` exports every current analytics function/type under the same names; `round2`, `eur`, `pct`, `MONTH_NAMES`, `MONTH_LABELS` from `text/money.ts`. `frontend/src/util.ts` re-exports them (keeps `brl`, `fallbackDescription`).

- [ ] **Step 1:** `git mv` the files; replace `'../util'` with `'../text/money.js'`, intra-folder imports get `.js` suffix.
- [ ] **Step 2:** Add `export * from './analytics/index.js'; export * from './text/money.js';` to shared index. Resolve any name collision by typecheck (rename none; report if one appears).
- [ ] **Step 3:** Point frontend imports to `@finance/shared`. Run `npm run check`. Expected: PASS, same test counts in total (shared count up, frontend down).
- [ ] **Step 4:** Commit `refactor: move analytics to packages/shared (no behaviour change)`.

---

## Phase 2: Detections

### Task 2: `descriptionKey` and `hasRealDate`

**Files:** Create `packages/shared/src/text/key.ts`; Test `packages/shared/test/key.test.ts`.

**Interfaces — Produces:**
- `descriptionKey(text: string): string`: `normalize()`, then drop digits, `*`, `#`, card suffixes like `xxxx1234`, words of ≤1 char, collapse spaces, trim.
- `hasRealDate(t: Transaction): boolean` → `!!t.date && !t.source`.

- [ ] **Step 1: Tests**
```ts
expect(descriptionKey('NETFLIX.COM 12/11 *4821')).toBe(descriptionKey('Netflix.com'));
expect(descriptionKey('Spotify P0A1B2')).toBe('spotify pab'); // digits stripped
expect(descriptionKey('Água  Lisboa')).toBe('agua lisboa');
expect(hasRealDate({ ...tx, date: '2026-11-12' })).toBe(true);
expect(hasRealDate({ ...tx, date: '2026-11-12', source: { sheet: 'x', cell: 'C5' } as any })).toBe(false);
expect(hasRealDate({ ...tx, date: undefined })).toBe(false);
```
- [ ] **Step 2:** Run `npm test -w @finance/shared -- key` → FAIL. **Step 3:** implement. **Step 4:** PASS. **Step 5:** commit.

### Task 3: Subscriptions (#1)

**Files:** Create `packages/shared/src/analytics/subscriptions.ts`; Test `packages/shared/test/subscriptions.test.ts`.

**Interfaces — Produces:**
```ts
interface Subscription {
  key: string; label: string; category: string;
  monthly: number; yearly: number; usualDay: number | null;
  lastSeen: string /* yyyy-mm */; months: number /* months seen in last 6 */;
  transactionIds: string[]; // this year's entries of the group
  priceRise?: { from: number; to: number };
  duplicateMonth?: string; // yyyy-mm with ≥2 charges
  stopped: boolean; isNew: boolean;
}
findSubscriptions(txs: Transaction[], recurring: RecurringItem[], today: Date): { items: Subscription[]; yearlyTotal: number }
```
Rules (spec + decisions): flexible, not deleted; group by `descriptionKey`; window = last 6 complete months + current month; subscription if seen in ≥3 of the 6 complete months, and amounts within ±15% of the group median **excluding the latest charge** (so one price rise stays one group); exclude keys equal to `descriptionKey` of any non-removed `RecurringItem.description`. `priceRise` if latest > previous by ≥5% and ≥ €1. `stopped` if not seen this month and `today.getDate() > usualDay + 7` (`usualDay` = median day of real-dated charges, else null → never stopped). `isNew` = qualifies now but not when evaluated with `today` = last day of previous month.

- [ ] **Step 1: Tests** (fixture builder from `packages/shared/test` helpers; today = 2026-12-20):
  - "finds a monthly charge seen 4 of 6 months" → 1 item, `monthly` = latest, `yearly` = monthly×12.
  - "price rise stays one item" (13.99 ×4 then 15.99) → 1 item, `priceRise {from:13.99,to:15.99}`.
  - "ignores a key already registered as a bill".
  - "two charges in one month → duplicateMonth".
  - "stopped when past usual day + 7 and not seen this month"; not stopped when usualDay null.
  - "isNew only in the first month it qualifies".
  - "ignores deleted entries; uses split amount (my share)".
  - "works with a single year" (only 2026 entries, today = 2026-03-20 → no throw, 0 items).
  - "2 of 6 months is not a subscription"; "amounts 30% apart are not one subscription".
- [ ] **Step 2–4:** fail → implement → pass. **Step 5:** commit.

### Task 4: Charge alerts (#2)

**Files:** Create `packages/shared/src/analytics/charges.ts`; Test `packages/shared/test/charges.test.ts`.

**Interfaces — Produces:**
```ts
type ChargeAlertKind = 'double' | 'spike' | 'firstLarge';
interface ChargeAlert { kind: ChargeAlertKind; transactionId: string; otherId?: string; amount: number; usual?: number; label: string }
export const CHARGE_THRESHOLDS = { doubleDays: 3, spikeRatio: 2.5, spikeMinDelta: 30, firstLargeMin: 150, firstLargeLookbackMonths: 12, spikeMinHistory: 3 };
chargeAlerts(txs: Transaction[], year: number, month: number): ChargeAlert[]
```
Only expense entries (any non-income, non-investment type), not deleted, in the selected month. `double` needs both `hasRealDate`, same key, |Δamount| ≤ 0.01, ≤3 days apart, reported once per pair (on the later one). `spike`: ≥3 earlier charges of the key; amount ≥ 2.5×median and ≥ median+30. `firstLarge`: key absent from the previous 12 months, amount ≥ 150.

- [ ] **Step 1: Tests:** each kind positive + one negative boundary (`2.49×`, `+29`, `149.99`, 4 days apart, sheet-sourced pair ignored); "a pair reported once"; "works with a single year".
- [ ] **Step 2–5:** fail → implement → pass → commit.

### Task 5: Trends (#3)

**Files:** Create `packages/shared/src/analytics/trends.ts`; Test `packages/shared/test/trends.test.ts`.

**Interfaces — Produces:**
```ts
interface CategoryTrend { category: string; kind: 'rising' | 'willExceed'; growth?: number; months?: number; lastMonth?: number; projected?: number; limit?: number; inMonths?: number /* 0 = this month */ }
trends(txs: Transaction[], budgets: Budget[], year: number, month: number, today: Date): CategoryTrend[]
```
`rising`: flexible category, ≥3 consecutive month-over-month increases ending at the last complete month, last month ≥ €40, mean growth ≥ 0.10. `willExceed` (budgeted categories, current month only): `spent/dayOfMonth × daysInMonth > limit` and `spent ≤ limit` → `inMonths: 0`; else if rising and not budget-exceeded, smallest n ≤ 6 with `lastMonth × (1+growth)^n > limit` → `inMonths: n`.

- [ ] **Step 1: Tests:** "3 rises ≥10% flagged", "2 rises not flagged", "below €40 not flagged", "willExceed this month by pace", "already exceeded → not willExceed", "willExceed in 2 months from growth", "past month view (not current) → no pace-based willExceed", "single year".
- [ ] **Step 2–5.**

### Task 6: Detections on screen (Início, Contas, Transações, Orçamentos) + "Transformar em conta"

**Files:**
- Create: `frontend/src/components/Subscriptions.tsx`, `frontend/src/components/Trends.tsx`, `backend/src/recurring/dto/from-subscription.dto.ts`
- Modify: `frontend/src/pages/Home.tsx`, `frontend/src/pages/Bills.tsx`, `frontend/src/pages/Transactions.tsx`, `frontend/src/pages/Budgets.tsx`, `frontend/src/api/repo.ts`, `backend/src/recurring/recurring.{controller,service}.ts`, `backend/src/statements/domain/review.ts`
- Tests: `frontend/tests/ui/detections.test.tsx`, `backend/src/recurring/recurring.service.spec.ts`, `backend/src/statements/domain/review.spec.ts`, `backend/test/catalog.e2e-spec.ts`

**Interfaces:**
- Consumes: Tasks 3–5.
- Produces: `POST /api/recurring/from-subscription` body `{ key: string; description: string; category: string; expectedAmount: number; dueDay?: number; transactionIds: string[] }` → `204`; in one `UnitOfWork`: saves `RecurringItem { key: 'fixed|'+description, type:'fixed', description, expectedAmount, dueDay, active:true }` and sets listed transactions `type:'fixed', description` (stamped `updatedAt`). Frontend `createBillFromSubscription(input)` in `repo.ts`, invalidates transactions + recurring keys; toast with **Desfazer** that restores the transactions (`restoreTransaction`) and calls `removeRecurring`.
- Statement review: if `descriptionKey(movement.description)` equals the key of an active non-removed fixed `RecurringItem` → `type: 'fixed'`, `description` = bill description. `reviewStatement` gains param `recurring: RecurringItem[]` (service passes it).

- [ ] **Step 1: Tests (backend):** service spec "creates the bill and converts the entries in one transaction" and "rolls back both if a transaction id is unknown" (404); review spec "a line matching a fixed bill is typed fixed with the bill's name"; e2e 204 + 400 on missing fields.
- [ ] **Step 2: Tests (UI)** in `detections.test.tsx` with fixtures: Contas shows "Assinaturas" with yearly total and a "subiu de €13,99 para €15,99" flag; "Transformar em conta" confirms in a small dialog listing how many entries move, calls the API, then Desfazer restores; Início shows a ⚠ card for a double charge that opens the TransactionSheet on click; Transações row shows ⚠ marker; Orçamentos shows "Tendências" with "Delivery sobe há 3 meses (+18%/mês)" and "Lazer deve passar do limite este mês".
- [ ] **Step 3:** implement. Início cards go through the existing insight card list (`Insight` with `weight`): double 90, spike 80, priceRise/duplicate 70, newSubscription 50, willExceed 75, rising 40. Cap Início detection cards at 4, highest weight first.
- [ ] **Step 4:** `npm run check` PASS. **Step 5:** commit.

---

## Phase 3: Summaries

### Task 7: Health (#6)

**Files:** Create `packages/shared/src/analytics/health.ts`; Test `packages/shared/test/health.test.ts`; Modify `frontend/src/pages/Home.tsx`; Test `frontend/tests/ui/home.test.tsx` (add cases).

**Interfaces — Produces:**
```ts
type HealthReason =
  | { code: 'negativeForecast'; saldo: number } | { code: 'overdueBills'; count: number }
  | { code: 'budgetOver'; category: string; pct: number } | { code: 'chargeAlert'; count: number }
  | { code: 'budgetNear'; category: string; pct: number } | { code: 'savingsBelowTarget'; rate: number; target: number }
  | { code: 'priceRise'; count: number } | { code: 'aheadOfUsual'; amount: number } | { code: 'billsOnTrack' };
interface MonthHealth { level: 'good' | 'attention' | 'bad'; reasons: HealthReason[] }
monthHealth(input: InsightInput & { prevYearTxs?: Transaction[] }): MonthHealth
```
bad: forecast saldo < 0, or overdue bill, or budget > 120%. attention: any charge alert, budget ≥ 80%, savings rate below `settings.savingsRateTarget`, or price rise. good: reasons `aheadOfUsual` (usual flexible spend to date − actual, when > 0) and `billsOnTrack`. Reasons sorted most severe first.

- [ ] Steps: tests for each level and precedence (bad beats attention); UI test "Início shows 'Tudo certo: …' line" and "shows 'Atenção: 1 cobrança suspeita'"; clicking scrolls to the cards (assert `scrollIntoView` called). Implement; check; commit.

### Task 8: Month report (#5)

**Files:** Create `packages/shared/src/analytics/report.ts`, `frontend/src/pages/Report.tsx`; Modify `frontend/src/components/layout/nav.ts` (add `{ id: 'report', label: 'Relatório', icon: '📄', mobile: false }`), `frontend/src/App.tsx`, `frontend/src/pages/Home.tsx`, `packages/shared/src/types.ts` (`Settings.lastReportSeen?: string`), `backend/src/settings/*` DTO/schema, `frontend/src/index.css` (print styles); Tests `packages/shared/test/report.test.ts`, `frontend/tests/ui/report.test.tsx`, `backend/src/settings/settings.service.spec.ts`.

**Interfaces — Produces:**
```ts
interface MonthReport {
  year: number; month: number;
  income: number; expenses: number; investments: number; saldo: number;
  savingsRate: number | null; savingsTarget: number;
  biggestChanges: { category: string; spent: number; usual: number; delta: number }[]; // top 3 by |delta|
  bills: { paid: number; missed: string[] };
  receivablesOutstanding: number;
  subscriptionsYearly: number;
  goals: GoalStatus[];
  nextMonth: { expectedSpend: number; expectedIncome: number; expectedSaldo: number };
}
monthReport(input: { txs: Transaction[]; recurring: RecurringItem[]; goals: Goal[]; settings: Settings; year: number; month: number; today: Date }): MonthReport
```
Banner on Início: when `today`'s month ≠ `settings.lastReportSeen` and today is in a later month than the last month with data → "O relatório de <Mês> está pronto" with Abrir (navigates to report for previous month and saves `lastReportSeen = 'YYYY-MM'` of the current month) and ✕ (saves only).

- [ ] Steps: shared tests (numbers on a fixture month, biggestChanges order, missed bills list, single year); UI tests (page renders sections, month switcher changes it, banner shows once then hides after Abrir/✕, `window.print` button); settings DTO accepts `lastReportSeen` matching `/^\d{4}-\d{2}$/`. Implement; check; commit.

---

## Phase 4: Watches (#4)

### Task 9: Watches backend + evaluation

**Files:** Create `packages/shared/src/analytics/watches.ts`, `backend/src/watches/{watches.module,watches.controller,watches.service,watches.repository,watch.schema}.ts`, `backend/src/watches/dto/watch.dto.ts`; Modify `packages/shared/src/types.ts` (`Watch`, below), `packages/shared/src/api.ts` (`Backup.version: 1 | 2 | 3`, `watches?: Watch[]`), `backend/src/backup/*`, `backend/src/app.module.ts`; Tests: `packages/shared/test/watches.test.ts`, `backend/src/watches/*.spec.ts`, `backend/test/backup.e2e-spec.ts`.

**Interfaces — Produces:**
```ts
interface Watch { id: string; name: string; target: { kind: 'category' | 'tag' | 'text'; value: string }; period: 'week' | 'month' | 'year';
  condition: { kind: 'over'; amount: number } | { kind: 'aboveUsual'; ratio: number } | { kind: 'anyCharge' }; active: boolean; createdAt: string }
interface WatchHit { watch: Watch; spent: number; limit?: number; usual?: number; transactionIds: string[] }
evaluateWatches(watches: Watch[], txs: Transaction[], today: Date): WatchHit[]
```
Period = ISO week (Mon–Sun) / calendar month / year containing `today`. Target `text` matches `descriptionKey` contains `descriptionKey(value)`. `aboveUsual` usual = mean of the same period over the previous 3 periods (zeros count). Expenses only, not deleted. API: `GET /api/watches`, `PUT /api/watches/:id` (validated DTO), `DELETE /api/watches/:id`. Backup writes v3 with `watches`; restore accepts v1/v2 (no watches) and v3.

- [ ] Steps: shared tests per period/target/condition + inactive ignored; service/controller specs; e2e backup round trip v3 and restore of a v2 file. Implement; check; commit.

### Task 10: Watches UI

**Files:** Create `frontend/src/components/Watches.tsx` (list + edit sheet); Modify `frontend/src/pages/Settings.tsx`, `frontend/src/pages/Home.tsx`, `frontend/src/api/{repo,keys}.ts`, `frontend/src/hooks.ts` (`useWatches()`); Test `frontend/tests/ui/watches.test.tsx`.

- [ ] Steps: UI tests: create "Delivery > €80/mês" from Configurações → Vigias; Início shows "Vigia: Delivery €92 de €80"; toggle inactive hides it; delete with Desfazer. Implement (hits as `Insight` weight 85); check; commit.

---

## Phase 5: Projection (#8)

### Task 11: Patrimony projection

**Files:** Create `packages/shared/src/analytics/projection.ts`, `frontend/src/components/Projection.tsx`; Modify `frontend/src/pages/Goals.tsx`; Tests `packages/shared/test/projection.test.ts`, `frontend/tests/ui/goals-projection.test.tsx`.

**Interfaces — Produces:**
```ts
interface ProjectionInput { settings: Settings; txs: Transaction[]; today: Date; months: 12 | 24 | 36 | 60; extraMonthly?: number; annualReturn?: number; rate?: number }
interface ProjectionPoint { month: string /* yyyy-mm */; totalEUR: number; brEUR: number; euEUR: number }
interface Projection { start: ProjectionPoint; monthlyContribution: number; points: ProjectionPoint[]; goalReachedAt: string | null }
projectPatrimony(input: ProjectionInput): Projection
```
start = `patrimonyBR / rate + patrimonyEU`; contribution = mean of (saldo + investments) over the last 6 complete months with data (cross-year) + `extraMonthly`; growth monthly `(1+annualReturn)^(1/12) − 1` applied to both parts; contributions added to EU. Goal = `goalBRL / rate` (EUR); `goalReachedAt` first point ≥ goal, else null. `rate` defaults to `settings.eurBrlRate`.

- [ ] Steps: shared tests (0% return linear series; 5% return compounding; goal date; no data → contribution 0; rate override changes start). UI test: Metas shows "Projeção", switching 12→60 updates the chart's last label, "+€100/mês" moves the goal date earlier. Implement with existing `charts.tsx` line chart; check; commit.

---

## Phase 6: Claude assistant

### Task 12: Tool registry (read tools) + `/api/tools`

**Files:** Create `backend/src/tools/{tools.module,tools.controller,tools.service,registry}.ts`, `backend/src/tools/read/*.ts` (one file per tool), `backend/src/tools/tool.ts`; Modify `backend/src/app.module.ts`; Tests `backend/src/tools/*.spec.ts`, `backend/test/tools.e2e-spec.ts`.

**Interfaces — Produces:**
```ts
interface ToolDef<I = unknown, O = unknown> {
  name: string; description: string; kind: 'read' | 'write';
  inputSchema: Record<string, unknown>; // JSON Schema, additionalProperties:false, all props required (nullable for optional)
  run(input: I, ctx: ToolContext): Promise<O>;
}
interface ToolContext { today: Date } // from Clock
class ToolsService { list(): ToolDef[]; get(name: string): ToolDef; runRead(name: string, input: unknown): Promise<unknown> }
```
Read tools (names exact): `search_transactions` {text, category, tag, type, from, to, minAmount, maxAmount, limit≤200}, `totals` {from, to, groupBy: 'month'|'category'|'type'}, `bills_status` {year, month}, `budgets_status` {year, month}, `goals_status` {}, `alerts` {year, month} → `{ subscriptions, charges, trends, watches, health }`, `month_report` {year, month}, `project_patrimony` {months, extraMonthly, annualReturn}, `settings_summary` {} (rate, patrimony, reserve, savingsRateTarget only). Handlers use services + shared analytics; transactions loaded for the needed years (+ previous year for history). Input validated with the schema (use `ajv`, add dependency) before `run`; invalid → 400.
HTTP: `GET /api/tools` → `[{ name, description, kind, inputSchema }]`; `POST /api/tools/:name` → result JSON; 404 unknown; 405-style 400 "write tool" if kind = write.

- [ ] Steps: one spec per tool with seeded repos (existing `testing/factories.ts`); e2e list + run + 404 + invalid input 400. Implement; check; commit.

### Task 13: Assistant settings, conversations, loop with read tools, SSE

**Files:** Create `backend/src/assistant/{assistant.module,assistant.controller,assistant.service,assistant.loop,conversations.repository,conversation.schema,system-prompt}.ts`, `backend/src/assistant/anthropic.client.ts` (provider wrapping `new Anthropic()`), `backend/src/assistant/dto/*.ts`; Modify `packages/shared/src/types.ts` (`Settings.assistant?: { enabled: boolean }`; `Conversation`, `AssistantEvent` types in `api.ts`), `backend/src/settings/*`, `backend/src/config/app.config.ts` (`anthropicKeyPresent: boolean` from `ANTHROPIC_API_KEY`), `docker-compose.yml` (`ANTHROPIC_API_KEY: ${ANTHROPIC_API_KEY:-}` on backend), `frontend/nginx.conf` (location `/api/assistant/`: `proxy_buffering off; proxy_read_timeout 300s;`), `backend/package.json` (`@anthropic-ai/sdk`), backup (conversations included, v3); Tests `backend/src/assistant/*.spec.ts` (Anthropic client mocked via provider), `backend/test/assistant.e2e-spec.ts`.

**Interfaces — Produces:**
```ts
interface Conversation { id: string; title: string; messages: Anthropic.MessageParam[]; pending?: PendingAction; applied: AppliedAction[]; createdAt: string; updatedAt: string }
type AssistantEvent =
  | { type: 'text'; delta: string } | { type: 'tool'; name: string; status: 'running' | 'done' | 'error' }
  | { type: 'proposal'; action: PendingAction } | { type: 'applied'; action: AppliedAction }
  | { type: 'done' } | { type: 'error'; message: string };
GET  /api/assistant/status → { enabled: boolean; keyPresent: boolean }
POST /api/assistant/conversations → { id }
GET  /api/assistant/conversations · GET/DELETE /api/assistant/conversations/:id
POST /api/assistant/conversations/:id/messages { text } → text/event-stream of AssistantEvent (one `data:` JSON line each)
```
Loop (`assistant.loop.ts`): append user message (first turn prefixed with `Hoje é YYYY-MM-DD.`); `client.beta.messages.stream({...Global Constraints params, system: [{type:'text', text: SYSTEM_PROMPT, cache_control:{type:'ephemeral'}}], tools: registry.map(toAnthropicTool), messages})`; forward text deltas; on `finalMessage()` append full `content` to messages; check `stop_reason` (`refusal`/`max_tokens` → `error` event); run all read `tool_use` blocks in parallel, append all `tool_result`s in one user message (`is_error` on failure); repeat; cap 15 iterations (→ `error` "limite de passos"). Disabled or no key → 409 on `messages` and `confirm` endpoints, no client call. Conversation saved after each iteration.
System prompt fixes: reply in Portuguese; amounts in €; use tools, never guess numbers; never say a change was made unless an `applied` tool result says so; for changes call the write tool (Task 14) and wait.

- [ ] Steps: loop spec with a fake stream (two iterations: tool_use → tool_result → end_turn) asserting events order and stored messages; refusal → error; 15-iteration cap; disabled → 409 and fake client never called; e2e SSE content-type and events. Implement; check; commit.

### Task 14: Write tools, proposals, confirm, undo

**Files:** Create `backend/src/tools/write/*.ts`, `backend/src/assistant/actions.ts`; Modify `backend/src/assistant/{assistant.loop,assistant.controller,assistant.service}.ts`, `backend/src/tools/tools.controller.ts` (`POST /api/tools/:name/apply` for MCP); Tests matching specs + `backend/test/assistant.e2e-spec.ts`.

**Interfaces — Produces:**
```ts
interface WriteToolDef<I> extends ToolDef<I> { kind: 'write'; describe(input: I, ctx: ToolContext): Promise<string> /* pt card text */; apply(input: I, ctx: ToolContext): Promise<{ summary: string; undo: UndoRecord }> }
interface UndoRecord { before: { collection: 'transactions' | 'budgets' | 'goals' | 'recurring' | 'watches'; key: string; doc: unknown | null; updatedAt?: string }[] }
interface PendingAction { id: string; toolUseId: string; tool: string; input: unknown; description: string }
interface AppliedAction { id: string; tool: string; description: string; undo: UndoRecord; undone: boolean }
POST /api/assistant/conversations/:id/confirm { actionId, approve } → SSE (continues loop)
POST /api/assistant/conversations/:id/undo { actionId } → 204 | 409
```
Write tools: `mark_paid` {transactionId, paid}, `set_budget` {category, monthlyLimit}, `create_watch` {name, target, period, condition}, `add_transaction` {date, description, amount, type, category, tags}, `update_transaction` {transactionId, category, description, amount, tags} (nullable = unchanged), `add_contribution` {goalId, date, amount}.
Loop: when a turn has any write `tool_use`: run reads, store **first** write as `pending` (others get `tool_result` "só uma alteração de cada vez; volte a propor depois"), emit `proposal`, end stream. Confirm approve → `apply` → `tool_result` = summary, push `AppliedAction`, emit `applied`, continue loop. Reject → `tool_result` "o utilizador recusou", continue. A new user message while pending → reject tool_result first. Confirm with unknown/already-handled actionId → 409. Undo: if any `before` record's current `updatedAt` differs from the one saved at apply time (+ the apply's own stamp) → 409 "isto mudou depois"; else restore before-images in one `UnitOfWork`, mark `undone`, append user text `[Nota da app: o utilizador desfez: <description>]`. Undo needs no Anthropic call and works when disabled.

- [ ] Steps: per-tool describe/apply/undo specs; loop spec "write tool pauses with proposal", "approve applies and continues", "reject continues with refusal result", "double confirm → 409 and applied once" (Review Focus 5), "undo after a later edit → 409", "undo works while assistant disabled", "message while pending declines it". Implement; check; commit.

### Task 15: Assistant panel (frontend) + Configurações

**Files:** Create `frontend/src/components/assistant/{AssistantPanel,MessageList,ProposalCard,useAssistant}.tsx`, `frontend/src/api/sse.ts` (POST + `ReadableStream` reader parsing `data:` lines; no EventSource since it's POST); Modify `frontend/src/components/layout/AppShell.tsx` (top-bar "Perguntar" button, `/` key when not typing in an input), `frontend/src/pages/Settings.tsx` (Assistente: status, toggle, setup text naming `ANTHROPIC_API_KEY` in `.env` + `npm run up`), `frontend/src/api/repo.ts`; Test `frontend/tests/ui/assistant.test.tsx` (fetch mocked with streamed bodies).

- [ ] Steps: UI tests: off → panel shows setup text and no request beyond `status`; streamed text renders incrementally; tool status line "a consultar transações…"; proposal card Confirmar → applied line with Desfazer → undo call; Cancelar → continues; after an applied change the store invalidates the affected keys (transactions/budgets/goals/watches); conversation list opens an old one; turning the assistant off mid-conversation shows setup text while Cancelar/Desfazer still work (Review Focus 4). Implement (markdown: render paragraphs, lists, bold only; no HTML injection); check; commit.

### Task 16: README privacy + docs

**Files:** Modify `README.md` (intro paragraph, "Runs on your computer only", new "Assistente (Claude)" section: what is sent, when, how to enable, cost note, how to disable; API table rows for new endpoints), both CHANGELOGs.

- [ ] Steps: write; `npm run check`; commit.

---

## Phase 7: MCP

### Task 17: `packages/mcp` stdio proxy

**Files:** Create `packages/mcp/{package.json,tsconfig.json,src/index.ts,src/proxy.ts,test/proxy.test.ts}`; Modify root `package.json` workspaces + `check`, README (Claude Desktop / Claude Code config snippet: `{"command":"node","args":["<repo>/packages/mcp/dist/index.js"],"env":{"FINANCE_API":"http://127.0.0.1:8080/api"}}`).

**Interfaces:** Consumes `GET /api/tools`, `POST /api/tools/:name`, `POST /api/tools/:name/apply`. Produces an MCP server (official `@modelcontextprotocol/sdk`, stdio) listing every tool with its `inputSchema`; read tools → run endpoint; write tools → apply endpoint, tool annotations `destructiveHint: true` / reads `readOnlyHint: true`.

- [ ] Steps: proxy test with a mocked `fetch` (lists tools with hints; call forwards input; HTTP error → MCP error result). Implement; check; commit.

---

## Final

- [ ] Whole-branch review (per execution method), then `superpowers:finishing-a-development-branch`.
