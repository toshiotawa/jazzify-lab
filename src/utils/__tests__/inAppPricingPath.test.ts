import {
  buildInAppPricingPath,
  parseInAppPricingPlan,
  parseInAppPricingReturnTo,
} from '@/utils/inAppPricingPath';

describe('inAppPricingPath', () => {
  it('builds pricing paths with plan, source, and safe return', () => {
    expect(buildInAppPricingPath()).toBe('/main/pricing');
    expect(
      buildInAppPricingPath({
        plan: 'bundle_monthly',
        source: 'account_modal',
        returnTo: '/main/account',
      }),
    ).toBe('/main/pricing?plan=bundle_monthly&source=account_modal&return=%2Fmain%2Faccount');
  });

  it('rejects unsafe return paths', () => {
    expect(
      buildInAppPricingPath({
        returnTo: 'https://evil.example/',
      }),
    ).toBe('/main/pricing');
    expect(parseInAppPricingReturnTo('https://evil.example/')).toBeNull();
    expect(parseInAppPricingReturnTo('/main/play/training')).toBe('/main/play/training');
  });

  it('parses plan query values', () => {
    expect(parseInAppPricingPlan('monthly')).toBe('monthly');
    expect(parseInAppPricingPlan('bundle_monthly')).toBe('bundle_monthly');
    expect(parseInAppPricingPlan('yearly')).toBeNull();
  });
});
