import { useMemo } from 'react';
import { useApp, useDerived } from '../../state/store';
import { Callout, PageTitle } from '../components/ui';
import { Grid, type GridCell, type GridRow } from '../components/Grid';
import { ACTUAL_FIELDS, parseNumber } from '../../engine/actuals';
import { fmtInt, fmtM } from '../../engine/format';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function Actuals() {
  const { project, actualsSummary } = useDerived();
  const say = useApp((s) => s.say);
  const runBatch = useApp((s) => s.runBatch);
  const editActual = useApp((s) => s.editActual);
  const editText = useApp((s) => s.editActualText);
  const setClosed = useApp((s) => s.setClosed);
  const acts = project.actuals;

  const cols = [
    ...ACTUAL_FIELDS.map((f) => ({ header: f.label.replace(' revenue', ''), sub: f.unit, width: 112 })),
    { header: 'Notes / source reference', sub: 'text', width: 260 },
    { header: 'Month closed?', sub: 'tick when reconciled', width: 120 },
  ];
  const rows = useMemo<GridRow[]>(() => {
    const out: GridRow[] = [];
    acts.forEach((a, i) => {
      const [yy, mm] = a.month.split('-').map(Number);
      if (mm === 1) {
        const s = actualsSummary[yy - project.inputs.startYear];
        out.push({ id: `y${yy}`, kind: 'section', label: `FY${yy} — ${s.closedMonths}/12 months closed${s.complete ? ' · full year closed' : ' · incomplete year, not compared with forecast'}`, cells: [] });
      }
      const cells: GridCell[] = ACTUAL_FIELDS.map((f) => {
        const v = a[f.key];
        return { text: v == null ? '' : f.kind === 'count' ? fmtInt(v) : fmtM(v, 3).replace('—', '0'), edit: v == null ? '' : String(v), editable: true, type: 'number', tone: a.closed ? undefined : undefined };
      });
      cells.push({ text: a.notes, edit: a.notes, editable: true, type: 'text' });
      cells.push({ text: a.closed ? '1' : '0', editable: true, type: 'tick', title: 'Mark closed only after bank, billing, receivables, payables, payroll, capex and funding receipts are reviewed.' });
      out.push({ id: `m${i}`, label: `${MONTHS[mm - 1]} ${yy}`, unit: a.closed ? 'closed' : '', cells });
    });
    return out;
  }, [acts, actualsSummary, project.inputs.startYear]);

  const onCommit = (rowId: string, col: number, text: string): string | null => {
    const i = Number(rowId.slice(1));
    const a = acts[i];
    if (!a) return null;
    if (col === ACTUAL_FIELDS.length + 1) {
      const next = !a.closed;
      if (next && a.closingCash == null) say(`${a.month}: closing cash is blank. Reconcile to the bank before closing.`, 'warn');
      setClosed(i, next);
      return null;
    }
    if (a.closed && text !== '' ) say(`${a.month} is closed. If this is a restatement, explain it in Notes.`, 'warn');
    if (col === ACTUAL_FIELDS.length) { editText(i, 'notes', text); return null; }
    const f = ACTUAL_FIELDS[col];
    const n = parseNumber(text);
    if (n === undefined) return `"${text}" is not a valid number.`;
    if (f.kind === 'count' && n != null && (n < 0 || !Number.isInteger(n))) return `${f.label} must be a whole number.`;
    editActual(i, f.key, n, f.label);
    return null;
  };

  const closed = actualsSummary.reduce((s, y) => s + y.closedMonths, 0);
  return (
    <div className="content flush" style={{ height: '100%' }}>
      <div style={{ padding: '22px 26px 0' }}>
        <PageTitle title="Monthly actuals">
          Enter closed-month results from accounting, billing and payroll records. Amounts in KES millions unless stated. Leave future months blank; enter zero when the true result is zero.
        </PageTitle>
        <Callout>
          <b>{closed}</b> of 60 months closed. Tick <b>Month closed?</b> only once the month is fully reconciled. Annual comparisons with the forecast switch on only when all 12 months of a year are closed, because a partial year can never be compared fairly with a full-year forecast. You can paste a block straight from Excel.
        </Callout>
      </div>
      <div style={{ flex: 1, minHeight: 0, padding: '0 26px 26px', display: 'flex' }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <Grid fill cols={cols} rows={rows} labelHeader="Month end" labelWidth={150} onCommit={onCommit} onBulk={(fn) => runBatch('Actuals', fn)} onToast={say} />
        </div>
      </div>
    </div>
  );
}
