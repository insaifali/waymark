import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * AES-256-GCM for company mail secrets (SMTP passwords, OAuth refresh tokens).
 * - key: 32 bytes from MAIL_ENCRYPTION_KEY (base64)
 * - a fresh 12-byte IV per encryption
 * - the auth tag is checked on decrypt, so tampered data throws
 * Never log the plaintext or return it to the browser.
 */
export interface EncryptedSecret {
  secretEncrypted: string;
  secretIv: string;
  secretTag: string;
  keyVersion: number;
}

export function parseKey(base64Key: string): Buffer {
  const key = Buffer.from(base64Key ?? '', 'base64');
  if (key.length !== 32) {
    throw new Error(
      'MAIL_ENCRYPTION_KEY must be 32 random bytes in base64 (see .env.local comments).',
    );
  }
  return key;
}

export function encryptSecret(plaintext: string, key: Buffer, keyVersion: number): EncryptedSecret {
  if (!plaintext) throw new Error('Nothing to encrypt');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    secretEncrypted: enc.toString('base64'),
    secretIv: iv.toString('base64'),
    secretTag: cipher.getAuthTag().toString('base64'),
    keyVersion,
  };
}

export function decryptSecret(data: Omit<EncryptedSecret, 'keyVersion'>, key: Buffer): string {
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(data.secretIv, 'base64'));
  decipher.setAuthTag(Buffer.from(data.secretTag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(data.secretEncrypted, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}
