import { describe, expect, it } from 'vitest';
import {
  campaignDisplayTexts,
  resolveCampaignScheduleStatus,
  selectMatchingBillingCampaign,
  type ActiveBillingCampaign,
} from '@/utils/billingCampaigns';

const makeCampaign = (overrides: Partial<ActiveBillingCampaign> = {}): ActiveBillingCampaign => ({
  id: 'camp-1',
  name: 'Winter Campaign',
  billing_currency: 'JPY',
  target_plans: ['bundle_monthly'],
  starts_at: '2026-12-01T00:00:00.000Z',
  ends_at: '2026-12-31T23:59:59.000Z',
  priority: 10,
  allow_with_trial: true,
  badge_text_ja: '初月50%OFF',
  badge_text_en: '50% OFF first month',
  copy_ja: '12月末まで限定',
  copy_en: 'Through Dec 31',
  discounted_price_label_ja: '初月 ¥6,890',
  discounted_price_label_en: 'First month $31.99',
  ...overrides,
});

describe('billingCampaigns', () => {
  const nowMs = Date.parse('2026-12-10T12:00:00.000Z');

  it('matches by plan, currency, window, and prefers exact currency on equal priority', () => {
    const anyCampaign = makeCampaign({
      id: 'any-1',
      billing_currency: 'ANY',
      priority: 5,
    });
    const jpyCampaign = makeCampaign({
      id: 'jpy-1',
      billing_currency: 'JPY',
      priority: 5,
    });
    const higherPriorityAny = makeCampaign({
      id: 'any-top',
      billing_currency: 'ANY',
      priority: 1,
    });

    expect(
      selectMatchingBillingCampaign([anyCampaign, jpyCampaign], 'bundle_monthly', 'JPY', true, nowMs)?.id,
    ).toBe('jpy-1');

    expect(
      selectMatchingBillingCampaign(
        [anyCampaign, jpyCampaign, higherPriorityAny],
        'bundle_monthly',
        'JPY',
        true,
        nowMs,
      )?.id,
    ).toBe('any-top');

    expect(
      selectMatchingBillingCampaign([jpyCampaign], 'bundle_monthly', 'USD', true, nowMs),
    ).toBeNull();

    expect(
      selectMatchingBillingCampaign([jpyCampaign], 'premium_yearly', 'JPY', false, nowMs),
    ).toBeNull();
  });

  it('respects allow_with_trial and time window boundaries', () => {
    const noTrialCampaign = makeCampaign({ allow_with_trial: false });
    expect(
      selectMatchingBillingCampaign([noTrialCampaign], 'bundle_monthly', 'JPY', true, nowMs),
    ).toBeNull();
    expect(
      selectMatchingBillingCampaign([noTrialCampaign], 'bundle_monthly', 'JPY', false, nowMs)?.id,
    ).toBe('camp-1');

    const futureCampaign = makeCampaign({ starts_at: '2026-12-20T00:00:00.000Z' });
    const expiredCampaign = makeCampaign({ ends_at: '2026-12-05T00:00:00.000Z' });
    expect(
      selectMatchingBillingCampaign(
        [futureCampaign, expiredCampaign],
        'bundle_monthly',
        'JPY',
        false,
        nowMs,
      ),
    ).toBeNull();
  });

  it('resolves schedule status and localized display texts', () => {
    expect(
      resolveCampaignScheduleStatus(
        { is_active: false, starts_at: '2026-12-01T00:00:00.000Z', ends_at: null },
        nowMs,
      ),
    ).toBe('inactive');
    expect(
      resolveCampaignScheduleStatus(
        { is_active: true, starts_at: '2026-12-20T00:00:00.000Z', ends_at: null },
        nowMs,
      ),
    ).toBe('scheduled');
    expect(
      resolveCampaignScheduleStatus(
        {
          is_active: true,
          starts_at: '2026-12-01T00:00:00.000Z',
          ends_at: '2026-12-05T00:00:00.000Z',
        },
        nowMs,
      ),
    ).toBe('ended');
    expect(
      resolveCampaignScheduleStatus(
        {
          is_active: true,
          starts_at: '2026-12-01T00:00:00.000Z',
          ends_at: '2026-12-31T00:00:00.000Z',
        },
        nowMs,
      ),
    ).toBe('active');

    const c = makeCampaign();
    expect(campaignDisplayTexts(c, false)).toEqual({
      badge: '初月50%OFF',
      copy: '12月末まで限定',
      discountedPriceLabel: '初月 ¥6,890',
    });
    expect(campaignDisplayTexts(c, true)).toEqual({
      badge: '50% OFF first month',
      copy: 'Through Dec 31',
      discountedPriceLabel: 'First month $31.99',
    });
  });
});
