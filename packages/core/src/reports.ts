export function csv(rows: (string | number | null)[][]) {
  return rows
    .map((row) =>
      row
        .map((value) => {
          const text = String(value ?? '');
          return (
            '"' + (/^[\s\p{Cc}]*[=+@-]/u.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"'
          );
        })
        .join(','),
    )
    .join('\r\n');
}

type Category = 'todo' | 'in_progress' | 'done';
export function flow(
  today: string,
  issues: { created: string; category: Category; changes: { day: string; from: Category }[] }[],
) {
  // Walk backwards from today's known state using newest changes first.
  const days = Array.from({ length: 14 }, (_, i) => ({
    date: new Date(Date.parse(today) - i * 86400000).toISOString().slice(0, 10),
    todo: 0,
    in_progress: 0,
    done: 0,
  }));
  for (const issue of issues) {
    let category = issue.category,
      index = 0;
    for (const day of days) {
      if (day.date < issue.created) break;
      while (index < issue.changes.length && issue.changes[index]!.day > day.date)
        category = issue.changes[index++]!.from;
      day[category]++;
    }
  }
  return days.reverse();
}

export function upNext<
  T extends { category: string; assigned: boolean; due: string | null; updated: string },
>(items: T[]) {
  return items
    .filter((i) => i.category !== 'done')
    .sort(
      (a, b) =>
        Number(b.assigned) - Number(a.assigned) ||
        Number(!a.due) - Number(!b.due) ||
        (a.due ?? '').localeCompare(b.due ?? '') ||
        b.updated.localeCompare(a.updated),
    )
    .slice(0, 2);
}
