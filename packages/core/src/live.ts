export function acceptVersion(last: number | undefined, incoming: number) {
  return last === undefined || incoming > last;
}
export function socketBudget(state: { start: number; count: number }, now: number) {
  if (now - state.start >= 10000) return { start: now, count: 1 };
  return state.count >= 30 ? null : { start: state.start, count: state.count + 1 };
}
