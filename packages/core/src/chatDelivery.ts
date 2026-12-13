export function chatHandles(names: string[]) {
  const used = new Set<string>();
  return names.map((name, i) => {
    let base = name
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.|\.$/g, '')
      .slice(0, 24);
    if (base.length < 2) base = 'member' + (i + 1);
    let handle = base;
    for (let n = 2; used.has(handle); n++) handle = base + n;
    used.add(handle);
    return handle;
  });
}
export type ChatPoint = { id: string; createdAt: string };
export function atLeast(point: ChatPoint | null, message: ChatPoint) {
  return (
    !!point &&
    (point.createdAt > message.createdAt ||
      (point.createdAt === message.createdAt && point.id >= message.id))
  );
}
export function chatBudget(times: number[], now: number) {
  const recent = times.filter((t) => t > now - 10000);
  return recent.length >= 10 ? null : [...recent, now];
}
export function mergeQueue<T extends { clientMessageId: string }>(
  queue: T[],
  confirmed: { clientMessageId: string | null }[],
) {
  const ids = new Set(confirmed.map((m) => m.clientMessageId));
  return queue.filter((m) => !ids.has(m.clientMessageId));
}
