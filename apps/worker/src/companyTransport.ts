import { createTransport } from 'nodemailer';
import { checkTarget, parseMail } from '../../api/src/lib/companyMail';
import { exchange } from '../../api/src/lib/mailOAuth';
import type { Env } from '../../api/src/env';
export async function buildCompanyTransport(
  form: ReturnType<typeof parseMail>,
  secret: string | undefined,
  env: Env,
) {
  if (form.port !== 1025 && !secret) throw new Error('Missing credentials');
  const local = form.port === 1025;
  if (!local && env.NODE_ENV !== 'production') throw new Error();
  const host = await checkTarget(form, env);
  const auth = local
    ? undefined
    : form.provider === 'SMTP'
      ? { user: form.username, pass: secret }
      : {
          type: 'OAuth2' as const,
          user: form.username,
          accessToken: (
            await exchange(form.provider, env, {
              grant_type: 'refresh_token',
              refresh_token: secret!,
            })
          ).access_token,
        };
  const transport = createTransport({
    host,
    port: form.port,
    secure: form.secureMode === 'TLS',
    requireTLS: !local && form.secureMode === 'STARTTLS',
    ignoreTLS: local,
    tls: { servername: form.host, minVersion: 'TLSv1.2' },
    auth,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
    dnsTimeout: 10000,
  });
  return transport;
}
