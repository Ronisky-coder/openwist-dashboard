/**
 * Cap table: shareholders, funding rounds, price per share, dilution and ownership.
 * Amounts: round investments in KES millions; shares are whole numbers; price per share in KES.
 */
export type HolderType = 'Founder' | 'Investor' | 'ESOP' | 'Other';
export type RoundKind = 'founding' | 'priced' | 'esop';
export type RoundStatus = 'Planned' | 'Term sheet' | 'Signed' | 'Received';
export const ROUND_STATUSES: RoundStatus[] = ['Planned', 'Term sheet', 'Signed', 'Received'];

export interface Holder { id: string; name: string; type: HolderType }
/** For 'priced' rounds `amount` is KES millions invested; for 'founding' and 'esop' it is a number of shares. */
export interface Allocation { holderId: string; amount: number }
export interface Round {
  id: string; name: string; date: string; kind: RoundKind; status: RoundStatus;
  preMoney: number; // KES millions (priced rounds)
  allocations: Allocation[];
}
export interface CapTable { holders: Holder[]; rounds: Round[]; shareNamesWithExa: boolean }

export const emptyCapTable = (): CapTable => ({ holders: [], rounds: [], shareNamesWithExa: false });

export interface RoundResult {
  id: string; name: string; date: string; kind: RoundKind; status: RoundStatus;
  preShares: number; price: number | null; newShares: number; postShares: number;
  preMoney: number; investment: number; postMoney: number; dilution: number;
  issued: Record<string, number>; held: Record<string, number>;
  error?: string;
}
export interface HolderStake { holder: Holder; shares: number; pct: number }
export interface CapResult { rounds: RoundResult[]; stakes: HolderStake[]; totalShares: number; errors: string[] }

/** Which statuses count as "happened". */
export const STATUS_SETS = {
  received: ['Received'] as RoundStatus[],
  committed: ['Signed', 'Received'] as RoundStatus[],
  all: ['Planned', 'Term sheet', 'Signed', 'Received'] as RoundStatus[],
};

export function computeCapTable(ct: CapTable, include: RoundStatus[] = STATUS_SETS.all): CapResult {
  const ordered = ct.rounds.map((r, i) => ({ r, i })).sort((a, b) => (a.r.date === b.r.date ? a.i - b.i : a.r.date < b.r.date ? -1 : 1)).map((x) => x.r);
  const held: Record<string, number> = {};
  const holderIds = new Set(ct.holders.map((h) => h.id));
  const rounds: RoundResult[] = [];
  const errors: string[] = [];
  let total = 0;
  for (const r of ordered) {
    if (!include.includes(r.status)) continue;
    const issued: Record<string, number> = {};
    let price: number | null = null; let investment = 0; let error: string | undefined;
    const preShares = total;
    const unknown = r.allocations.find((a) => !holderIds.has(a.holderId));
    if (unknown) error = 'An allocation refers to a shareholder that no longer exists.';
    else if (r.kind === 'priced') {
      if (preShares <= 0) error = 'Add founding shares before pricing a round.';
      else if (!(r.preMoney > 0)) error = 'Enter a pre-money valuation above zero.';
      else {
        price = (r.preMoney * 1_000_000) / preShares;
        for (const a of r.allocations) {
          if (!(a.amount > 0)) continue;
          investment += a.amount;
          issued[a.holderId] = (issued[a.holderId] ?? 0) + Math.floor((a.amount * 1_000_000) / price);
        }
      }
    } else {
      for (const a of r.allocations) { if (a.amount > 0) issued[a.holderId] = (issued[a.holderId] ?? 0) + Math.floor(a.amount); }
    }
    if (error) { errors.push(`${r.name}: ${error}`); rounds.push({ id: r.id, name: r.name, date: r.date, kind: r.kind, status: r.status, preShares, price: null, newShares: 0, postShares: total, preMoney: r.preMoney, investment: 0, postMoney: 0, dilution: 0, issued: {}, held: { ...held }, error }); continue; }
    let newShares = 0;
    for (const [id, n] of Object.entries(issued)) { held[id] = (held[id] ?? 0) + n; newShares += n; }
    total += newShares;
    rounds.push({
      id: r.id, name: r.name, date: r.date, kind: r.kind, status: r.status, preShares, price, newShares, postShares: total,
      preMoney: r.kind === 'priced' ? r.preMoney : 0, investment, postMoney: price != null ? (price * total) / 1_000_000 : 0,
      dilution: total > 0 ? newShares / total : 0, issued, held: { ...held },
    });
  }
  const stakes = ct.holders.map((h) => ({ holder: h, shares: held[h.id] ?? 0, pct: total > 0 ? (held[h.id] ?? 0) / total : 0 })).filter((s) => s.shares > 0).sort((a, b) => b.shares - a.shares);
  return { rounds, stakes, totalShares: total, errors };
}

/** Preview a new priced round on top of the current cap table (nothing is saved). */
export function modelRound(ct: CapTable, include: RoundStatus[], investment: number, preMoney: number, poolTopUpPct = 0) {
  const now = computeCapTable(ct, include);
  if (now.totalShares <= 0) return { error: 'Add founding shares first.' as const };
  if (!(preMoney > 0) || !(investment >= 0)) return { error: 'Enter a pre-money valuation and an investment amount.' as const };
  // Optional pool top-up, issued before the round so it dilutes existing holders (the market-standard "pre-money pool").
  const poolShares = poolTopUpPct > 0 ? Math.floor((now.totalShares * poolTopUpPct) / (1 - poolTopUpPct)) : 0;
  const preShares = now.totalShares + poolShares;
  const price = (preMoney * 1_000_000) / preShares;
  const newShares = Math.floor((investment * 1_000_000) / price);
  const post = preShares + newShares;
  const before = now.stakes.map((s) => ({ name: s.holder.name, type: s.holder.type, before: s.pct, after: s.shares / post }));
  return {
    price, newShares, poolShares, postShares: post, postMoney: (price * post) / 1_000_000, dilution: (newShares + poolShares) / post, newInvestorPct: newShares / post,
    holders: before,
  };
}

/** Investment (KES millions) recorded per calendar year for rounds with the given statuses. */
export function fundingByYear(ct: CapTable, include: RoundStatus[], startYear: number, years = 5): number[] {
  const out = new Array<number>(years).fill(0);
  for (const r of ct.rounds) {
    if (r.kind !== 'priced' || !include.includes(r.status)) continue;
    const y = Number(r.date.slice(0, 4)) - startYear;
    if (y >= 0 && y < years) out[y] += r.allocations.reduce((a, x) => a + (x.amount > 0 ? x.amount : 0), 0);
  }
  return out;
}

/** Label used where names must not be shared (Exa context by default). */
export function anonymize(ct: CapTable): Record<string, string> {
  const counts: Record<string, number> = {};
  const out: Record<string, string> = {};
  for (const h of ct.holders) { counts[h.type] = (counts[h.type] ?? 0) + 1; out[h.id] = h.type === 'ESOP' ? 'Option pool' : `${h.type} ${String.fromCharCode(64 + counts[h.type])}`; }
  return out;
}
