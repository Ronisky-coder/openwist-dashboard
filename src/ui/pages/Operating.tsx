import { useMemo } from 'react';
import { useApp, useDerived } from '../../state/store';
import { Callout, PageTitle } from '../components/ui';
import { Grid, type GridRow } from '../components/Grid';
import { calcRow, F, inputRow, section, type InputSpec } from '../gridBuilders';
import { useSeriesCommit } from '../useInputs';

export function Operating() {
  const { project, model: m } = useDerived();
  const inp = project.inputs;
  const say = useApp((s) => s.say);
  const runBatch = useApp((s) => s.runBatch);
  const A = 'Operating plan';
  const years = m.years;
  const h = inp.headcount; const l = inp.loadedCost; const n = inp.nonPayroll;

  const specs: InputSpec[] = useMemo(() => {
    const t = (id: string, label: string, group: 'headcount' | 'loadedCost' | 'nonPayroll', key: string, values: number[], unit: string, fmt: (v: number) => string, help?: string): InputSpec =>
      ({ id, label, unit, help, path: [group, key], values, area: A, fmt, min: 0, integer: group === 'headcount' });
    return [
      t('hRnd', 'Research & engineering FTE', 'headcount', 'rnd', h.rnd, 'year-end FTE', F.int, 'Year-end full-time equivalents. Payroll uses the average of opening and closing headcount, a rough planning method.'),
      t('hGtm', 'Go-to-market FTE', 'headcount', 'gtm', h.gtm, 'year-end FTE', F.int),
      t('hGa', 'G&A FTE', 'headcount', 'ga', h.ga, 'year-end FTE', F.int),
      t('hSaf', 'Safety / compliance FTE', 'headcount', 'safety', h.safety, 'year-end FTE', F.int),
      t('lRnd', 'Research & engineering loaded cost per FTE', 'loadedCost', 'rnd', l.rnd, 'KESm / year', F.m2, 'Full cost to the company per year: gross salary, employer statutory contributions, benefits, insurance, allowances and bonuses, not just take-home pay.'),
      t('lGtm', 'Go-to-market loaded cost per FTE', 'loadedCost', 'gtm', l.gtm, 'KESm / year', F.m2),
      t('lGa', 'G&A loaded cost per FTE', 'loadedCost', 'ga', l.ga, 'KESm / year', F.m2),
      t('lSaf', 'Safety / compliance loaded cost per FTE', 'loadedCost', 'safety', l.safety, 'KESm / year', F.m2),
      t('nRes', 'Research, models, datasets & engineering', 'nonPayroll', 'research', n.research, 'KESm', F.m1, 'Budgets before the scenario cost multiplier. Record an owner, supplier, timing and whether each is committed or discretionary.'),
      t('nSal', 'Sales, marketing & ecosystem', 'nonPayroll', 'sales', n.sales, 'KESm', F.m1),
      t('nAdm', 'G&A, legal, finance & operations', 'nonPayroll', 'admin', n.admin, 'KESm', F.m1),
      t('nCld', 'Cloud, software & tools (non-direct delivery)', 'nonPayroll', 'cloud', n.cloud, 'KESm', F.m1, 'Avoid double counting: a cloud bill must sit in direct delivery cost OR here, never both.'),
    ];
  }, [h, l, n]);
  const by = (id: string) => inputRow(specs.find((s) => s.id === id)!);
  const rows: GridRow[] = [
    section('a', 'End-year headcount'),
    by('hRnd'), by('hGtm'), by('hGa'), by('hSaf'),
    calcRow('fte', 'Total end-year FTE', m.operating.fteTotal, F.int, { kind: 'total' }),
    section('b', 'Loaded annual cost per FTE'),
    by('lRnd'), by('lGtm'), by('lGa'), by('lSaf'),
    section('c', 'Payroll (average FTE × loaded cost)'),
    calcRow('pR', 'Research & engineering payroll', m.operating.payroll.rnd, F.m1, { unit: 'KESm' }),
    calcRow('pG', 'Go-to-market payroll', m.operating.payroll.gtm, F.m1, { unit: 'KESm' }),
    calcRow('pA', 'G&A payroll', m.operating.payroll.ga, F.m1, { unit: 'KESm' }),
    calcRow('pS', 'Safety / compliance payroll', m.operating.payroll.safety, F.m1, { unit: 'KESm' }),
    calcRow('pT', 'Total payroll', m.operating.payroll.total, F.m1, { kind: 'total', unit: 'KESm' }),
    section('d', 'Non-payroll operating expenses (budget before scenario multiplier)'),
    by('nRes'), by('nSal'), by('nAdm'), by('nCld'),
    calcRow('npT', `Total non-payroll after ${m.scenario} multiplier (${inp.scenarioDefs[m.scenario].opex.toFixed(2)}×)`, m.operating.nonPayroll.total, F.m1, { kind: 'total', unit: 'KESm' }),
    section('e', 'Totals and capital expenditure'),
    calcRow('opex', 'Total operating expenses (payables basis)', m.operating.totalOpex, F.m1, { unit: 'KESm', help: 'As in the original workbook: (payroll + scaled non-payroll) × operating cost multiplier. This is the base for supplier payables. The P&L itself shows payroll and non-payroll separately.' }),
    calcRow('capex', 'Capital expenditure (edit in Assumptions)', m.operating.capex, F.m1, { unit: 'KESm' }),
  ];
  const onCommit = useSeriesCommit(specs, years);
  return (
    <>
      <PageTitle title="Operating plan">Hiring, loaded employment cost and non-payroll budgets turn into operating expense. Blue cells are inputs; paste a block from Excel to fill several years at once.</PageTitle>
      <Callout>
        Use a role-by-role hiring plan in the live model: what work justifies each role, when the person starts and the full employer cost. The year-end headcount method used here is a planning shortcut.
      </Callout>
      <Grid cols={years.map((y) => ({ header: y }))} rows={rows} labelHeader="Operating plan" onCommit={onCommit} onBulk={(fn) => runBatch(A, fn)} onToast={say} labelWidth={430} />
    </>
  );
}
