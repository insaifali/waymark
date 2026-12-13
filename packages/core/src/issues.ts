export function validParent(type: string, parent: string | undefined, hasChildren: boolean) {
  return type === 'subtask' ? !!parent && parent !== 'subtask' && !hasChildren : !parent;
}
type Member = { id: string; name: string };
export function mentionSuggestions(body: string, caret: number, people: Member[]) {
  const prefix = body.slice(0, caret);
  const start = prefix.lastIndexOf('@');
  if (start < 0 || (start > 0 && !/\s/u.test(prefix.charAt(start - 1)))) return null;
  const query = prefix.slice(start + 1).toLowerCase();
  if (/[\r\n]/.test(query)) return null;
  const matches = people.filter((p) => p.name.toLowerCase().includes(query));
  return matches.length ? { start, matches } : null;
}
export function mentions(body: string, people: Member[]) {
  return [...new Set(mentionRanges(body, people).map((m) => m.id))];
}
export function mentionRanges(body: string, people: Member[]) {
  const found: { id: string; start: number; end: number }[] = [];
  for (const match of body.matchAll(/(?<!\S)@/gu)) {
    const rest = body.slice(match.index + 1);
    const candidates = people
      .filter((p) => rest.startsWith(p.name) && !/[\p{L}\p{N}_]/u.test(rest[p.name.length] ?? ''))
      .sort((a, b) => b.name.length - a.name.length);
    const first = candidates[0];
    if (first && first.name !== candidates[1]?.name)
      found.push({ id: first.id, start: match.index, end: match.index + 1 + first.name.length });
  }
  return found;
}
export function attachmentType(name: string, header: number[]) {
  const starts = (...bytes: number[]) => bytes.every((b, i) => header[i] === b);
  if (/\.pdf$/i.test(name) && starts(37, 80, 68, 70, 45)) return 'application/pdf';
  if (/\.png$/i.test(name) && starts(137, 80, 78, 71, 13, 10, 26, 10)) return 'image/png';
  if (/\.jpe?g$/i.test(name) && starts(255, 216, 255)) return 'image/jpeg';
  return null;
}

export function canRemoveAttachment(editable: boolean, uploader: boolean, manager: boolean) {
  return editable && (uploader || manager);
}

export type IssueFilter = { status: 'all' | 'completed' | 'incomplete'; subtasks: boolean };
export function filterIssues(
  rows: { id: string; type: string; category: string }[],
  filter: IssueFilter,
) {
  const counts = { all: 0, incomplete: 0, completed: 0 };
  const visible = new Set<string>();
  for (const row of rows) {
    if (filter.subtasks && row.type !== 'subtask') continue;
    const status = row.category === 'done' ? 'completed' : 'incomplete';
    counts.all++;
    counts[status]++;
    if (filter.status === 'all' || filter.status === status) visible.add(row.id);
  }
  return { counts, visible };
}
