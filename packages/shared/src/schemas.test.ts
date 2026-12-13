import { describe, expect, it } from 'vitest';
import { chatSendSchema, mailConfigInputSchema, moveIssueSchema } from './schemas';

const goodMail = {
  provider: 'SMTP',
  host: 'smtp.lankatrails.lk',
  port: 587,
  secureMode: 'STARTTLS',
  username: 'projects@lankatrails.lk',
  fromName: 'Lanka Trails Projects',
  fromAddress: 'projects@lankatrails.lk',
};

describe('mailConfigInputSchema', () => {
  it('accepts a normal SMTP config', () => {
    expect(mailConfigInputSchema.safeParse(goodMail).success).toBe(true);
  });
  it('rejects odd ports and port 465 without TLS', () => {
    expect(mailConfigInputSchema.safeParse({ ...goodMail, port: 22 }).success).toBe(false);
    expect(mailConfigInputSchema.safeParse({ ...goodMail, port: 465 }).success).toBe(false);
    expect(
      mailConfigInputSchema.safeParse({ ...goodMail, port: 465, secureMode: 'TLS' }).success,
    ).toBe(true);
  });
  it('blocks header injection in from name', () => {
    expect(
      mailConfigInputSchema.safeParse({ ...goodMail, fromName: 'X\r\nBcc: a@b.c' }).success,
    ).toBe(false);
  });
  it('rejects URLs and odd characters as host', () => {
    expect(mailConfigInputSchema.safeParse({ ...goodMail, host: 'http://10.0.0.1' }).success).toBe(
      false,
    );
  });
});

describe('moveIssueSchema', () => {
  it('has no rank field — the server computes it', () => {
    const parsed = moveIssueSchema.parse({
      toStatusId: 's1',
      beforeId: null,
      afterId: 'i2',
      version: 3,
      rank: 'zzz',
    });
    expect('rank' in parsed).toBe(false);
  });
});

describe('chatSendSchema', () => {
  it('needs a uuid clientMessageId and a body up to 4000 chars', () => {
    const ok = chatSendSchema.safeParse({
      channelId: 'c1',
      body: 'hi',
      clientMessageId: crypto.randomUUID(),
    });
    expect(ok.success).toBe(true);
    expect(
      chatSendSchema.safeParse({
        channelId: 'c1',
        body: 'x'.repeat(4001),
        clientMessageId: crypto.randomUUID(),
      }).success,
    ).toBe(false);
  });
});

it('accepts form port strings but rejects arrays and non-decimal values', () => {
  expect(mailConfigInputSchema.parse({ ...goodMail, port: '587', replyTo: '' })).toMatchObject({
    port: 587,
    replyTo: undefined,
  });
  for (const port of [[587], '0x24b', true])
    expect(mailConfigInputSchema.safeParse({ ...goodMail, port }).success).toBe(false);
});

it('restricts development port and binds OAuth to its provider', () => {
  const local = { ...goodMail, host: 'localhost', port: 1025, username: '' };
  expect(mailConfigInputSchema.safeParse(local).success).toBe(true);
  expect(mailConfigInputSchema.safeParse({ ...local, host: 'smtp.example.test' }).success).toBe(
    false,
  );
  expect(mailConfigInputSchema.safeParse({ ...goodMail, provider: 'GOOGLE_OAUTH2' }).success).toBe(
    false,
  );
  expect(
    mailConfigInputSchema.safeParse({
      ...goodMail,
      provider: 'GOOGLE_OAUTH2',
      host: 'smtp.gmail.com',
    }).success,
  ).toBe(true);
});
