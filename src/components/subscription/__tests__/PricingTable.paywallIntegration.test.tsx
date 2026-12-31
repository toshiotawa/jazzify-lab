import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

import PricingTable from '@/components/subscription/PricingTable';
import type { BillingStatusPayload } from '@/utils/billingStatusClient';

interface MockProfile {
  id: string;
  rank: 'free' | 'premium' | 'coaching';
  country: string;
  preferred_locale: string;
  billing_currency: 'JPY' | 'USD';
  isAdmin: boolean;
  lemon_trial_used: boolean;
  stripe_trial_start: string | null;
}

const mockState = vi.hoisted(() => ({
  profile: {
    id: 'user-1',
    rank: 'free' as 'free' | 'premium' | 'coaching',
    country: 'JP',
    preferred_locale: 'ja',
    billing_currency: 'JPY' as 'JPY' | 'USD',
    isAdmin: true,
    lemon_trial_used: false,
    stripe_trial_start: null as string | null,
  } as MockProfile,
  session: { access_token: 'test-token' } as { access_token: string } | null,
  geoCountry: 'JP' as string | null,
  hookBillingPayload: null as BillingStatusPayload | null,
  isPremiumMember: false,
  refetchBilling: vi.fn(),
  fetchBillingStatusPayload: vi.fn(),
  refreshBillingStatusPayload: vi.fn(),
  createStripeCheckoutSession: vi.fn(),
  fetchActiveBillingCampaigns: vi.fn(),
}));

vi.mock('@/stores/authStore', () => {
  const useAuthStore = () => ({
    profile: mockState.profile,
    session: mockState.session,
    fetchProfile: vi.fn(),
  });
  useAuthStore.getState = () => ({
    profile: mockState.profile,
    session: mockState.session,
    fetchProfile: vi.fn(),
  });
  return { useAuthStore };
});

vi.mock('@/stores/geoStore', () => ({
  useGeoStore: (selector: (state: { country: string | null }) => unknown) =>
    selector({ country: mockState.geoCountry }),
}));

vi.mock('@/utils/useBillingAwareMembership', () => ({
  useBillingAwareMembership: () => ({
    billingPayload: mockState.hookBillingPayload,
    isPremiumMember: mockState.isPremiumMember,
    refetchBilling: mockState.refetchBilling,
  }),
}));

vi.mock('@/utils/billingStatusClient', () => ({
  fetchBillingStatusPayload: mockState.fetchBillingStatusPayload,
  refreshBillingStatusPayload: mockState.refreshBillingStatusPayload,
  getBillingFetchGeneration: () => 0,
}));

vi.mock('@/utils/stripeBillingClient', () => ({
  createStripeCheckoutSession: mockState.createStripeCheckoutSession,
  isRegionMismatchBlockCode: () => false,
  stripeCheckoutUserMessage: () => null,
  syncBillingRegion: vi.fn(),
}));

vi.mock('@/platform/supabaseBillingCampaigns', () => ({
  fetchActiveBillingCampaigns: mockState.fetchActiveBillingCampaigns,
}));

vi.mock('@/utils/iosbridge', () => ({
  isIOSWebView: () => false,
}));

vi.mock('@/utils/globalAudience', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/globalAudience')>();
  return {
    ...actual,
  shouldUseEnglishCopy: () => false,
  resolveAudienceLocale: () => 'ja',

  };
});

vi.mock('@/utils/analytics/ga', () => ({
  trackEvent: vi.fn(),
}));

vi.mock('@/utils/analytics/milestones', () => ({
  recordUserMilestoneFireAndForget: vi.fn(),
}));

vi.mock('@/components/ui/GameHeader', () => ({
  default: () => <div data-testid="game-header" />,
}));

vi.mock('@/components/ui/PaymentIssueBanner', () => ({
  default: () => null,
}));

const freeBillingPayload: BillingStatusPayload = {
  provider: 'none',
  status: 'none',
  entitlement_state: 'none',
  plan_code: 'free',
  pending_plan_code: null,
  pending_status: null,
  pending_cancel_effective_at: null,
  current_period_ends_at: null,
  trial_used: false,
  billing_currency: 'JPY',
  next_billing_amount_jpy: null,
  next_billing_amount_usd: null,
  can_change_plan: false,
  can_cancel_pending_plan_change: false,
  can_cancel: false,
  can_resume: false,
  can_manage_payment: false,
  can_start_coaching: false,
  coaching_subscription: null,
};

const appleRetryBillingPayload: BillingStatusPayload = {
  ...freeBillingPayload,
  provider: 'apple',
  status: 'billing_retry',
  entitlement_state: 'payment_issue_no_access',
  plan_code: 'core_monthly',
  trial_used: true,
};

const renderPricing = () =>
  render(
    <MemoryRouter>
      <PricingTable />
    </MemoryRouter>,
  );

describe('PricingTable inline checkout integration', () => {
  const originalLocation = window.location;
  let assignedHref = '';

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('VITE_ENABLE_STRIPE_PREMIUM_CHECKOUT', 'true');
    vi.stubEnv('VITE_ENABLE_STRIPE_COACHING_CHECKOUT', 'true');
    mockState.fetchBillingStatusPayload.mockReset();
    mockState.refreshBillingStatusPayload.mockReset();
    assignedHref = '';
    mockState.profile = {
      id: 'user-1',
      rank: 'free',
      country: 'JP',
      preferred_locale: 'ja',
      billing_currency: 'JPY',
      isAdmin: true,
      lemon_trial_used: false,
      stripe_trial_start: null,
    };
    mockState.session = { access_token: 'test-token' };
    mockState.geoCountry = 'JP';
    mockState.hookBillingPayload = null;
    mockState.isPremiumMember = false;
    mockState.fetchActiveBillingCampaigns.mockResolvedValue([]);
    mockState.createStripeCheckoutSession.mockResolvedValue({
      url: 'https://checkout.stripe.com/c/pay/cs_test_1',
    });

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        ...originalLocation,
        pathname: '/main/pricing',
        search: '',
        get href() {
          return assignedHref;
        },
        set href(value: string) {
          assignedHref = value;
        },
      },
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  it('keeps checkout CTA disabled while billing status is pending and never calls premium checkout', async () => {
    mockState.fetchBillingStatusPayload.mockReturnValue(new Promise(() => {}));
    renderPricing();

    expect(await screen.findByRole('status')).toHaveTextContent('契約状態を確認しています...');
    const cta = screen.getByRole('button', { name: '7日間無料で始める' });
    expect(cta).toBeDisabled();
    fireEvent.click(cta);
    expect(mockState.createStripeCheckoutSession).not.toHaveBeenCalled();
  });

  it('shows retry button and keeps checkout CTA disabled when billing status lookup fails', async () => {
    mockState.fetchBillingStatusPayload.mockResolvedValueOnce(null);
    mockState.refreshBillingStatusPayload.mockResolvedValueOnce(freeBillingPayload);
    renderPricing();

    const retryBtn = await screen.findByRole('button', { name: '再試行' });
    expect(retryBtn).toBeVisible();

    const cta = screen.getByRole('button', { name: '7日間無料で始める' });
    expect(cta).toBeDisabled();
    fireEvent.click(cta);
    expect(mockState.createStripeCheckoutSession).not.toHaveBeenCalled();

    fireEvent.click(retryBtn);
    await waitFor(() => {
      expect(mockState.refreshBillingStatusPayload).toHaveBeenCalledWith('test-token');
      expect(cta).toBeEnabled();
    });
  });

  it('starts bundle checkout when Free user with unused trial clicks the CTA after billing status resolves', async () => {
    mockState.fetchBillingStatusPayload.mockResolvedValueOnce(freeBillingPayload);
    renderPricing();

    const cta = await screen.findByRole('button', { name: '7日間無料で始める' });
    await waitFor(() => {
      expect(cta).toBeEnabled();
    });

    fireEvent.click(cta);
    await waitFor(() => {
      expect(mockState.createStripeCheckoutSession).toHaveBeenCalledWith('coaching_plan', 'monthly');
    });
    expect(assignedHref).toBe('https://checkout.stripe.com/c/pay/cs_test_1');
  });

  it('hides the Japan library-only checkout link', async () => {
    mockState.fetchBillingStatusPayload.mockResolvedValueOnce(freeBillingPayload);
    renderPricing();

    await screen.findByRole('button', { name: '7日間無料で始める' });
    expect(screen.queryByRole('button', { name: /ライブラリ単体/ })).toBeNull();
    expect(mockState.createStripeCheckoutSession).not.toHaveBeenCalled();
  });

  it('starts premium checkout when the overseas library-only link is clicked', async () => {
    vi.stubEnv('VITE_ENABLE_STRIPE_GLOBAL_PREMIUM_CHECKOUT', 'true');
    mockState.profile.country = 'US';
    mockState.profile.preferred_locale = 'en';
    mockState.profile.billing_currency = 'USD';
    mockState.geoCountry = 'US';
    mockState.fetchBillingStatusPayload.mockResolvedValueOnce(freeBillingPayload);
    renderPricing();

    const cta = await screen.findByRole('button', { name: /ライブラリ単体|Library only/ });
    await waitFor(() => {
      expect(cta).toBeEnabled();
    });

    fireEvent.click(cta);
    await waitFor(() => {
      expect(mockState.createStripeCheckoutSession).toHaveBeenCalledWith('premium', 'monthly');
    });
    expect(assignedHref).toBe('https://checkout.stripe.com/c/pay/cs_test_1');
  });

  it('shows campaign promo notice instead of full list price when trial is used', async () => {
    mockState.profile.lemon_trial_used = true;
    mockState.fetchBillingStatusPayload.mockResolvedValueOnce({
      ...freeBillingPayload,
      trial_used: true,
    });
    mockState.fetchActiveBillingCampaigns.mockResolvedValueOnce([
      {
        id: 'camp-1',
        name: 'promo',
        billing_currency: 'JPY',
        target_plans: ['bundle_monthly'],
        starts_at: '2020-01-01T00:00:00Z',
        ends_at: '2099-01-01T00:00:00Z',
        priority: 1,
        allow_with_trial: true,
        badge_text_ja: 'キャンペーン・レッスンプラン',
        badge_text_en: 'Campaign',
        copy_ja: '7日間無料のあと、初月は月額¥500。',
        copy_en: 'After 7 days free, the first month is $4.99.',
        discounted_price_label_ja: '¥500/月 (初月)',
        discounted_price_label_en: '$4.99 (first month)',
      },
    ]);

    renderPricing();

    await waitFor(() => {
      expect(screen.getAllByText(/¥500\/月 \(初月\)/).length).toBeGreaterThan(0);
    });
    expect(screen.getByRole('heading', { name: '2027年ジャズ始めようキャンペーン' })).toBeDefined();
    expect(screen.getAllByText('2027/01/31(日) 23:59までのお申し込み').length).toBeGreaterThan(0);
    expect(screen.getByText('期間限定')).toBeDefined();
    expect(document.querySelector('.iap-price-regular-struck')).not.toBeNull();
    expect(document.querySelector('.iap-price-campaign')?.textContent).toContain(
      '¥500/月 (初月)',
    );
    expect(screen.getAllByText(/その後は月額¥5,980/).length).toBeGreaterThan(0);
    expect(screen.getByText(/無料トライアルは利用済みです/)).toBeDefined();
    expect(screen.queryByText(/購入時に月額¥5,980が請求されます/)).toBeNull();
    expect(screen.getByText(/トライアル利用済み/)).toBeDefined();
  });

  it('blocks web checkout and displays App Store retry notice for Apple payment_issue_no_access', async () => {
    mockState.hookBillingPayload = appleRetryBillingPayload;
    renderPricing();
    expect(screen.getByText('App Store でお支払い再試行中')).toBeVisible();
    expect(screen.queryByRole('button', { name: '7日間無料で始める' })).toBeNull();
    expect(screen.queryByRole('button', { name: /ライブラリ単体/ })).toBeNull();
  });
});
