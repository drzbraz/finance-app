# Frontend changelog

Versions follow [semver](https://semver.org). Released with `npm run release -- frontend <bump>`.

## Unreleased

- Início, Contas, Transações and Orçamentos show what Pierre detects: double and unusual charges, subscriptions (price rises, duplicates, "Transformar em conta") and trends.
- Início opens with a one-line answer to "Am I doing okay?" (Tudo certo / Atenção / Cuidado) with the reasons; clicking it scrolls to the cards.
- New Relatório page (sidebar, printable): month totals against the savings target, biggest changes against the usual month, bills paid and missed, what is still to receive, subscriptions per year, goals and next month's outlook. Início offers it once a month: "O relatório de <mês> está pronto".
- New Vigias in Configurações: your own rules (a category, tag or text, per week/month/year; over a value, above the usual, or any charge). Início shows a card when one is hit; Desfazer brings back a deleted one.
- Metas has a "Projeção" card: where your patrimony could be in 1, 2, 3 or 5 years from your usual monthly saving, with optional extra per month, annual return and exchange rate, and the month the goal is reached.
- Vigias "acima do normal" now compare with the average of up to 3 earlier periods you have data for (a yearly one no longer fires early), and weekly Vigias ignore spreadsheet dates.
- A steady twice-a-month charge is no longer flagged as a duplicate subscription; Transações shows "Cobrança dupla" over "Primeira cobrança grande"; the January forecast uses last year like the health line.

## 1.0.0 (2026-10-22)

- Data now lives in the backend (`/api`) instead of the browser's IndexedDB; every screen is unchanged.
- Spreadsheet import, xlsx export and JSON backups go through the server.
- Served by nginx in Docker, which proxies `/api` to the backend (CSP `connect-src 'self'`).
