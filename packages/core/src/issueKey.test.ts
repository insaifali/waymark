import { describe, expect, it } from 'vitest';
import { formatIssueKey, isValidProjectKey, parseIssueKey, suggestProjectKey } from './issueKey';

describe('issue keys', () => {
  it('worked example: project ALI, issue 42 → ALI-42', () => {
    expect(formatIssueKey('ALI', 42)).toBe('ALI-42');
    expect(parseIssueKey('ALI-42')).toEqual({ projectKey: 'ALI', number: 42 });
  });
  it('rejects bad keys and numbers', () => {
    expect(isValidProjectKey('ali')).toBe(false);
    expect(isValidProjectKey('1AB')).toBe(false);
    expect(isValidProjectKey('A')).toBe(false);
    expect(() => formatIssueKey('ALI', 0)).toThrow();
    expect(parseIssueKey('ALI-0')).toBeNull();
    expect(parseIssueKey('ALI-42; DROP TABLE')).toBeNull();
  });
  it('suggests keys', () => {
    expect(suggestProjectKey('Ali Tours Website')).toBe('ATW');
    expect(suggestProjectKey('Marketing')).toBe('MAR');
    expect(suggestProjectKey('Marketing', ['MAR'])).toBe('MAR2');
    expect(isValidProjectKey(suggestProjectKey('2026 plan'))).toBe(true);
  });
});
