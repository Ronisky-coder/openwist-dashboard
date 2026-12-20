# Phase 0: model specification

Source: `Openwist_CEO_Reusable_Financial_Model.xlsx` (14 sheets, 778 formulas) and the CEO Financial Model Handbook.
This document maps every sheet to the module that implements it, and records exactly where the app matches, extends or deliberately differs.

## 1. Sheet-to-module map

| Workbook sheet | App page | Code |
|---|---|---|
| Assumptions | Assumptions | `engine/types.ts` (`Inputs`), `excel/layout.ts` (cell map) |
| Revenue Build | Revenue build | `engine/model.ts` revenue and direct-cost section |
| Operating Plan | Operating plan | `engine/model.ts` headcount, payroll, non-payroll |
| P&L | Profit & loss | `engine/model.ts` P&L section |
| Cash Flow | Cash flow | `engine/model.ts` working-capital and cash walk |
| Balance Sheet | Balance sheet | `engine/model.ts` balance section |
| Checks | Checks | `engine/model.ts` (`checks`), `engine/checks.ts` |
| Dashboard | Dashboard | `ui/pages/Dashboard.tsx`, KPIs in `model.kpis` |
| Actuals Input | Actuals | `engine/actuals.ts`, `ui/pages/Actuals.tsx` |
| Actuals Summary | Actuals (section headers), Variance | `summarizeActuals` |
| Variance Review | Variance | `varianceReview` |
| Assumption Register | Register | `engine/defaults.ts` (14 rows), `ui/pages/Register.tsx` |
| CEO Guide / Read Me | Model notes, tooltips | `ui/pages/Notes.tsx` |

## 2. Calculation chain (all KES millions unless noted)

```
avg Exa subs        = (prior year-end + this year-end) / 2           (prior = 0 in year 1)
Exa revenue         = avg subs x price(KES) x 12 / 1e6 x revMult
API revenue         = customers x revenue/customer(KES) x 12 / 1e6 x revMult
Institutional       = contracts x avg value(KES) / 1e6 x revMult
Services            = projects x fee(KES) / 1e6 x revMult
Other               = input(KESm) x revMult
Direct cost (each)  = - revenue line x direct-cost %
Gross profit        = revenue + direct costs

Payroll (team)      = average(opening FTE, closing FTE) x loaded cost/FTE
Non-payroll (each)  = budget x opexMult
Total opex (AP base)= (payroll + non-payroll after mult) x opexMult      <- as in workbook row 31

EBITDA              = gross profit - payroll - non-payroll
D&A                 = - capex / useful life                              <- same-year capex only
Tax                 = - max(0, pre-tax x rate)

AR                  = revenue x DSO / 365
AP                  = total opex x DPO / 365
Deferred revenue    = revenue x %
Operating cash      = EBITDA + tax + (-chg AR) + chg AP + chg deferred
Net change in cash  = operating cash - capex + equity
Shortfall           = max(0, minimum cash - ending cash)

PP&E                = prior + capex + D&A(negative)
Paid-in capital     = opening cash + cumulative equity
Retained earnings   = cumulative net income
Check               = assets - liabilities - equity   (must be 0)
```

## 3. Fidelity notes

Behaviours deliberately preserved so the app equals the workbook:

1. The opex multiplier is applied to non-payroll budgets, and again in "Total operating expenses" (the payables base). The P&L is unaffected; only supplier payables differ in Downside and Upside.
2. Depreciation uses the current year's capex only. Earlier purchases stop depreciating, so net PP&E is overstated in later years. Listed in the handbook backlog as "Fixed assets: simplified".
3. Tax on positive income only; no loss carry-forward.
4. FX rate is stored but not used in any calculation.

Deliberate differences (documented in the app under *Model notes*):

1. **Opening cash** is treated as opening paid-in capital. The workbook assumes zero; a non-zero value would unbalance its balance sheet. Results are identical when opening cash is 0.
2. **Annual actuals** include only months ticked *closed*. The workbook's `SUMIFS` summed every entered month and its closing-cash `LOOKUP` returned the last row of the year even when blank. Results are identical for a fully closed year, which is the only case the variance review shows.
3. **Reconciliation checks** compare independent computations (stream total vs P&L revenue; opening cash plus every cash line vs ending cash). In the workbook these compared cells that link to the same source, so they could not fail.

App-only additions: evidence and ownership checks, funding-dependence test, month-sequence check, versions, audit trail, month-end checklist, PDF board pack.

## 4. Verification

* `tests/engine.test.ts` compares 45 calculated rows (5 years each) against the cached results stored in the original workbook, to 9 decimal places, and asserts the handbook figures: revenue 13.60 / 879.46, EBITDA (32.95) / 283.94, ending cash 61.34 / 122.25 / 113.07 / 116.10 / 262.45, CAGR about 183.6%, EBITDA-positive 2030E, 54 FTE, all checks zero.
* Excel export was recalculated independently in LibreOffice (778 formulas, 0 errors) for a modified Downside case; revenue, EBITDA, net income, payables, ending cash, balance check and FTE matched the engine to 1e-13.
* Round-trip test: export, then import, reproduces identical inputs, actuals and register; both original charts are retained.
