# Openwist Management Dashboard

A Windows desktop application that automates the Openwist CEO financial model: assumptions, five-year forecast, three statements, scenarios, model checks, monthly actuals, month-end close, variance review, evidence register, versions, audit trail, Excel export/import and a PDF board pack.

Built with Electron + React + TypeScript. One user, one PC. Data stays on the PC (no server, no cloud).

---

## 1. Get the `.exe` from GitHub (no coding required)

1. Create a **new private repository** on GitHub (for example `openwist-dashboard`).
2. Upload everything in this folder to the repository root (drag the files into the GitHub web page, or use `git push`). The folder `.github/workflows/` must be included; it contains the build recipe.
3. Open the **Actions** tab. The workflow **Build Openwist Management Dashboard (Windows)** starts automatically on every push. (First time: click *Enable workflows* if GitHub asks.)
4. When the run turns green (about 5 to 8 minutes), open it and download **Openwist-Management-Dashboard-windows** from *Artifacts*. Inside are:
   * `Openwist-Management-Dashboard-Setup-1.0.0.exe`: the installer (adds Start-menu and desktop shortcuts).
   * `Openwist-Management-Dashboard-Portable-1.0.0.exe`: runs without installing; copy it to a USB stick or a folder.
5. **To publish an official release**, create a tag and push it: `git tag v1.0.0 && git push origin v1.0.0`. The workflow then attaches both `.exe` files to a GitHub Release.

The workflow runs the type-check and the tests first. If the calculation engine ever stops matching the Excel model, the build fails and no installer is produced.

### First launch and Windows SmartScreen
The app is **not code-signed**, so Windows may show "Windows protected your PC". Click **More info → Run anyway**. To remove the warning, buy a code-signing certificate and add it as GitHub secrets (`CSC_LINK`, `CSC_KEY_PASSWORD`), then delete the `CSC_IDENTITY_AUTO_DISCOVERY` line from the workflow.

---

## 2. Using the app

| Where | What you do |
|---|---|
| **Top bar** | Switch scenario (Downside / Base / Upside). The pill shows model health; click it for Checks. `Ctrl+S` saves. |
| **Assumptions** | Click a blue cell and type, or select a cell and press `Enter`. Paste a block from Excel with `Ctrl+V`. Units are labelled (KES vs KESm; percentages are typed as `40` for 40%). |
| **Operating plan** | Headcount, loaded cost per FTE and non-payroll budgets. |
| **Revenue / P&L / Cash flow / Balance sheet** | Read-only, always in sync. Calculated cells cannot be typed over. |
| **Checks** | Balance sheet, revenue tie-out, cash tie-out, negative cash, funding shortfall, plus evidence and actuals controls. |
| **Actuals** | 60 monthly rows. Tick **Month closed?** only after reconciliation. |
| **Month-end close** | The handbook's seven steps with evidence reminders; archive a dated, approved version. |
| **Variance** | Actual vs forecast. A year unlocks only when all 12 months are closed ("INCOMPLETE YEAR — DO NOT COMPARE" otherwise). |
| **Register** | Owner, evidence, confidence, review date, approval status for the 14 material assumptions. |
| **Reports & export** | Excel model export (your original workbook with the app's inputs; formulas and both charts preserved), PDF board pack, Excel import, project file save/open. |
| **Growth & KPIs** | Month-on-month and compound growth, margins, revenue mix, customers and growth tracked against the plan. |
| **Cap table** | Shareholders, funding rounds by status, price per share, ownership, dilution, a round calculator, and a check that the forecast's funding is backed by recorded rounds. See `docs/GROWTH_AND_CAP_TABLE.md`. |
| **Valuation** | Indicative pre-money range from three methods, evidence quality, sensitivity, comparison with recorded rounds, and snapshots over time. |
| **Workspace** | Share data between PCs with sign-in, roles, live updates and shared Exa chat history. Setup in `docs/WORKSPACE.md`. |
| **Report studio** | Pick a report (monthly, board outlook, cash review), audience and length. Exa writes the narrative; the app computes every table and chart and flags figures it cannot find in the data. Edit, redo, export PDF. |
| **Exa Advisor** (round button, bottom right) | Chat that answers from this app's data (profit, cash, variance, risks) and gives clearly labelled advice. The administrator adds the Exa API key once; see `docs/EXA_ADVISOR.md`. |
| **Versions & audit** | Dated snapshots with approver and change log; who changed what, from what to what. CSV export. |

Shortcuts: `Ctrl+K` search pages and actions · `Ctrl+S` save · `Ctrl+\` collapse the sidebar.

Grid keys: arrows move · `Enter`/`F2`/typing edits · `Tab` moves right · `Delete` clears · `Esc` cancels · `Ctrl+C` copies a cell · `Ctrl+V` pastes a block.

**Saving:** every change autosaves to the PC within a second (`%APPDATA%\Openwist Management Dashboard\working-project.json`). Use **Save as…** on *Reports* to create a `.owm` file you can back up or move to another PC.

**Importing your existing workbook:** *Reports → Import .xlsx*. Assumptions, hiring plan, actuals and register load from the Openwist workbook layout.

---

## 3. For developers

```bash
npm install
npm test            # engine vs the real workbook, Excel round trip, Exa Advisor
npm run dev         # Vite + Electron with hot reload
npm run dev:web     # UI only, in a browser (files download instead of dialogs)
npm run dist        # build the Windows installer + portable .exe into ./release (run on Windows)
```

```
electron/        main.cjs (window, dialogs, autosave, PDF), preload.cjs (secure bridge)
src/engine/      model.ts (calculation), checks.ts, actuals.ts, defaults.ts, types.ts
src/excel/       xlsxRead.ts, importer.ts, exporter.ts (patches the original workbook), layout.ts
src/state/       store.ts (project, audit, versions, derived values)
src/ui/          App shell, Grid (spreadsheet-style editor), pages/
src/report/      boardPack.ts (PDF HTML)
tests/           engine + Excel round-trip tests; fixtures/ holds the original workbook
docs/MODEL_SPEC.md   sheet-by-sheet specification and fidelity notes
```

To change the Excel template, replace `src/assets/template.xlsx`, then run `node scripts/embed-template.mjs`.
Security: no remote content, strict CSP, context isolation, sandboxed renderer, narrow IPC bridge.

## 4. Scope of version 1.0

Same simplifications as handbook section 13 (annual forecast, simplified tax, no debt/VAT/FX schedules). They are listed inside the app under **Model notes**. Next backlog items: 24-month monthly forecast, contract register, fixed-asset register, debt and tax schedules, 13-week cash view.
