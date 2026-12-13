import { createTransport } from 'nodemailer';
import { decryptSecret, parseKey, type EncryptedSecret } from '../../api/src/lib/crypto';

export function platformMailer(env: NodeJS.ProcessEnv) {
  const production = env.NODE_ENV === 'production';
  const key = parseKey(env.MAIL_ENCRYPTION_KEY ?? '');
  const origin = new URL(env.WEB_ORIGIN ?? 'http://localhost:5173');
  const from = env.PLATFORM_MAIL_FROM;
  if (!['http:', 'https:'].includes(origin.protocol)) throw new Error('Invalid web origin');
  if (!from || /[\r\n]/.test(from)) throw new Error('Configure PLATFORM_MAIL_FROM');
  if (
    production &&
    (!env.PLATFORM_SMTP_HOST || !env.PLATFORM_SMTP_PORT || origin.protocol !== 'https:')
  )
    throw new Error('Configure platform mail');
  const transport = createTransport(
    production
      ? {
          host: env.PLATFORM_SMTP_HOST,
          port: Number(env.PLATFORM_SMTP_PORT),
          secure: env.PLATFORM_SMTP_SECURE === 'true',
          requireTLS: true,
          auth: env.PLATFORM_SMTP_USER
            ? { user: env.PLATFORM_SMTP_USER, pass: env.PLATFORM_SMTP_PASS }
            : undefined,
          tls: { minVersion: 'TLSv1.2' },
        }
      : { host: '127.0.0.1', port: 1025, secure: false, ignoreTLS: true },
  );
  return async (payload: EncryptedSecret) => {
    try {
      const { kind, email, token } = JSON.parse(decryptSecret(payload, key));
      if (
        !['verify-email', 'reset-password'].includes(kind) ||
        typeof email !== 'string' ||
        /[\r\n,;]/.test(email) ||
        typeof token !== 'string'
      )
        throw new Error();
      const link = new URL('/' + kind, origin);
      link.hash = new URLSearchParams({ token }).toString();
      const subject =
        kind === 'verify-email' ? 'Verify your Waymark email' : 'Reset your Waymark password';
      const footer =
        'This link expires in one hour. If you did not request this, ignore this email.';
      // URLSearchParams encodes the token. Neither the recipient nor any user content appears in HTML.
      const href = link.href
        .replaceAll('&', '&amp;')
        .replaceAll('"', '&quot;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;');
      await transport.sendMail({
        from,
        to: email,
        subject,
        text: [subject, link.href, footer].join('\n\n'),
        html:
          '<h1>Waymark</h1><p><a href="' + href + '">' + subject + '</a></p><p>' + footer + '</p>',
      });
    } catch {
      throw new Error('Account email could not be delivered.');
    }
  };
}
