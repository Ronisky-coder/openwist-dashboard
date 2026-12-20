import { Fragment, type ReactNode } from 'react';

/** Small, safe Markdown renderer (no HTML injection): paragraphs, headings, lists, tables, bold, code. */
function inline(text: string, key: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean).map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={`${key}${i}`}>{p.slice(2, -2)}</strong>;
    if (p.startsWith('`') && p.endsWith('`') && p.length > 2) return <code key={`${key}${i}`} className="k">{p.slice(1, -1)}</code>;
    return <Fragment key={`${key}${i}`}>{p}</Fragment>;
  });
}
const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const isSep = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const isNum = (s: string) => /^[(\-−]?[\d.,]+%?\)?$/.test(s.replace(/\s/g, ''));

export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r/g, '').split('\n');
  const out: ReactNode[] = [];
  let i = 0; let k = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.includes('|') && i + 1 < lines.length && isSep(lines[i + 1])) {
      const head = cells(line); const rows: string[][] = []; i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) { rows.push(cells(lines[i])); i++; }
      out.push(
        <div className="mdtable" key={k++}><table><thead><tr>{head.map((h, j) => <th key={j} className={j ? 'r' : ''}>{inline(h, `h${j}`)}</th>)}</tr></thead>
          <tbody>{rows.map((r, a) => <tr key={a}>{head.map((_, j) => <td key={j} className={j && isNum(r[j] ?? '') ? 'r' : j ? 'r' : ''}>{inline(r[j] ?? '', `c${a}${j}`)}</td>)}</tr>)}</tbody></table></div>,
      );
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) { out.push(<div className="mdh" key={k++}>{inline(h[2], 'h')}</div>); i++; continue; }
    if (/^\s*([-*•])\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*•])\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*([-*•])\s+/, '')); i++; }
      out.push(<ul key={k++}>{items.map((t, j) => <li key={j}>{inline(t, `u${j}`)}</li>)}</ul>); continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*\d+[.)]\s+/, '')); i++; }
      out.push(<ol key={k++}>{items.map((t, j) => <li key={j}>{inline(t, `o${j}`)}</li>)}</ol>); continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*([-*•]|\d+[.)])\s+)/.test(lines[i]) && !(lines[i].includes('|') && i + 1 < lines.length && isSep(lines[i + 1]))) { para.push(lines[i]); i++; }
    out.push(<p key={k++}>{inline(para.join(' '), 'p')}</p>);
  }
  return <div className="md">{out}</div>;
}
