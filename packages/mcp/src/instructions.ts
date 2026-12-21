/**
 * Units and vocabulary the model needs to read the finance tools correctly. Sent as the MCP server `instructions`
 * (static: it describes the app's data model, not a running instance). The backend tool descriptions repeat the
 * short version of these notes next to the fields they apply to.
 */
export const INSTRUCTIONS = `Tools over the user's personal finance app (read-only). Answer in Portuguese (pt) unless the user writes in another language.

Units
- All amounts are EUR, unless a field name or a currency field says BRL (patrimonyBR, goalBRL, goals whose currency is 'BRL').
- pct, savingsRate, savingsTarget and savingsRateTarget are fractions between 0 and 1 (0.42 = 42%), never percentages. A budget pct above 1 is over budget.
- Dates are YYYY-MM-DD; months are 1 to 12 (1 = January); "from"/"to" of totals are YYYY-MM.

Transaction types
- income = receita
- investment = investimento (counts toward savings, not an expense)
- fixed = contas fixas (recurring bills)
- variable = gastos variáveis do dia a dia
- additional = gastos extras/pontuais
A transaction with a split was paid for a group: amount is only the user's share, split.total is what was paid, and split.receivedOn null means the others have not paid back yet. The saldo in totals excludes pending reimbursements, unlike the saldo card in the app's Início screen.

Categories
- Category names are Portuguese labels and must match exactly. Discover them with the totals tool, groupBy "category", before filtering by one.

Health reason codes (alerts -> health.reasons)
- negativeForecast: the projected end-of-month saldo is negative.
- overdueBills: bills are past their due date and not paid (count).
- budgetOver: a category budget is over its limit (pct above 1).
- budgetNear: a category budget is close to its limit (warning).
- chargeAlert: unusual charges were detected this month (count).
- savingsBelowTarget: the savings rate so far is under the savings target (rate, target are fractions).
- priceRise: recurring charges whose price went up (count).
- aheadOfUsual: the month is going better than the usual one by this amount (EUR).
- billsOnTrack: the expected bills are all on track.`;
