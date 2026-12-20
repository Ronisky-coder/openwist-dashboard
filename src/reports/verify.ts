/**
 * Figure verification. Exa writes the narrative; the app owns the numbers.
 * Every figure in a narrative must appear in the DATA block or the report's tables (at the precision it is quoted).
 * Anything else is flagged "not found in the data" (it may be a legitimate calculation, but it needs a human look).
 */
const NUM = /(?<![\w.])\(?[-−]?\d[\d,]*(?:\.\d+)?\)?%?/g;

function parse(tok: string): { v: number; dec: number; pct: boolean; plain: boolean } | null {
  const pct = tok.endsWith('%');
  const core = tok.replace(/[%()−]/g, (c) => (c === '−' ? '-' : '')).replace(/,/g, '');
  const m = core.match(/^-?\d+(?:\.(\d+))?$/);
  if (!m) return null;
  const v = Math.abs(Number(core));
  if (!Number.isFinite(v)) return null;
  return { v, dec: m[1] ? m[1].length : 0, pct, plain: !m[1] && !pct && !tok.includes(',') };
}
const key = (v: number, d: number) => v.toFixed(d);

/** Build the set of acceptable figures from the source text. */
export function knownFigures(...sources: string[]): Set<string> {
  const known = new Set<string>();
  for (const src of sources) {
    for (const tok of src.match(NUM) ?? []) {
      const p = parse(tok);
      if (!p) continue;
      for (let d = 0; d <= 3; d++) if (d <= p.dec || d === 0) known.add(key(p.v, d));
      known.add(key(p.v, p.dec));
      // a figure quoted in millions may be rounded from a finer source figure
      for (let d = 0; d < p.dec; d++) known.add(key(Number(p.v.toFixed(d)), d));
    }
  }
  return known;
}

/** Figures in `text` that are not in `known`. Years and small whole numbers (counts, list numbers) are ignored. */
export function findUnverified(text: string, known: Set<string>): string[] {
  const bad: string[] = [];
  for (const tok of text.match(NUM) ?? []) {
    const p = parse(tok);
    if (!p) continue;
    if (p.plain && p.v >= 1900 && p.v <= 2100) continue; // years
    if (p.plain && p.v <= 31) continue; // counts, months, list numbers
    if (known.has(key(p.v, p.dec))) continue;
    if (p.dec === 0 && known.has(key(p.v, 0))) continue;
    // allow a figure quoted at lower precision than the source (13.6 for 13.60 / 13.604)
    if (p.dec > 0 && known.has(key(p.v, p.dec))) continue;
    if (!bad.includes(tok)) bad.push(tok);
  }
  return bad;
}
