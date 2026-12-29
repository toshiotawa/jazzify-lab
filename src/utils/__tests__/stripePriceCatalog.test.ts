import { describe, expect, it } from 'vitest';
import {
  checkoutPriceIdForLookupKey,
  isCoachingPlanPriceId,
  stripePriceCatalogEntry,
} from '@/utils/stripePriceCatalog';

describe('stripePriceCatalog', () => {
  it('maps new monthly checkout Price IDs and keeps old monthly IDs recognized', () => {
    expect(checkoutPriceIdForLookupKey('jazzify_premium_monthly_jpy')).toBe(
      'price_1UrnlUA1EYnM1hyVXHdSZwpq',
    );
    expect(checkoutPriceIdForLookupKey('jazzify_coaching_plan_monthly_usd')).toBe(
      'price_1UrnlSA1EYnM1hyVnTRRPD6v',
    );
    expect(stripePriceCatalogEntry('price_1UrnlUA1EYnM1hyVXHdSZwpq')?.planCode).toBe(
      'core_monthly',
    );
    expect(stripePriceCatalogEntry('price_1UgLfeA1EYnM1hyVqKJPh1Qh')?.planCode).toBe(
      'core_monthly',
    );
    expect(isCoachingPlanPriceId('price_1UrnlQA1EYnM1hyVNpHifRwh')).toBe(true);
    expect(isCoachingPlanPriceId('price_1UovFqA1EYnM1hyVLkJwztq4')).toBe(true);
    expect(stripePriceCatalogEntry('price_1UgLffA1EYnM1hyVGaWN6I41')?.planCode).toBe(
      'core_yearly',
    );
  });
});
