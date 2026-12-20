import { Fragment, type ReactNode } from 'react';

/** Safe Markdown renderer for Exa replies (no HTML injection). Headings, nested lists, quotes, code, tables, source pills. */
const SRC = /(\((?:Actuals?|Forecast|Checks?|Model checks|Stress tests?|Variance|Register|Scenarios?|Facts|Drivers?)[^()]*\))/g;

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  text.split(/(\*\*[^*]+\*\*|`[^`]+`|(?<![*\w])\*[^*\s][^*]*\*(?![*\w]))/g).filter(Boolean).forEach((p, i) => {
    const k = `${key}${i}`;
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) out.push(<strong key={k}>{inline(p.slice(2, -2), k + 's')}</strong>);
    else if (p.startsWith('`') && p.endsWith('`') && p.length > 2) out.push(<code key={k} className="k">{p.slice(1, -1)}</code>);
    else if (p.startsWith('*') && p.endsWith('*') && p.length > 2) out.push(<em key={k}>{p.slice(1, -1)}</em>);
    else p.split(SRC).filter(Boolean).forEach((q, j) => {
      if (SRC.test(q)) { SRC.lastIndex = 0; out.push(<span key={`${k}p${j}`} className="srcpill">{q.slice(1, -1)}</span>); }
      else out.push(<Fragment key={`${k}t${j}`}>{q}</Fragment>);
      SRC.lastIndex = 0;
    });
  });
  return out;
}
const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const isSep = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const isNumeric = (s: string) => /^[(\-−+]?\s*[\d.,]+\s*%?\)?$/.test(s.trim()) || /^[—–-]$/.test(s.trim());
const isNeg = (s: string) => /^\(\s*[\d.,]+\s*%?\s*\)$/.test(s.trim()) || /^[-−]\s*[\d.,]/.test(s.trim());
const BULLET = /^(\s*)([-*•])\s+(.*)$/;
const ORDERED = /^(\s*)(\d+)[.)]\s+(.*)$/;

interface Item { text: string; children: Item[]; ordered: boolean }

function parseList(lines: string[], start: number): { items: Item[]; next: number; ordered: boolean } {
  const first = lines[start].match(BULLET) || lines[start].match(ORDERED)!;
  const baseIndent = first[1].length;
  const ordered = !!lines[start].match(ORDERED) && !lines[start].match(BULLET);
  const items: Item[] = [];
  let i = start;
  while (i < lines.length) {
    const m = lines[i].match(BULLET) || lines[i].match(ORDERED);
    if (!m) break;
    const indent = m[1].length;
    if (indent < baseIndent) break;
    if (indent > baseIndent + 1) {
      const sub = parseList(lines, i);
      if (items.length) items[items.length - 1].children.push(...sub.items);
      i = sub.next; continue;
    }
    items.push({ text: m[3], children: [], ordered: !!lines[i].match(ORDERED) && !lines[i].match(BULLET) });
    i++;
  }
  return { items, next: i, ordered };
}
function List({ items, ordered, k }: { items: Item[]; ordered: boolean; k: string }) {
  const Tag = ordered ? 'ol' : 'ul';
  return (
    <Tag>{items.map((it, i) => (
      <li key={i}>{inline(it.text, `${k}${i}`)}{it.children.length > 0 && <List items={it.children} ordered={it.children[0].ordered} k={`${k}${i}c`} />}</li>
    ))}</Tag>
  );
}

export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r/g, '').split('\n');
  const out: ReactNode[] = [];
  let i = 0; let k = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (/^```/.test(line)) {
      const code: string[] = []; i++;
      while (i < lines.length && !/^```/.test(lines[i])) { code.push(lines[i]); i++; }
      i++; out.push(<pre className="mdcode" key={k++}><code>{code.join('\n')}</code></pre>); continue;
    }
    if (/^\s*([-*_])\s*(\1\s*){2,}$/.test(line)) { out.push(<hr key={k++} />); i++; continue; }
    if (line.includes('|') && i + 1 < lines.length && isSep(lines[i + 1])) {
      const head = cells(line); const rows: string[][] = []; i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) { rows.push(cells(lines[i])); i++; }
      const numCol = head.map((_, j) => j > 0 && rows.every((r) => !(r[j] ?? '').trim() || isNumeric(r[j] ?? '')));
      out.push(
        <div className="mdtable" key={k++}><table>
          <thead><tr>{head.map((h, j) => <th key={j} className={numCol[j] ? 'r' : ''}>{inline(h, `h${j}`)}</th>)}</tr></thead>
          <tbody>{rows.map((r, a) => <tr key={a}>{head.map((_, j) => {
            const v = r[j] ?? '';
            return <td key={j} className={(numCol[j] ? 'r ' : '') + (numCol[j] && isNeg(v) ? 'neg' : '')}>{inline(v, `c${a}${j}`)}</td>;
          })}</tr>)}</tbody>
        </table></div>,
      );
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) { out.push(<div className={`mdh mdh${Math.max(2, h[1].length)}`} key={k++}>{inline(h[2], 'h')}</div>); i++; continue; }
    if (/^\s*>\s?/.test(line)) {
      const q: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
      out.push(<blockquote key={k++}>{inline(q.join(' '), 'q')}</blockquote>); continue;
    }
    if (BULLET.test(line) || ORDERED.test(line)) {
      const { items, next, ordered } = parseList(lines, i);
      i = next; out.push(<List key={k++} items={items} ordered={ordered} k={`l${k}`} />); continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\s*>)/.test(lines[i]) && !BULLET.test(lines[i]) && !ORDERED.test(lines[i]) && !(lines[i].includes('|') && i + 1 < lines.length && isSep(lines[i + 1]))) { para.push(lines[i]); i++; }
    if (!para.length) { i++; continue; }
    out.push(<p key={k++}>{inline(para.join(' '), 'p')}</p>);
  }
  return <div className="md">{out}</div>;
}
