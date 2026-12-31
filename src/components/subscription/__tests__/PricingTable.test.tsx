import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

import PricingTable from '@/components/subscription/PricingTable';

const mockState = vi.hoisted(() => ({
  profile: {
    rank: 'free' as 'free' | 'premium' | 'coaching',
    country: 'JP',
    preferred_locale: 'ja',
    billing_currency: 'JPY' as 'JPY' | 'USD',
    isAdmin: true,
    lemon_trial_used: false,
    stripe_trial_start: null as string | null,
  },
  geoCountry: 'JP' as string | null,
  billingPayload: null as Record<string, unknown> | null,
  handleCheckout: vi.fn(),
}));

vi.mock('@/stores/authStore', () => ({
  useAuthStore: () => ({ profile: mockState.profile }),
}));

vi.mock('@/stores/geoStore', () => ({
  useGeoStore: (selector: (state: { country: string | null }) => unknown) =>
    selector({ country: mockState.geoCountry }),
}));

vi.mock('@/utils/useBillingAwareMembership', () => ({
  useBillingAwareMembership: () => ({ billingPayload: mockState.billingPayload }),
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

vi.mock('@/components/ui/GameHeader', () => ({
  default: () => <div data-testid="game-header" />,
}));

vi.mock('@/components/ui/PaymentIssueBanner', () => ({
  default: () => null,
}));

vi.mock('@/hooks/useInAppCheckout', () => ({
  useInAppCheckout: () => {
    const billingCurrency = mockState.profile.billing_currency;
    return {
      billingCurrency,
      billingPayload: mockState.billingPayload,
      billingPending: false,
      billingUnavailable: false,
      isAppleManagedBilling: false,
      isApplePaymentRetry: false,
      isTaxUnsupportedRegion: false,
      effectiveBillingCountry: mockState.geoCountry,
      normalizedGeoCountry: mockState.geoCountry,
      expectedSyncCurrency: billingCurrency,
      showRegionSyncButton: false,
      trialUsed: false,
      isAlreadyPaidMember: false,
      useStripeCheckout: true,
      canOfferBundle: true,
      isBundleUnavailableSelection: false,
      canShowTrial: true,
      activeCampaign: null,
      activeCampaignTexts: null,
      bundleCampaign: null,
      bundleCampaignTexts: null,
      copy: {
        headline: '',
        subheadline: '',
        features: [],
        ctaLabel: '7日間無料で始める',
        ctaFootnote:
          billingCurrency === 'USD'
            ? 'No charge today. $39.99/month after 7 days. Cancel anytime.'
            : '本日のお支払いはありません。7日後から月額¥5,980。いつでもキャンセルできます。',
      },
      trialNotice: undefined,
      loading: false,
      redirecting: false,
      syncingRegion: false,
      error: null,
      checkoutBusy: false,
      checkoutBlocked: false,
      handleSyncRegion: vi.fn(),
      handleCheckout: mockState.handleCheckout,
      retryBilling: vi.fn(),
      trackPaywallView: vi.fn(),
    };
  },
}));

const renderPricing = () =>
  render(
    <MemoryRouter>
      <PricingTable />
    </MemoryRouter>,
  );

describe('PricingTable', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    mockState.profile = {
      rank: 'free',
      country: 'JP',
      preferred_locale: 'ja',
      billing_currency: 'JPY',
      isAdmin: true,
      lemon_trial_used: false,
      stripe_trial_start: null,
    };
    mockState.geoCountry = 'JP';
    mockState.billingPayload = null;
  });

  it('renders only the lesson plan card in Japan', () => {
    renderPricing();

    expect(screen.getByRole('heading', { name: '2027年ジャズ始めようキャンペーン' })).toBeDefined();
    expect(screen.getByText('2027/01/31(日) 23:59までのお申し込み')).toBeDefined();
    expect(screen.getByRole('heading', { name: 'プランを選択' })).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'ライブラリ' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'ライブラリ＋レッスン' })).toBeDefined();
    expect(screen.getByText(/フレーズディフェンスの第1ブロック/)).toBeDefined();
    expect(screen.getByText('ライブラリの全機能')).toBeDefined();
    expect(screen.getByText(/おすすめ/)).toBeDefined();
    expect(screen.getAllByText(/¥5,980/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /ライブラリ単体/ })).toBeNull();
    expect(screen.queryByText(/メインクエスト/)).toBeNull();
    expect(screen.queryByText(/年額/)).toBeNull();
    expect(screen.queryByText(/34,800/)).toBeNull();
  });

  it('hides the library-only link for Japan users', () => {
    renderPricing();
    expect(screen.queryByRole('button', { name: /ライブラリ単体/ })).toBeNull();
  });

  it('shows only the library plan overseas and starts its checkout', () => {
    vi.stubEnv('VITE_ENABLE_STRIPE_PREMIUM_CHECKOUT', 'true');
    vi.stubEnv('VITE_ENABLE_STRIPE_COACHING_CHECKOUT', 'true');
    mockState.profile.country = 'US';
    mockState.profile.billing_currency = 'USD';
    mockState.geoCountry = 'US';
    renderPricing();

    expect(screen.getByRole('heading', { name: 'ライブラリ' })).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'ライブラリ＋レッスン' })).toBeNull();
    expect(screen.queryByText(/レッスン|7日間無料|キャンペーン/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'ライブラリを始める' }));
    expect(mockState.handleCheckout).toHaveBeenCalledWith('monthly');
    vi.unstubAllEnvs();
  });

  it('offers no plan when the region cannot be confirmed', () => {
    mockState.geoCountry = 'US';
    renderPricing();

    expect(screen.getByText('お住まいの地域を確認できないため、プランを表示できません。')).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'ライブラリ' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'ライブラリ＋レッスン' })).toBeNull();
    expect(screen.queryByText(/¥|\$/)).toBeNull();
  });

  it('keeps showing the current library plan to overseas library members', () => {
    mockState.profile.rank = 'premium';
    mockState.profile.country = 'US';
    mockState.profile.billing_currency = 'USD';
    mockState.geoCountry = 'US';
    mockState.billingPayload = {
      provider: 'stripe',
      entitlement_state: 'active',
      plan_code: 'core_monthly',
      billing_currency: 'USD',
      can_start_coaching: true,
      coaching_subscription: null,
    };
    renderPricing();

    const current = screen.getByRole('button', { name: '現在のプラン' });
    expect((current as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText(/レッスン/)).toBeNull();
  });

  it('starts bundle checkout inline when coaching CTA is clicked', () => {
    vi.stubEnv('VITE_ENABLE_STRIPE_PREMIUM_CHECKOUT', 'true');
    vi.stubEnv('VITE_ENABLE_STRIPE_COACHING_CHECKOUT', 'true');
    renderPricing();

    fireEvent.click(screen.getByRole('button', { name: '7日間無料で始める' }));
    expect(mockState.handleCheckout).toHaveBeenCalledWith('bundle_monthly');
    vi.unstubAllEnvs();
  });

  it('shows upgrade copy for existing paid premium users', () => {
    mockState.profile.rank = 'premium';
    mockState.billingPayload = {
      provider: 'stripe',
      entitlement_state: 'active',
      plan_code: 'core_monthly',
      can_start_coaching: true,
      coaching_subscription: null,
    };

    renderPricing();
    expect(screen.getByText(/月額ライブラリから即時アップグレード可/)).toBeDefined();
    expect(screen.queryByRole('button', { name: /ライブラリ単体/ })).toBeNull();
  });

  it('blocks web checkout for active Apple subscribers', () => {
    mockState.profile.rank = 'premium';
    mockState.billingPayload = {
      provider: 'apple',
      entitlement_state: 'active',
      plan_code: 'core_monthly',
      coaching_subscription: null,
    };

    renderPricing();
    expect(
      screen.getByText(/iOS版アプリでサブスクリプション契約中のため、上位プラン（ライブラリ＋レッスン）への変更や管理は iOS アプリ内/),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: /ライブラリ単体/ })).toBeNull();
  });

  it('disables web checkout CTA and shows regional alert in tax-unsupported countries such as Brazil', () => {
    vi.stubEnv('VITE_ENABLE_STRIPE_PREMIUM_CHECKOUT', 'true');
    vi.stubEnv('VITE_ENABLE_STRIPE_COACHING_CHECKOUT', 'true');
    mockState.profile.country = 'BR';
    mockState.profile.billing_currency = 'USD';
    mockState.geoCountry = 'BR';
    renderPricing();

    const cta = screen.getByRole('button', { name: 'お住まいの地域では Web 決済非対応' });
    expect((cta as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toContain('BR');
    vi.unstubAllEnvs();
  });

  it('keeps USD prices consistent when billing currency is USD', () => {
    mockState.profile.billing_currency = 'USD';
    mockState.profile.country = 'US';
    mockState.geoCountry = 'US';
    renderPricing();

    expect(screen.queryByText(/\$39\.99|\$4\.99/)).toBeNull();
    expect(screen.getAllByText(/\$12\.99/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/¥5,980/)).toBeNull();
    expect(screen.queryByText(/¥2,980/)).toBeNull();
  });

  it('shows applications closed instead of a reload error when coaching checkout is off', () => {
    vi.stubEnv('VITE_ENABLE_STRIPE_PREMIUM_CHECKOUT', 'true');
    vi.stubEnv('VITE_ENABLE_STRIPE_COACHING_CHECKOUT', 'false');
    mockState.profile.isAdmin = false;
    renderPricing();

    expect(screen.getByText('レッスンの申し込みは現在準備中です。')).toBeDefined();
    expect(screen.queryByText(/読み込めませんでした/)).toBeNull();
    vi.unstubAllEnvs();
  });

  it('does not select the premium-only plan when opened with plan=monthly', () => {
    render(
      <MemoryRouter initialEntries={['/pricing?plan=monthly']}>
        <PricingTable />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'ライブラリ＋レッスン' })).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'ライブラリ' })).toBeNull();
    expect(screen.queryByRole('button', { name: /ライブラリ単体/ })).toBeNull();
  });
});
