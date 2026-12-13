/** Project keys: 2–10 characters, A–Z and 0–9, starting with a letter. e.g. "ALI", "WEB2". */
export const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9]{1,9}$/;

export function isValidProjectKey(key: string): boolean {
  return PROJECT_KEY_PATTERN.test(key);
}

export function formatIssueKey(projectKey: string, number: number): string {
  if (!isValidProjectKey(projectKey)) throw new Error(`Invalid project key "${projectKey}"`);
  if (!Number.isInteger(number) || number < 1) throw new Error(`Invalid issue number ${number}`);
  return `${projectKey}-${number}`;
}

export function parseIssueKey(text: string): { projectKey: string; number: number } | null {
  const m = /^([A-Z][A-Z0-9]{1,9})-([1-9][0-9]{0,8})$/.exec(text.trim());
  if (!m) return null;
  return { projectKey: m[1]!, number: Number(m[2]) };
}

/** Suggests a key from a project name: "Ali Tours Website" → "ATW", "Marketing" → "MAR". */
export function suggestProjectKey(name: string, taken: string[] = []): string {
  const words = name
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  let base =
    words.length >= 2
      ? words
          .map((w) => w[0])
          .join('')
          .slice(0, 4)
      : (words[0] ?? 'PRJ').slice(0, 3);
  base = base.toUpperCase();
  if (!/^[A-Z]/.test(base)) base = `P${base}`;
  if (base.length < 2) base = `${base}X`;
  let key = base;
  let n = 2;
  while (taken.includes(key)) key = `${base}${n++}`;
  return key;
}
