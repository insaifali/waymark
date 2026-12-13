import { rankBetween } from './rank';

export function canStartSprint(state: string, hasActive: boolean) {
  return state === 'planned' && !hasActive;
}
export function carryOver<T extends { category: string }>(
  state: string,
  target: string | null,
  issues: T[],
) {
  if (state !== 'active' || (target !== null && target !== 'planned')) return null;
  return issues.filter((i) => i.category !== 'done');
}

// A null id represents the incoming issue. Different board columns can share a rank.
export function placement(rows: { id: string; rank: string }[], beforeId: string | null) {
  const index = beforeId === null ? rows.length : rows.findIndex((r) => r.id === beforeId);
  if (index < 0) return null;
  const left = rows[index - 1]?.rank ?? null;
  let end = index;
  while (end < rows.length && rows[end]!.rank === left) end++;
  const right = rows[end]?.rank ?? null;
  let rank = rankBetween(left, right);
  const changes: { id: string | null; rank: string }[] = [{ id: null, rank }];
  for (const row of rows.slice(index, end)) {
    rank = rankBetween(rank, right);
    changes.push({ id: row.id, rank });
  }
  return changes;
}
