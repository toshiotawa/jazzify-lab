import { describe, expect, it } from 'vitest';
import { resolveLandingAppPromoKind } from '@/utils/landingAppPromo';

describe('landing app promo device', () => {
  it('shows the iOS promo on iPhone and on iPad that reports itself as a Mac', () => {
    expect(resolveLandingAppPromoKind(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
      5,
    )).toBe('ios');
    expect(resolveLandingAppPromoKind(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      5,
    )).toBe('ios');
  });

  it('shows the Mac promo on a desktop Mac and hides it elsewhere', () => {
    expect(resolveLandingAppPromoKind(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      0,
    )).toBe('mac');
    expect(resolveLandingAppPromoKind(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      0,
    )).toBeNull();
  });
});
