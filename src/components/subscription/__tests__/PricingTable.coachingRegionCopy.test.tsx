import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

import PricingTable from '@/components/subscription/PricingTable';

const mockState = vi.hoisted(() => ({
  country: 'JP' as string | null,
  english: false,
}));

vi.mock('@/stores/authStore', () => ({
  useAuthStore: () => ({
    profile: {
      rank: 'free',
      country: mockState.country,
      preferred_locale: mockState.english ? 'en' : 'ja',
      billing_currency: mockState.country === 'JP' ? 'JPY' : 'USD',
      isAdmin: false,
      lemon_trial_used: false,
      stripe_trial_start: null,
    },
  }),
}));

vi.mock('@/stores/geoStore', () => ({
  useGeoStore: (selector: (state: { country: string | null }) => unknown) =>
    selector({ country: mockState.country }),
}));

vi.mock('@/utils/useBillingAwareMembership', () => ({
  useBillingAwareMembership: () => ({ billingPayload: null }),
}));

vi.mock('@/utils/iosbridge', () => ({
  isIOSWebView: () => false,
}));

vi.mock('@/utils/globalAudience', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/globalAudience')>();
  return {
    ...actual,
  shouldUseEnglishCopy: () => mockState.english,
  resolveAudienceLocale: () => (mockState.english ? 'en' : 'ja'),

  };
});

vi.mock('@/components/ui/GameHeader', () => ({
  default: () => <div data-testid="game-header" />,
}));

vi.mock('@/components/ui/PaymentIssueBanner', () => ({
  default: () => null,
}));

vi.mock('@/hooks/useInAppCheckout', () => ({
  useInAppCheckout: () => ({
    billingCurrency: mockState.country === 'JP' ? 'JPY' : 'USD',
    billingPayload: null,
    billingPending: false,
    billingUnavailable: false,
    isAppleManagedBilling: false,
    isApplePaymentRetry: false,
    isTaxUnsupportedRegion: false,
    effectiveBillingCountry: mockState.country,
    normalizedGeoCountry: mockState.country,
    expectedSyncCurrency: mockState.country === 'JP' ? 'JPY' : 'USD',
    showRegionSyncButton: false,
    trialUsed: false,
    isAlreadyPaidMember: false,
    useStripeCheckout: true,
    canOfferBundle: false,
    isBundleUnavailableSelection: false,
    canShowTrial: false,
    activeCampaign: null,
    activeCampaignTexts: null,
    bundleCampaign: null,
    bundleCampaignTexts: null,
    copy: {
      headline: '',
      subheadline: '',
      features: [],
      ctaLabel: '',
      ctaFootnote: undefined,
    },
    trialNotice: undefined,
    loading: false,
    redirecting: false,
    syncingRegion: false,
    error: null,
    checkoutBusy: false,
    checkoutBlocked: false,
    handleSyncRegion: vi.fn(),
    handleCheckout: vi.fn(),
    retryBilling: vi.fn(),
    trackPaywallView: vi.fn(),
  }),
}));

const renderPricing = () =>
  render(
    <MemoryRouter>
      <PricingTable />
    </MemoryRouter>,
  );

describe('PricingTable coaching bundle copy by region', () => {
  afterEach(() => {
    cleanup();
    mockState.country = 'JP';
    mockState.english = false;
  });

  it('keeps instructor messaging for Japan in English and Japanese', () => {
    mockState.country = 'JP';
    mockState.english = true;
    renderPricing();
    expect(screen.getByText('Instructor messaging')).toBeDefined();
    cleanup();

    mockState.english = false;
    renderPricing();
    expect(screen.getByText('講師とのメッセージ相談')).toBeDefined();
  });

  it('does not show the lesson plan overseas in either language', () => {
    mockState.country = 'US';
    mockState.english = true;
    renderPricing();
    expect(screen.getByRole('heading', { name: 'Library' })).toBeDefined();
    expect(screen.queryByText(/instructor|lesson|messaging/i)).toBeNull();
    cleanup();

    mockState.english = false;
    renderPricing();
    expect(screen.getByRole('heading', { name: 'ライブラリ' })).toBeDefined();
    expect(screen.queryByText(/講師|レッスン|メッセージ/)).toBeNull();
  });
});
