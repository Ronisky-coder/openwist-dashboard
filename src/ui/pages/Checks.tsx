import { useDerived, useApp } from '../../state/store';
import { Badge, Card, PageTitle, sevLabel } from '../components/ui';
import { fmtM } from '../../engine/format';

export function Checks() {
  const { checks, health, model: m } = useDerived();
  const setPage = useApp((s) => s.setPage);
  const groups = ['Integrity', 'Cash', 'Evidence', 'Actuals'] as const;
  const goto: Record<string, 'register' | 'actuals' | 'assumptions' | 'cashflow'> = { Evidence: 'register', Actuals: 'actuals', Cash: 'cashflow', Integrity: 'assumptions' };
  return (
    <>
      <PageTitle title="Model checks" right={<Badge sev={health.severity}>{health.fails} fail · {health.warns} to review</Badge>}>
        Arithmetic tie-outs, cash warnings and evidence controls. Resolve every red flag before the numbers are circulated. A zero balance check proves internal consistency only, not that the assumptions are true.
      </PageTitle>
      {groups.map((g) => (
        <Card key={g} title={g === 'Integrity' ? 'Integrity (arithmetic)' : g === 'Cash' ? 'Cash and funding' : g === 'Evidence' ? 'Evidence and governance' : 'Monthly actuals'} className="mb">
          <table className="plain">
            <thead><tr><th style={{ width: 90 }}>Status</th><th>Check</th>{g === 'Integrity' || g === 'Cash' ? m.years.map((y) => <th key={y} className="r">{y}</th>) : <th>Detail</th>}</tr></thead>
            <tbody>
              {checks.filter((c) => c.group === g).map((c) => (
                <tr key={c.id}>
                  <td><Badge sev={c.severity}>{sevLabel(c.severity)}</Badge></td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{c.label}</div>
                    <div className="muted" style={{ fontSize: 12, maxWidth: 560 }}>{c.detail}</div>
                    {c.severity !== 'pass' && g !== 'Integrity' && <a style={{ cursor: 'pointer', fontSize: 12 }} onClick={() => setPage(goto[g])}>Go there →</a>}
                  </td>
                  {c.perYear ? c.perYear.map((p) => (
                    <td key={p.year} className="r" style={{ color: p.severity === 'fail' ? 'var(--bad)' : p.severity === 'warn' ? 'var(--warn)' : 'var(--ok)' }}>
                      {c.id === 'balance' || c.id === 'revenue' || c.id === 'cashTie' ? (Math.abs(p.value) < 1e-9 ? '0.00' : fmtM(p.value, 4)) : c.id === 'shortfall' ? fmtM(p.value, 1) || '0.0' : p.value === 0 ? '0' : String(p.value)}
                    </td>
                  )) : <td className="muted" style={{ fontSize: 12 }}>—</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ))}
    </>
  );
}
