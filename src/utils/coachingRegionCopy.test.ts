import { describe, expect, it } from 'vitest';

import { resolveCoachingCopyInJapan } from '@/utils/coachingRegionCopy';

describe('resolveCoachingCopyInJapan', () => {
  it('prefers the profile country over geo and hostname', () => {
    expect(resolveCoachingCopyInJapan('JP', 'US', 'jazzify.com')).toBe(true);
    expect(resolveCoachingCopyInJapan('US', 'JP', 'jazzify.jp')).toBe(false);
  });

  it('falls back to geo country, then to the public hostname', () => {
    expect(resolveCoachingCopyInJapan(null, 'JP', 'jazzify.com')).toBe(true);
    expect(resolveCoachingCopyInJapan('', 'US', 'jazzify.jp')).toBe(false);
    expect(resolveCoachingCopyInJapan(null, null, 'jazzify.jp')).toBe(true);
    expect(resolveCoachingCopyInJapan(null, null, 'jazzify.com')).toBe(false);
  });
});
