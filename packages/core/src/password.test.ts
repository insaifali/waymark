import { expect, it } from 'vitest';
import { passwordChecks } from './password';

it('counts characters and recognises punctuation and mixed case without requiring digits', () => {
  expect(passwordChecks('Abcdefghijk!').every((c) => c.met)).toBe(true);
  expect(passwordChecks('Abcdefghij😀')[0]?.met).toBe(false);
  expect(passwordChecks('Éabcdefghij!').every((c) => c.met)).toBe(true);
});
