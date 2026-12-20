import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

export interface GridCol { header: string; sub?: string; width?: number }
export interface GridCell {
  text: string;
  editable?: boolean;
  tone?: 'neg' | 'bad' | 'ok' | 'warn' | 'muted';
  type?: 'number' | 'text' | 'select' | 'tick';
  options?: string[];
  edit?: string; // raw text shown when editing
  key?: boolean; // key assumption (needs explicit review)
  title?: string;
}
export interface GridRow {
  id: string;
  kind?: 'data' | 'section' | 'total' | 'sub';
  label: string;
  unit?: string;
  help?: string;
  cells: GridCell[];
}
interface Props {
  cols: GridCol[];
  rows: GridRow[];
  labelHeader?: string;
  fill?: boolean;
  /** Return an error message to reject the edit, or null to accept. */
  onCommit?: (rowId: string, col: number, text: string) => string | null;
  /** Wrap multi-cell pastes so they count as one audit entry. */
  onBulk?: (fn: () => void) => void;
  onToast?: (text: string, tone: 'ok' | 'warn' | 'bad') => void;
  labelWidth?: number;
}

type Pos = { r: number; c: number };

/** Editable, spreadsheet-style grid: arrow keys, Enter/F2/typing to edit, Tab, Delete, copy, paste from Excel. */
export function Grid({ cols, rows, labelHeader = '', fill, onCommit, onBulk, onToast, labelWidth }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<Pos | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [errCell, setErrCell] = useState<string | null>(null);
  const editingRef = useRef(false);
  editingRef.current = editing;

  const isData = (r: number) => rows[r] && rows[r].kind !== 'section';
  const cellAt = (p: Pos) => rows[p.r]?.cells[p.c];

  const focusWrap = () => requestAnimationFrame(() => { if (!editingRef.current) wrapRef.current?.focus({ preventScroll: true }); });

  const move = useCallback((from: Pos, dr: number, dc: number): Pos => {
    let { r, c } = from;
    c = Math.max(0, Math.min(cols.length - 1, c + dc));
    if (dr !== 0) {
      let n = r + dr;
      while (n >= 0 && n < rows.length && !isData(n)) n += dr;
      if (n >= 0 && n < rows.length) r = n;
    }
    return { r, c };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, cols.length]);

  useEffect(() => {
    if (!sel) return;
    const el = wrapRef.current?.querySelector(`[data-rc="${sel.r}-${sel.c}"]`);
    (el as HTMLElement | null)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [sel]);

  const flashError = (p: Pos, msg: string) => {
    setErrCell(`${p.r}-${p.c}`);
    onToast?.(msg, 'bad');
    setTimeout(() => setErrCell(null), 600);
  };

  const commit = (p: Pos, text: string): boolean => {
    const row = rows[p.r];
    if (!row || !onCommit) return true;
    const err = onCommit(row.id, p.c, text);
    if (err) { flashError(p, err); return false; }
    return true;
  };

  const startEdit = (p: Pos, initial?: string) => {
    const cell = cellAt(p);
    if (!cell?.editable) return;
    if (cell.type === 'select' || cell.type === 'tick') return;
    // flushSync mounts the input immediately so fast typing never loses its first characters.
    flushSync(() => { setSel(p); setDraft(initial ?? cell.edit ?? cell.text); setEditing(true); });
  };

  const finishEdit = (save: boolean, dr = 0, dc = 0) => {
    if (!sel) return;
    if (save) {
      const ok = commit(sel, draft);
      if (!ok) return; // keep editing so the person can fix it
    }
    setEditing(false);
    setSel(move(sel, dr, dc));
    focusWrap();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (editing || !sel) return;
    const cell = cellAt(sel);
    const mod = e.ctrlKey || e.metaKey;
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); setSel(move(sel, 1, 0)); return;
      case 'ArrowUp': e.preventDefault(); setSel(move(sel, -1, 0)); return;
      case 'ArrowLeft': e.preventDefault(); setSel(move(sel, 0, -1)); return;
      case 'ArrowRight': e.preventDefault(); setSel(move(sel, 0, 1)); return;
      case 'Tab': e.preventDefault(); setSel(move(sel, 0, e.shiftKey ? -1 : 1)); return;
      case 'Enter': case 'F2':
        e.preventDefault();
        if (cell?.type === 'tick' && cell.editable) commit(sel, 'toggle');
        else startEdit(sel);
        return;
      case ' ':
        if (cell?.type === 'tick' && cell.editable) { e.preventDefault(); commit(sel, 'toggle'); }
        return;
      case 'Delete': case 'Backspace':
        if (cell?.editable && cell.type !== 'tick' && cell.type !== 'select') { e.preventDefault(); commit(sel, ''); }
        return;
      case 'c': case 'C':
        if (mod && cell) { void navigator.clipboard?.writeText(cell.edit ?? cell.text); }
        return;
      default:
        if (!mod && e.key.length === 1 && cell?.editable && cell.type !== 'tick' && cell.type !== 'select') {
          e.preventDefault();
          startEdit(sel, e.key);
        }
    }
  };

  const onPaste = (e: React.ClipboardEvent) => {
    if (editing || !sel) return;
    const txt = e.clipboardData.getData('text/plain');
    if (!txt) return;
    e.preventDefault();
    const matrix = txt.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t'));
    let ok = 0; let bad = 0;
    const apply = () => {
      // Walk data rows downward from the selection, skipping section headers.
      let r = sel.r;
      for (const line of matrix) {
        while (r < rows.length && !isData(r)) r++;
        if (r >= rows.length) break;
        line.forEach((t, j) => {
          const c = sel.c + j;
          const cell = rows[r].cells[c];
          if (!cell?.editable || cell.type === 'tick') return;
          const err = onCommit?.(rows[r].id, c, t.trim());
          if (err) bad++; else ok++;
        });
        r++;
      }
    };
    if (onBulk) onBulk(apply); else apply();
    onToast?.(bad ? `Pasted ${ok} cell(s); ${bad} rejected (not valid numbers).` : `Pasted ${ok} cell(s).`, bad ? 'warn' : 'ok');
  };

  return (
    <div ref={wrapRef} className={'gridwrap' + (fill ? ' fill' : '')} tabIndex={0} onKeyDown={onKeyDown} onPaste={onPaste} style={{ outline: 'none' }}>
      <table className="sheet">
        <thead>
          <tr>
            <th className="lbl" style={{ minWidth: labelWidth }}>{labelHeader}</th>
            {cols.map((c, i) => (
              <th key={i} style={c.width ? { minWidth: c.width } : undefined}>
                {c.header}
                {c.sub && <span className="sub">{c.sub}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => {
            if (row.kind === 'section') {
              return <tr key={row.id} className="section"><td colSpan={cols.length + 1}><span style={{ position: 'sticky', left: 12 }}>{row.label}</span></td></tr>;
            }
            return (
              <tr key={row.id} className={row.kind === 'total' ? 'total' : row.kind === 'sub' ? 'sub' : ''}>
                <td className="lbl" style={labelWidth ? { minWidth: labelWidth } : undefined}>
                  {row.label}
                  {row.unit && <span className="unit">{row.unit}</span>}
                  {row.help && <span className="hlp" title={row.help}>?</span>}
                </td>
                {row.cells.map((cell, c) => {
                  const isSel = sel?.r === r && sel?.c === c;
                  const isEdit = isSel && editing;
                  const cls = ['cell', cell.type === 'text' || cell.type === 'select' ? 'left' : 'num'];
                  if (cell.editable) cls.push('input');
                  if (cell.key) cls.push('key');
                  if (cell.tone) cls.push(cell.tone === 'warn' ? 'warnc' : cell.tone);
                  if (isSel && !isEdit) cls.push('sel');
                  if (errCell === `${r}-${c}`) cls.push('err');
                  return (
                    <td key={c} data-rc={`${r}-${c}`}>
                      {isEdit ? (
                        <input
                          className={'edit' + (cell.type === 'text' ? ' left' : '')}
                          autoFocus
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          onFocus={(e) => { if (draft.length <= 1 && draft !== (cell.edit ?? cell.text)) e.currentTarget.setSelectionRange(draft.length, draft.length); else e.currentTarget.select(); }}
                          onBlur={() => { if (editing) finishEdit(true); }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') { e.preventDefault(); finishEdit(true, e.shiftKey ? -1 : 1, 0); }
                            else if (e.key === 'Tab') { e.preventDefault(); finishEdit(true, 0, e.shiftKey ? -1 : 1); }
                            else if (e.key === 'Escape') { e.preventDefault(); setEditing(false); focusWrap(); }
                            else if (e.key === 'ArrowDown') { e.preventDefault(); finishEdit(true, 1, 0); }
                            else if (e.key === 'ArrowUp') { e.preventDefault(); finishEdit(true, -1, 0); }
                          }}
                        />
                      ) : cell.type === 'tick' ? (
                        <div
                          className={'tick' + (cell.text === '1' ? ' on' : '') + (isSel ? ' sel' : '')}
                          title={cell.title}
                          onClick={() => { setSel({ r, c }); if (cell.editable) commit({ r, c }, 'toggle'); focusWrap(); }}
                        ><span>{cell.text === '1' ? '✓' : ''}</span></div>
                      ) : cell.type === 'select' && cell.editable ? (
                        <select
                          className="cellsel"
                          value={cell.text}
                          onFocus={() => setSel({ r, c })}
                          onChange={(e) => { commit({ r, c }, e.target.value); focusWrap(); }}
                        >
                          {cell.options?.map((o) => <option key={o} value={o}>{o || '—'}</option>)}
                        </select>
                      ) : (
                        <div
                          className={cls.join(' ')}
                          title={cell.title}
                          onClick={() => { setSel({ r, c }); focusWrap(); }}
                          onDoubleClick={() => startEdit({ r, c })}
                        >{cell.text}</div>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
