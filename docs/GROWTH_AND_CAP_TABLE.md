# Growth & KPIs and Cap table

## Growth & KPIs (sidebar: Performance)
All actual figures use **closed months only**. Ratios are fractions shown as percentages.

| Metric | Definition |
|---|---|
| Revenue growth, month on month | revenue ÷ previous month's revenue − 1. Shown only when the previous month is also closed and had revenue (no growth is invented across a gap or from zero). |
| Average, last 3 months | mean of the last three month-on-month rates |
| Compound monthly growth rate | (last revenue ÷ first revenue)^(1 ÷ months between) − 1 |
| Gross margin | (revenue − direct costs) ÷ revenue |
| EBITDA margin | (revenue − direct costs − payroll − non-payroll) ÷ revenue |
| Opex % of revenue | (payroll + non-payroll) ÷ revenue |
| Revenue mix | each stream ÷ total revenue; always adds to 100% |
| Exa revenue per subscriber, API revenue per customer | stream revenue ÷ month-end count, in KES per month |
| Net burn | change in closing cash less funding received in the month (before funding) |
| Implied monthly growth (forecast) | (1 + annual growth)^(1/12) − 1 |
| Growth vs plan | average of the last three monthly growth rates compared with the monthly rate implied by the forecast for that year: ahead, on plan (within ±1 point), behind, or n/a. The first plan year starts from zero, so it implies no monthly rate and reports n/a. |

## Cap table (sidebar: Performance)
- **Holders** (founder, investor, option pool, other) and **rounds** (founding shares, priced rounds, option pool issues). Rounds carry a status: Planned, Term sheet, Signed, Received. The ownership view can show *issued today* (received), *signed or received*, or *if planned rounds complete*.
- **Priced round maths.** Price per share = pre-money valuation ÷ shares in issue before the round. New shares for each investor = investment ÷ price, rounded down to whole shares. Post-money = price × shares after. Dilution = new shares ÷ shares after.
- **Rounds are applied in date order**, whatever order they were entered in.
- **Funding reconciliation.** For each forecast year, the funding in the model is compared with rounds recorded as signed or received (Backed), planned only, or not recorded. The Checks page and the Dashboard warn when forecast funding is not backed. Funding is not cash until received.
- **Model a round.** Enter an investment, a pre-money valuation and an optional option-pool top-up; the tool shows price per share, new shares, post-money, dilution and each holder's before and after stake. Nothing is saved.
- **Not modelled:** convertible notes and SAFEs, liquidation preferences, anti-dilution, vesting, secondary sales, and warrants. Share counts are whole numbers. This is a tracking tool, not a legal share register: the company secretary's register governs.
- **Privacy.** Exa sees holders as "Founder A", "Investor B" unless an admin ticks *Let Exa see shareholder names*. Report ownership tables use the same labels as the narrative.

## Exa and reports
Both areas are added to the data block Exa receives, with the figures pre-computed by the app, so answers like "what is our growth against plan" and "what do founders own after the Series A" are grounded. Two report templates use them: **Growth and KPI review** and **Investor update**.
