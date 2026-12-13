import { it, expect } from 'vitest';
import { suggestCompanySlug } from './company';
it('suggests a compact slug without trailing separators', () => {
  expect(suggestCompanySlug('  Lanka Trails & Co. ')).toBe('lanka-trails-co');
  expect(suggestCompanySlug('a'.repeat(62) + ' b')).toBe('a'.repeat(62));
});

import { invitationExpiry, inviteLimitReached } from './company';
it('allows 49 previous invitations and expires the next link after 48 hours', () => {
  expect(inviteLimitReached(49)).toBe(false);
  expect(inviteLimitReached(50)).toBe(true);
  expect(invitationExpiry(new Date(0)).getTime()).toBe(48 * 3600000);
});
