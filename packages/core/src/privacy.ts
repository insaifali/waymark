const day = 86400000;
export const deletionDate = (requested: Date) => new Date(requested.getTime() + 7 * day);
export const retentionCutoff = (now: Date, days: number | null) =>
  days === 90 || days === 365 ? new Date(now.getTime() - days * day) : null;
