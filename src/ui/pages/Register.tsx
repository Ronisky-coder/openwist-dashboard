import { useMemo } from 'react';
import { useApp, useDerived } from '../../state/store';
import { Callout, PageTitle } from '../components/ui';
import { Grid, type GridRow } from '../components/Grid';
import type { Confidence, ApprovalStatus } from '../../engine/types';

const CONF: Confidence[] = ['', 'Low', 'Medium', 'High'];
const STAT: ApprovalStatus[] = ['Draft', 'Under review', 'Approved'];

export function Register() {
  const { project } = useDerived();
  const editRegister = useApp((s) => s.editRegister);
  const say = useApp((s) => s.say);
  const reg = project.register;
  const rows = useMemo<GridRow[]>(() => reg.map((r) => ({
    id: r.id, label: r.assumption, unit: r.impact + ' impact', help: `Evidence required: ${r.evidenceRequired}\nModel location: ${r.location}`,
    cells: [
      { text: r.owner, edit: r.owner, editable: true, type: 'text' as const },
      { text: r.evidenceRef, edit: r.evidenceRef, editable: true, type: 'text' as const, title: r.evidenceRequired },
      { text: r.confidence, editable: true, type: 'select' as const, options: CONF },
      { text: r.lastReviewed, edit: r.lastReviewed, editable: true, type: 'text' as const },
      { text: r.status, editable: true, type: 'select' as const, options: STAT },
      { text: r.evidenceRequired, type: 'text' as const, tone: 'muted' as const },
    ],
  })), [reg]);
  const onCommit = (id: string, col: number, text: string): string | null => {
    const r = reg.find((x) => x.id === id)!;
    if (col === 0) editRegister(id, 'owner', text);
    else if (col === 1) editRegister(id, 'evidenceRef', text);
    else if (col === 2) editRegister(id, 'confidence', text);
    else if (col === 3) {
      if (text && !/^\d{4}-\d{2}-\d{2}$/.test(text)) return 'Use the date format YYYY-MM-DD, e.g. 2026-12-19.';
      editRegister(id, 'lastReviewed', text);
    } else if (col === 4) {
      if (text === 'Approved') {
        if (!r.owner.trim()) { say('Assign an owner before approving.', 'warn'); return 'Assign an owner before approving this assumption.'; }
        if (!r.evidenceRef.trim()) say('Approved without an evidence reference. Add the source in the Evidence column.', 'warn');
        if (r.confidence === '' || r.confidence === 'Low') say('Approved with low or no confidence rating.', 'warn');
        if (!r.lastReviewed) editRegister(id, 'lastReviewed', new Date().toISOString().slice(0, 10));
      }
      editRegister(id, 'status', text);
    }
    return null;
  };
  const draft = reg.filter((r) => r.status === 'Draft').length;
  return (
    <>
      <PageTitle title="Register" />
      {draft > 0 && <Callout tone="warn">{draft} of {reg.length} assumptions are draft.</Callout>}
      <Grid
        cols={[{ header: 'Owner', sub: 'named person', width: 160 }, { header: 'Current evidence reference', sub: 'document, report, contract', width: 220 }, { header: 'Confidence', width: 105 }, { header: 'Last reviewed', sub: 'YYYY-MM-DD', width: 112 }, { header: 'Approval status', width: 125 }, { header: 'Evidence required', width: 380 }]}
        rows={rows} labelHeader="Assumption / driver" labelWidth={300} onCommit={onCommit} onToast={say}
      />
    </>
  );
}
