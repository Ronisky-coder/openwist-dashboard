/** Markdown to safe HTML for reports (everything is escaped first). Unverified figures are wrapped in <mark>. */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const NUM = /(?<![\w.])\(?[-−]?\d[\d,]*(?:\.\d+)?\)?%?/g;

function plain(text: string, flagged: Set<string>): string {
  let out = ''; let last = 0;
  for (const m of text.matchAll(NUM)) {
    out += esc(text.slice(last, m.index));
    out += flagged.has(m[0]) ? `<mark class="unv" title="Not found in the data">${esc(m[0])}</mark>` : esc(m[0]);
    last = (m.index ?? 0) + m[0].length;
  }
  return out + esc(text.slice(last));
}
export function inlineHtml(text: string, flagged: Set<string>): string {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean).map((p) => {
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return `<strong>${plain(p.slice(2, -2), flagged)}</strong>`;
    if (p.startsWith('`') && p.endsWith('`') && p.length > 2) return `<code>${esc(p.slice(1, -1))}</code>`;
    return plain(p, flagged);
  }).join('');
}
const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const isSep = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const BUL = /^(\s*)[-*•]\s+(.*)$/; const ORD = /^(\s*)\d+[.)]\s+(.*)$/;

export function mdToHtml(md: string, flagged: Set<string> = new Set()): string {
  const lines = md.replace(/\r/g, '').split('\n');
  const out: string[] = []; let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.includes('|') && i + 1 < lines.length && isSep(lines[i + 1])) {
      const head = cells(line); const rows: string[][] = []; i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) { rows.push(cells(lines[i])); i++; }
      const isNum = (s: string) => /^[(\-−+]?\s*[\d.,]+\s*%?\)?$/.test(s.trim());
      const num = head.map((_, j) => j > 0 && rows.every((r) => !(r[j] ?? '') || isNum(r[j] ?? '')));
      out.push(`<table><thead><tr>${head.map((h, j) => `<th class="${num[j] ? 'r' : ''}">${inlineHtml(h, flagged)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${head.map((_, j) => `<td class="${num[j] ? 'r' : ''}">${inlineHtml(r[j] ?? '', flagged)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) { out.push(`<h4>${inlineHtml(h[2], flagged)}</h4>`); i++; continue; }
    if (/^\s*>\s?/.test(line)) {
      const q: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
      out.push(`<blockquote>${inlineHtml(q.join(' '), flagged)}</blockquote>`); continue;
    }
    if (BUL.test(line) || ORD.test(line)) {
      const ordered = ORD.test(line) && !BUL.test(line);
      const items: string[] = [];
      while (i < lines.length && (BUL.test(lines[i]) || ORD.test(lines[i]))) { const m = lines[i].match(BUL) || lines[i].match(ORD)!; items.push(m[2]); i++; }
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.map((t) => `<li>${inlineHtml(t, flagged)}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`); continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*>)/.test(lines[i]) && !BUL.test(lines[i]) && !ORD.test(lines[i]) && !(lines[i].includes('|') && i + 1 < lines.length && isSep(lines[i + 1]))) { para.push(lines[i]); i++; }
    if (!para.length) { i++; continue; }
    out.push(`<p>${inlineHtml(para.join(' '), flagged)}</p>`);
  }
  return out.join('\n');
}
export { esc };
