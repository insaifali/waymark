import { randomBytes } from 'node:crypto';
import { it, expect, vi } from 'vitest';
import { encryptSecret } from '../../api/src/lib/crypto';
import { platformMailer } from './platform';

const { transport, send } = vi.hoisted(() => ({ transport: vi.fn(), send: vi.fn() }));
vi.mock('nodemailer', () => ({ createTransport: transport }));
it('forces development mail to Mailpit and sends encoded account links only', async () => {
  const key = randomBytes(32);
  transport.mockReturnValue({ sendMail: send });
  const mailer = platformMailer({
    NODE_ENV: 'development',
    PLATFORM_SMTP_HOST: 'smtp.example.test',
    PLATFORM_MAIL_FROM: 'account@example.test',
    MAIL_ENCRYPTION_KEY: key.toString('base64'),
  });
  expect(transport).toHaveBeenCalledWith({
    host: '127.0.0.1',
    port: 1025,
    secure: false,
    ignoreTLS: true,
  });
  const payload = (kind: string) =>
    encryptSecret(JSON.stringify({ email: 'user@example.test', kind, token: 'a"&<b>' }), key, 1);
  for (const kind of ['verify-email', 'reset-password']) {
    await mailer(payload(kind));
    const link = 'http://localhost:5173/' + kind + '#token=a%22%26%3Cb%3E';
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({
        text: expect.stringContaining(link),
        html: expect.stringContaining(link),
      }),
    );
  }
  await expect(mailer(payload('invite'))).rejects.toThrow('could not be delivered');
  expect(send).toHaveBeenCalledTimes(2);
});
