import { it, expect } from 'vitest';
import { suggestCompanySlug } from './company';
it('suggests a compact slug without trailing separators', () => {
  expect(suggestCompanySlug('  Lanka Trails & Co. ')).toBe('lanka-trails-co');
  expect(suggestCompanySlug('a'.repeat(62) + ' b')).toBe('a'.repeat(62));
});
