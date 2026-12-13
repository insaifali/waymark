/** Escape every user-supplied value before it goes into email HTML. */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Header values (subject, from name) must not contain line breaks. */
export function headerSafe(value: unknown, max = 200): string {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .slice(0, max);
}

/** Only http(s) links into our own app are allowed in templates. */
export function safeAppLink(url: string, appOrigin: string): string {
  const u = new URL(url, appOrigin);
  if (
    !['http:', 'https:'].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.origin !== new URL(appOrigin).origin
  )
    throw new Error('Email links must point to the app');
  return u.toString();
}
