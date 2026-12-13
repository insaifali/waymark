export function suggestCompanySlug(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-/, '')
    .slice(0, 63)
    .replace(/-$/, '');
}

export const invitationSeconds = 48 * 3600;
export const invitationExpiry = (now: Date) => new Date(now.getTime() + invitationSeconds * 1000);
export const inviteLimitReached = (previousDayCount: number) => previousDayCount >= 50;
