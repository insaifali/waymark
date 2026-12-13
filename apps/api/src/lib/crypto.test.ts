import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, parseKey } from './crypto';

const key = randomBytes(32);

describe('mail secret encryption', () => {
  it('round-trips', () => {
    const enc = encryptSecret('my-smtp-password', key, 1);
    expect(enc.secretEncrypted).not.toContain('my-smtp-password');
    expect(decryptSecret(enc, key)).toBe('my-smtp-password');
  });
  it('uses a new IV every time', () => {
    expect(encryptSecret('same', key, 1).secretIv).not.toBe(encryptSecret('same', key, 1).secretIv);
  });
  it('fails with the wrong key', () => {
    const enc = encryptSecret('secret', key, 1);
    expect(() => decryptSecret(enc, randomBytes(32))).toThrow();
  });
  it('fails if the stored data was tampered with', () => {
    const enc = encryptSecret('secret', key, 1);
    const bad = Buffer.from(enc.secretEncrypted, 'base64');
    bad[0] = bad[0]! ^ 1;
    expect(() => decryptSecret({ ...enc, secretEncrypted: bad.toString('base64') }, key)).toThrow();
  });
  it('rejects keys that are not 32 bytes', () => {
    expect(() => parseKey('')).toThrow();
    expect(() => parseKey(Buffer.alloc(16).toString('base64'))).toThrow();
    expect(parseKey(key.toString('base64')).length).toBe(32);
  });
});
