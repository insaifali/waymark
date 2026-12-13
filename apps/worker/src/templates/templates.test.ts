import { describe, expect, it } from 'vitest';
import { escapeHtml, headerSafe, safeAppLink } from './escape';
import { inviteEmail, issueAssignedEmail } from './index';

describe('email templates', () => {
  it('escapes a malicious company name so it cannot inject a link', () => {
    const m = inviteEmail({
      companyName: '</a><a href="https://evil.example">Click',
      inviterName: 'Kamal',
      role: 'member',
      link: 'http://localhost:5173/invite/abc',
    });
    expect(m.html).not.toContain('<a href="https://evil.example">');
    expect(m.html).toContain('&lt;/a&gt;&lt;a href=&quot;https://evil.example&quot;&gt;Click');
  });
  it('strips line breaks from subjects (header injection)', () => {
    const m = issueAssignedEmail({
      companyName: 'X',
      actorName: 'A',
      issueKey: 'ALI-1',
      issueTitle: 'Hi\r\nBcc: victim@example.com',
      link: 'http://localhost:5173/i/1',
    });
    expect(m.subject).not.toMatch(/[\r\n]/);
  });
  it('invites have no unsubscribe link; notifications do', () => {
    const inv = inviteEmail({
      companyName: 'X',
      inviterName: 'K',
      role: 'member',
      link: 'l',
      preferencesLink: 'p',
    });
    expect(inv.html).not.toContain('unsubscribe');
    const asg = issueAssignedEmail({
      companyName: 'X',
      actorName: 'A',
      issueKey: 'ALI-1',
      issueTitle: 't',
      link: 'l',
      preferencesLink: 'p',
    });
    expect(asg.html).toContain('unsubscribe');
  });
  it('helpers', () => {
    expect(escapeHtml(`<'">&`)).toBe('&lt;&#39;&quot;&gt;&amp;');
    expect(headerSafe('a\nb')).toBe('a b');
    expect(safeAppLink('/issues/1', 'http://localhost:5173')).toBe(
      'http://localhost:5173/issues/1',
    );
    expect(() => safeAppLink('https://evil.example/x', 'http://localhost:5173')).toThrow();
  });
});
