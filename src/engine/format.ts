/** Number formatting helpers. Accounting style: negatives in parentheses, zero shown as an em dash. */
export function fmtM(v: number | null | undefined, dp = 1): string {
  if (v == null || !Number.isFinite(v)) return '';
  if (Math.abs(v) < 0.5 * Math.pow(10, -dp)) return '—';
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  return v < 0 ? `(${s})` : s;
}
export function fmtPct(v: number | null | undefined, dp = 1): string {
  if (v == null || !Number.isFinite(v)) return '';
  const s = Math.abs(v * 100).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp }) + '%';
  return v < 0 ? `(${s})` : s;
}
export function fmtInt(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '';
  return Math.round(v).toLocaleString('en-US');
}
export function fmtKes(v: number): string {
  return `KES ${Math.round(v).toLocaleString('en-US')}`;
}
export function fmtX(v: number): string {
  return `${v.toFixed(2)}×`;
}
export function nowIso(): string {
  return new Date().toISOString();
}
export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/** Plain number with a leading minus, rounded exactly like fmtM (same locale rounding), so text and tables always agree. */
export function fmtPlain(v: number, dp = 2): string {
  if (!Number.isFinite(v)) return '';
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  return v < 0 && Number(s.replace(/,/g, '')) !== 0 ? `-${s}` : s;
}
