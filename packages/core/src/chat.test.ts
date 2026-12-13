import { describe, expect, it } from 'vitest';
import {
  canDeleteForEveryone,
  canEditMessage,
  mentionedUserIds,
  normaliseChatBody,
  tickState,
  tokenizeChatBody,
} from './chat';

const members = [
  { userId: 'u-nimal', handle: 'nimal' },
  { userId: 'u-sara', handle: 'sara' },
];

describe('chat body', () => {
  it('trims and rejects empty or too-long messages', () => {
    expect(normaliseChatBody('  hi  ')).toEqual({ ok: true, body: 'hi' });
    expect(normaliseChatBody('   ').ok).toBe(false);
    expect(normaliseChatBody('x'.repeat(4001)).ok).toBe(false);
  });
  it('strips control characters but keeps newlines', () => {
    expect(normaliseChatBody('a\u0000b\nc')).toEqual({ ok: true, body: 'ab\nc' });
  });
});

describe('edit and delete windows', () => {
  const createdAt = new Date('2026-12-12T10:00:00Z');
  const msg = { senderId: 'u1', createdAt, deletedAt: null };
  it('worked example: edit allowed at 14 min, not at 16 min', () => {
    expect(canEditMessage(msg, 'u1', new Date('2026-12-12T10:14:00Z'))).toBe(true);
    expect(canEditMessage(msg, 'u1', new Date('2026-12-12T10:16:00Z'))).toBe(false);
  });
  it('delete for everyone within 1 hour, own messages only', () => {
    expect(canDeleteForEveryone(msg, 'u1', new Date('2026-12-12T10:59:00Z'))).toBe(true);
    expect(canDeleteForEveryone(msg, 'u1', new Date('2026-12-12T11:01:00Z'))).toBe(false);
    expect(canDeleteForEveryone(msg, 'u2', new Date('2026-12-12T10:01:00Z'))).toBe(false);
  });
});

describe('ticks', () => {
  it('worked example: 3 other members', () => {
    expect(tickState(3, 1, 0)).toBe('sent');
    expect(tickState(3, 3, 1)).toBe('delivered');
    expect(tickState(3, 3, 3)).toBe('read');
    expect(tickState(0, 0, 0)).toBe('sent');
  });
});

describe('tokenizeChatBody', () => {
  it('worked example: mention, issue key and link', () => {
    const t = tokenizeChatBody('@nimal can you check ALI-42? see https://example.com/x', members);
    expect(t).toEqual([
      { type: 'mention', value: '@nimal', userId: 'u-nimal' },
      { type: 'text', value: ' can you check ' },
      { type: 'issue', value: 'ALI-42' },
      { type: 'text', value: '? see ' },
      { type: 'link', value: 'https://example.com/x' },
    ]);
    expect(mentionedUserIds(t)).toEqual(['u-nimal']);
  });
  it('unknown handles stay plain text', () => {
    expect(tokenizeChatBody('hi @stranger', members)).toEqual([
      { type: 'text', value: 'hi ' },
      { type: 'text', value: '@stranger' },
    ]);
  });
  it('script tags are just text (the UI renders text nodes, never HTML)', () => {
    const t = tokenizeChatBody('<script>alert(1)</script>', members);
    expect(t).toEqual([{ type: 'text', value: '<script>alert(1)</script>' }]);
  });
  it('javascript: links are not links', () => {
    expect(tokenizeChatBody('javascript:alert(1)', members).every((x) => x.type === 'text')).toBe(
      true,
    );
  });
});
