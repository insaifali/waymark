export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

/** fetch wrapper: sends the session cookie, never puts secrets in URLs. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    ...init,
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? 'Something went wrong.');
  return body;
}
