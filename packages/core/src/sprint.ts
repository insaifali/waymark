/** Story points are whole numbers, so plain integers are exact here (no floats in totals). */

export interface SprintIssue {
  storyPoints: number | null;
  /** ISO date (YYYY-MM-DD, UTC) the issue reached a "done" status, or null. */
  doneOn: string | null;
}

export function sumPoints(issues: Array<{ storyPoints: number | null }>): number {
  return issues.reduce((t, i) => t + (i.storyPoints ?? 0), 0);
}

export function completedPoints(issues: SprintIssue[]): number {
  return sumPoints(issues.filter((i) => i.doneOn !== null));
}

/** Average completed points of the last `n` finished sprints, rounded to 1 decimal. */
export function velocity(completedPerSprint: number[], n = 3): number {
  const last = completedPerSprint.slice(-n);
  if (last.length === 0) return 0;
  const avg = last.reduce((a, b) => a + b, 0) / last.length;
  return Math.round(avg * 10) / 10;
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export interface BurndownPoint {
  date: string;
  ideal: number;
  /** null for days after `today` (not happened yet). */
  remaining: number | null;
}

/**
 * Burndown from start to end date (inclusive). `committed` = points at sprint start.
 * Remaining on a day = committed − points done on or before that day.
 */
export function burndown(
  startDate: string,
  endDate: string,
  committed: number,
  issues: SprintIssue[],
  today: string,
): BurndownPoint[] {
  const days = daysBetween(startDate, endDate);
  if (days < 0) throw new Error('Sprint ends before it starts');
  const out: BurndownPoint[] = [];
  for (let i = 0; i <= days; i++) {
    const date = addDays(startDate, i);
    const ideal = days === 0 ? 0 : Math.round(committed * (1 - i / days) * 10) / 10;
    const done = sumPoints(issues.filter((x) => x.doneOn !== null && x.doneOn <= date));
    out.push({ date, ideal, remaining: date <= today ? committed - done : null });
  }
  return out;
}

/** Days left in a sprint, counting today; 0 once the end date has passed. */
export function daysLeft(endDate: string, today: string): number {
  return Math.max(0, daysBetween(today, endDate) + 1);
}
