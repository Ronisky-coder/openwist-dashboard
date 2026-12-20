import { parseNumber } from '../engine/actuals';
import { fmtInt, fmtM, fmtPct } from '../engine/format';
import type { GridCell, GridRow } from './components/Grid';

export type Path = (string | number)[];

export interface InputSpec {
  id: string;
  label: string;
  unit?: string;
  help?: string;
  path: Path; // path to the array; the column index is appended
  values: number[];
  area: string;
  fmt?: (v: number) => string;
  pct?: boolean; // stored as a fraction, typed as percentage points
  key?: boolean;
  min?: number; // in typed units (percentage points when pct)
  max?: number;
  integer?: boolean;
}

export const F = {
  m1: (v: number) => fmtM(v, 1),
  m2: (v: number) => fmtM(v, 2),
  int: (v: number) => fmtInt(v),
  pct: (v: number) => fmtPct(v, 1),
  kes: (v: number) => fmtInt(v),
  x: (v: number) => v.toFixed(2) + '×',
};

const rawText = (v: number, pct?: boolean) => (pct ? String(Number((v * 100).toPrecision(10))) : String(Number(v.toPrecision(12))));

export function inputRow(s: InputSpec): GridRow {
  const f = s.fmt ?? F.m2;
  return {
    id: s.id, label: s.label, unit: s.unit, help: s.help,
    cells: s.values.map<GridCell>((v) => ({ text: f(v), edit: rawText(v, s.pct), editable: true, type: 'number', key: s.key })),
  };
}

export function calcRow(id: string, label: string, values: number[], fmt: (v: number) => string, opts: { kind?: GridRow['kind']; unit?: string; help?: string; tone?: (v: number) => GridCell['tone'] | undefined } = {}): GridRow {
  return {
    id, label, kind: opts.kind ?? 'data', unit: opts.unit, help: opts.help,
    cells: values.map<GridCell>((v) => ({ text: fmt(v), type: 'number', tone: opts.tone?.(v) ?? (v < -1e-9 ? 'neg' : undefined) })),
  };
}
export const section = (id: string, label: string): GridRow => ({ id, label, kind: 'section', cells: [] });

/** Validate a typed input and return the stored value, or an error string. */
export function parseInput(s: InputSpec, text: string): { value: number } | { error: string } {
  const n = parseNumber(text);
  if (n === undefined) return { error: `"${text}" is not a valid number.` };
  const typed = n ?? 0;
  if (s.integer && !Number.isInteger(typed)) return { error: `${s.label} must be a whole number.` };
  if (s.min != null && typed < s.min) return { error: `${s.label} cannot be below ${s.min}${s.pct ? '%' : ''}.` };
  if (s.max != null && typed > s.max) return { error: `${s.label} cannot be above ${s.max}${s.pct ? '%' : ''}.` };
  return { value: s.pct ? typed / 100 : typed };
}
