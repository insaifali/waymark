import { describe, expect, it } from 'vitest';
import { assertSafeSmtpTarget, isBlockedIp } from './smtpGuard';

const fakeLookup = (map: Record<string, string[]>) => async (host: string) => {
  const ips = map[host];
  if (!ips) throw new Error('ENOTFOUND');
  return ips.map((address) => ({ address }));
};

describe('isBlockedIp', () => {
  it.each([
    '127.0.0.1',
    '10.0.0.5',
    '172.16.3.4',
    '192.168.1.1',
    '169.254.169.254',
    '0.0.0.0',
    '::1',
    'fd00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
  ])('blocks %s', (ip) => expect(isBlockedIp(ip)).toBe(true));
  it.each(['142.250.4.108', '52.96.0.1', '2607:f8b0:4004::1'])('allows public %s', (ip) =>
    expect(isBlockedIp(ip)).toBe(false),
  );
});

describe('assertSafeSmtpTarget', () => {
  const lookup = fakeLookup({
    'smtp.gmail.com': ['142.250.4.108'],
    'evil.example.com': ['10.0.0.8'],
    'mixed.example.com': ['142.250.4.108', '127.0.0.1'],
  });

  it('allows a public mail server on 587', async () => {
    await expect(assertSafeSmtpTarget('smtp.gmail.com', 587, { lookup })).resolves.toEqual([
      '142.250.4.108',
    ]);
  });
  it('blocks hosts that resolve to private addresses (DNS rebinding style)', async () => {
    await expect(assertSafeSmtpTarget('evil.example.com', 587, { lookup })).rejects.toMatchObject({
      reason: 'private_address',
    });
    await expect(assertSafeSmtpTarget('mixed.example.com', 587, { lookup })).rejects.toMatchObject({
      reason: 'private_address',
    });
  });
  it('blocks raw private IPs, localhost and metadata', async () => {
    for (const h of ['127.0.0.1', '10.0.0.5', '169.254.169.254', 'localhost', 'db.internal']) {
      await expect(assertSafeSmtpTarget(h, 587, { lookup })).rejects.toBeTruthy();
    }
  });
  it('blocks non-mail ports', async () => {
    await expect(assertSafeSmtpTarget('smtp.gmail.com', 22, { lookup })).rejects.toMatchObject({
      reason: 'port',
    });
    await expect(assertSafeSmtpTarget('smtp.gmail.com', 5432, { lookup })).rejects.toMatchObject({
      reason: 'port',
    });
  });
  it('allows Mailpit on localhost only when allowLocal is on (development)', async () => {
    await expect(assertSafeSmtpTarget('localhost', 25, { allowLocal: true })).resolves.toEqual([
      'localhost',
    ]);
    await expect(assertSafeSmtpTarget('localhost', 25, { allowLocal: false })).rejects.toBeTruthy();
  });
  it('unknown hosts fail closed', async () => {
    await expect(assertSafeSmtpTarget('nope.example.com', 587, { lookup })).rejects.toMatchObject({
      reason: 'dns',
    });
  });
});

it('limits port 1025 to explicit development loopback', async () => {
  await expect(assertSafeSmtpTarget('localhost', 1025)).rejects.toBeTruthy();
  await expect(
    assertSafeSmtpTarget('smtp.example.test', 1025, { allowLocal: true }),
  ).rejects.toBeTruthy();
  await expect(assertSafeSmtpTarget('localhost', 1025, { allowLocal: true })).resolves.toEqual([
    '127.0.0.1',
  ]);
});
