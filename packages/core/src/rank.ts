/**
 * Fractional ranking for backlog and board order.
 * A rank is a string; ordering is plain string order. Moving a card computes ONE new key
 * between its neighbours, so a move updates one row instead of renumbering the column.
 *
 * Alphabet is 0-9a-z (base 36): it sorts the same in JS and in any PostgreSQL collation.
 * Keys never end in "0" (that would leave no room below them).
 */
export const RANK_DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
const BASE = RANK_DIGITS.length;

function digit(ch: string | undefined): number {
  if (ch === undefined) return 0;
  const i = RANK_DIGITS.indexOf(ch);
  if (i < 0) throw new Error(`Invalid rank character "${ch}"`);
  return i;
}

export function isValidRank(rank: string): boolean {
  return rank.length > 0 && !rank.endsWith('0') && [...rank].every((c) => RANK_DIGITS.includes(c));
}

function midpoint(a: string, b: string | null): string {
  if (b !== null) {
    let n = 0;
    while ((a[n] ?? '0') === b[n]) n++;
    if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
  }
  const da = a ? digit(a[0]) : 0;
  const db = b !== null && b.length > 0 ? digit(b[0]) : BASE;
  if (db - da > 1) {
    return RANK_DIGITS[Math.round((da + db) / 2)]!;
  }
  if (b !== null && b.length > 1) return b.slice(0, 1);
  return RANK_DIGITS[da]! + midpoint(a.slice(1), null);
}

/**
 * Returns a rank strictly between `before` and `after`.
 * Pass null for "start of list" (before) or "end of list" (after).
 */
export function rankBetween(before: string | null, after: string | null): string {
  if (before !== null && !isValidRank(before)) throw new Error(`Invalid rank "${before}"`);
  if (after !== null && !isValidRank(after)) throw new Error(`Invalid rank "${after}"`);
  if (before !== null && after !== null && before >= after) {
    throw new Error(`rankBetween: "${before}" must sort before "${after}"`);
  }
  return midpoint(before ?? '', after);
}

/** Ranks for n items in order, evenly spread — used by seed data and nightly rebalancing. */
export function initialRanks(n: number): string[] {
  const ranks: string[] = [];
  let prev: string | null = null;
  for (let i = 0; i < n; i++) {
    prev = rankBetween(prev, null);
    ranks.push(prev);
  }
  return ranks;
}

/** Long keys mean many inserts in one spot; rebalance when any key grows past this. */
export const RANK_REBALANCE_LENGTH = 24;
