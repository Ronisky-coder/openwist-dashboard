import JSZip from 'jszip';

/** Minimal, tolerant .xlsx reader (values and formulas). Tolerates quirks that stricter libraries reject,
 *  such as overlapping merged ranges, which the Openwist workbook contains. */
export interface RawCell {
  value: number | string | boolean | null;
  formula?: string;
}
export type SheetCells = Map<string, RawCell>;
export interface ReadWorkbook {
  sheets: Record<string, SheetCells>;
}

const unesc = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_m, d) => String.fromCharCode(Number(d))).replace(/&amp;/g, '&');

function textOf(xml: string): string {
  let out = '';
  for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) out += unesc(m[1]);
  return out;
}

export async function readWorkbookCells(data: ArrayBuffer | Uint8Array): Promise<ReadWorkbook> {
  const zip = await JSZip.loadAsync(data);
  const wbFile = zip.file('xl/workbook.xml');
  const relFile = zip.file('xl/_rels/workbook.xml.rels');
  if (!wbFile || !relFile) throw new Error('Not a valid .xlsx file.');
  const wbXml = await wbFile.async('string');
  const relXml = await relFile.async('string');

  const shared: string[] = [];
  const ssFile = zip.file('xl/sharedStrings.xml');
  if (ssFile) {
    const ss = await ssFile.async('string');
    for (const m of ss.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) shared.push(textOf(m[1]));
  }

  const rels: Record<string, string> = {};
  for (const m of relXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = m[0].match(/\bId="([^"]+)"/)?.[1];
    const target = m[0].match(/\bTarget="([^"]+)"/)?.[1];
    if (id && target) rels[id] = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
  }

  const sheets: Record<string, SheetCells> = {};
  for (const m of wbXml.matchAll(/<sheet\b[^>]*>/g)) {
    const name = unesc(m[0].match(/\bname="([^"]+)"/)?.[1] ?? '');
    const rid = m[0].match(/\br:id="([^"]+)"/)?.[1];
    const path = rid ? rels[rid] : undefined;
    const file = path ? zip.file(path) : null;
    if (!name || !file) continue;
    const xml = await file.async('string');
    const cells: SheetCells = new Map();
    for (const c of xml.matchAll(/<c r="([A-Z]+\d+)"((?:\s[^>]*?)?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = c[1];
      const attrs = c[2] ?? '';
      const inner = c[3];
      if (!inner) continue;
      const t = attrs.match(/\st="(\w+)"/)?.[1] ?? 'n';
      const fMatch = inner.match(/<f(?:\s[^>]*)?>([\s\S]*?)<\/f>/);
      const vMatch = inner.match(/<v>([\s\S]*?)<\/v>/);
      let value: RawCell['value'] = null;
      if (t === 'inlineStr') value = textOf(inner);
      else if (vMatch) {
        const v = vMatch[1];
        if (t === 's') value = shared[Number(v)] ?? '';
        else if (t === 'str' || t === 'e') value = unesc(v);
        else if (t === 'b') value = v === '1';
        else value = v.trim() === '' ? null : Number(v);
      }
      cells.set(ref, { value, formula: fMatch ? unesc(fMatch[1]) : undefined });
    }
    sheets[name] = cells;
  }
  return { sheets };
}

/** Excel serial date -> ISO yyyy-mm-dd. */
export function serialToIso(serial: number): string {
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  return new Date(ms).toISOString().slice(0, 10);
}
