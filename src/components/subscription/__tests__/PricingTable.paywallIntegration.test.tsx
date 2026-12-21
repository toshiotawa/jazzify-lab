import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PricingTable from '@/components/subscription/PricingTable';
import WebPaywallModal from '@/components/ui/WebPaywallModal';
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
    isAdmin: false,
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

vi.mock('@/utils/globalAudience', () => ({
  shouldUseEnglishCopy: () => false,
}));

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

describe('PricingTable + WebPaywallModal integration', () => {
  const originalLocation = window.location;
  let assignedHref = '';

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('VITE_ENABLE_STRIPE_PREMIUM_CHECKOUT', 'true');
    vi.stubEnv('VITE_ENABLE_STRIPE_COACHING_CHECKOUT', 'false');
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
    render(<PricingTable />);

    fireEvent.click(screen.getByRole('button', { name: '7日間無料で始める' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('契約状態を確認しています...');

    const cta = dialog.querySelector('button.bg-gradient-to-r');
    if (!cta) throw new Error('Checkout CTA not found');
    expect(cta).toBeDisabled();
    fireEvent.click(cta);
    expect(mockState.createStripeCheckoutSession).not.toHaveBeenCalled();
  });

  it('shows retry button and keeps checkout CTA disabled when billing status lookup fails', async () => {
    mockState.fetchBillingStatusPayload.mockResolvedValueOnce(null);
    mockState.refreshBillingStatusPayload.mockResolvedValueOnce(freeBillingPayload);
    render(<PricingTable />);

    fireEvent.click(screen.getByRole('button', { name: '7日間無料で始める' }));
    const dialog = await screen.findByRole('dialog');

    const retryBtn = await screen.findByRole('button', { name: '再試行' });
    expect(retryBtn).toBeVisible();

    const cta = dialog.querySelector('button.bg-gradient-to-r');
    if (!cta) throw new Error('Checkout CTA not found');
    expect(cta).toBeDisabled();
    fireEvent.click(cta);
    expect(mockState.createStripeCheckoutSession).not.toHaveBeenCalled();

    // Retry recovers billing status
    fireEvent.click(retryBtn);
    await waitFor(() => {
      expect(mockState.refreshBillingStatusPayload).toHaveBeenCalledWith('test-token');
      expect(cta).toBeEnabled();
    });
  });

  it('does not auto-fallback bundle_monthly to premium when coaching checkout flag is disabled', async () => {
    mockState.profile.isAdmin = false;
    mockState.fetchBillingStatusPayload.mockResolvedValueOnce(freeBillingPayload);
    render(
      <WebPaywallModal
        open={true}
        onClose={vi.fn()}
        isEnglishCopy={false}
        source="pricing_table"
        defaultSelection="bundle_monthly"
      />,
    );

    const dialog = await screen.findByRole('dialog');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'プレミアム＋コーチングは現在選択できません',
    );

    const cta = dialog.querySelector('button.bg-gradient-to-r');
    if (!cta) throw new Error('Checkout CTA not found');
    expect(cta).toBeDisabled();
    expect(cta).toHaveTextContent('現在選択できません');
    fireEvent.click(cta);
    expect(mockState.createStripeCheckoutSession).not.toHaveBeenCalled();

    // Only explicit selection of Premium enables standalone premium checkout
    fireEvent.click(screen.getByRole('button', { name: 'プレミアム月額' }));
    expect(cta).toBeEnabled();
    expect(cta).toHaveTextContent('プレミアムを始める');
    fireEvent.click(cta);

    await waitFor(() => {
      expect(mockState.createStripeCheckoutSession).toHaveBeenCalledWith('premium', 'monthly');
    });
    expect(assignedHref).toBe('https://checkout.stripe.com/c/pay/cs_test_1');
  });

  it('starts bundle checkout when Free user with unused trial clicks the CTA after billing status resolves', async () => {
    mockState.fetchBillingStatusPayload.mockResolvedValueOnce(freeBillingPayload);
    render(<PricingTable />);

    fireEvent.click(screen.getByRole('button', { name: '7日間無料で始める' }));
    const dialog = await screen.findByRole('dialog');
    const cta = dialog.querySelector('button.bg-gradient-to-r');
    if (!cta) throw new Error('Checkout CTA not found');

    await waitFor(() => {
      expect(cta).toBeEnabled();
    });
    expect(cta).toHaveTextContent('7日間無料で始める');

    fireEvent.click(cta);
    await waitFor(() => {
      expect(mockState.createStripeCheckoutSession).toHaveBeenCalledWith('coaching_plan', 'monthly');
    });
    expect(assignedHref).toBe('https://checkout.stripe.com/c/pay/cs_test_1');
  });

  it('blocks web checkout and displays App Store retry notice for Apple payment_issue_no_access in both modal and pricing table', async () => {
    // Modal layer (when PricingTable hook payload is not yet populated)
    mockState.fetchBillingStatusPayload.mockResolvedValueOnce(appleRetryBillingPayload);
    const first = render(<PricingTable />);

    fireEvent.click(screen.getByRole('button', { name: '7日間無料で始める' }));
    const dialog = await screen.findByRole('dialog');
    expect(await screen.findByText('App Store でお支払い再試行中')).toBeVisible();

    const cta = dialog.querySelector('button.bg-gradient-to-r');
    if (!cta) throw new Error('Checkout CTA not found');
    expect(cta).toBeDisabled();
    expect(cta).toHaveTextContent('App Store で管理中');
    fireEvent.click(cta);
    expect(mockState.createStripeCheckoutSession).not.toHaveBeenCalled();
    first.unmount();

    // PricingTable layer (when hook already has Apple payment_issue_no_access)
    mockState.hookBillingPayload = appleRetryBillingPayload;
    render(<PricingTable />);
    expect(screen.getByText('App Store でお支払い再試行中')).toBeVisible();
    expect(screen.queryByRole('button', { name: '7日間無料で始める' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'プレミアムを始める' })).toBeNull();
  });
});
