import { placement } from './planning';

// beforeId precedes the dropped card, afterId follows it in the target column.
export function boardPlacement(
  rows: { id: string; rank: string }[],
  beforeId: string | null,
  afterId: string | null,
) {
  const index = beforeId === null ? 0 : rows.findIndex((r) => r.id === beforeId) + 1;
  if ((beforeId !== null && index === 0) || (rows[index]?.id ?? null) !== afterId) return null;
  return placement(rows, afterId);
}
export function boardDrop<T extends { id: string; statusId: string }>(
  cards: T[],
  id: string,
  statusId: string,
  index: number,
) {
  const current = cards.find((c) => c.id === id);
  if (!current) return null;
  const rest = cards.filter((c) => c.id !== id);
  const column = rest.filter((c) => c.statusId === statusId);
  if (index < 0 || index > column.length) return null;
  if (
    current.statusId === statusId &&
    cards.filter((c) => c.statusId === statusId).indexOf(current) === index
  )
    return null;
  const before = column[index - 1],
    after = column[index];
  rest.splice(after ? rest.indexOf(after) : before ? rest.indexOf(before) + 1 : rest.length, 0, {
    ...current,
    statusId,
  });
  return { cards: rest, beforeId: before?.id ?? null, afterId: after?.id ?? null };
}
