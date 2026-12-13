import nodemailer from 'nodemailer';

export interface CompanyTransportConfig {
  provider: 'SMTP' | 'GOOGLE_OAUTH2' | 'MICROSOFT_OAUTH2';
  host: string;
  port: number;
  secureMode: 'TLS' | 'STARTTLS';
  username: string;
  /** Decrypted in memory just before sending. Never logged, never stored decrypted. */
  secret: string;
}

/**
 * Builds a Nodemailer transport for ONE company. Encryption is always required:
 * port 465 = TLS from the start; 587/25/2525 = STARTTLS required (no plain-text auth).
 * OAuth2 (Google / Microsoft 365) is completed in Phase 5.
 */
export function buildCompanyTransport(c: CompanyTransportConfig) {
  const common = {
    host: c.host,
    port: c.port,
    secure: c.secureMode === 'TLS',
    requireTLS: c.secureMode === 'STARTTLS',
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    tls: { minVersion: 'TLSv1.2' as const, rejectUnauthorized: true },
    logger: false,
    debug: false,
  };
  if (c.provider === 'SMTP') {
    return nodemailer.createTransport({ ...common, auth: { user: c.username, pass: c.secret } });
  }
  return nodemailer.createTransport({
    ...common,
    auth: { type: 'OAuth2', user: c.username, refreshToken: c.secret },
  });
}
