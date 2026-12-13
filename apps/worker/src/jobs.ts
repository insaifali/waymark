/** Queue names. The API only ENQUEUES; this worker is the only thing that sends mail. */
export const JOBS = {
  testMail: 'mail.test',
  companyMail: 'mail.company',
  platformMail: 'mail.platform',
  dailyDigest: 'mail.daily-digest',
  chatRetention: 'chat.retention',
  rankRebalance: 'rank.rebalance',
} as const;

export interface CompanyMailJob {
  organizationId: string;
  template: string;
  recipientUserId: string;
  data: Record<string, string | number | null>;
  queuedAt: string;
}

export interface MailTestJob {
  organizationId: string;
  logId: string;
  draft: import('../../api/src/lib/crypto').EncryptedSecret;
}
