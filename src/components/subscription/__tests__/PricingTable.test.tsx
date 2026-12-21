import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import PricingTable from '@/components/subscription/PricingTable';

const mockState = vi.hoisted(() => ({
  profile: {
    rank: 'free' as 'free' | 'premium' | 'coaching',
    country: 'JP',
    preferred_locale: 'ja',
    billing_currency: 'JPY' as 'JPY' | 'USD',
    isAdmin: false,
    lemon_trial_used: false,
    stripe_trial_start: null as string | null,
  },
  geoCountry: 'JP' as string | null,
  billingPayload: null as Record<string, unknown> | null,
  lastDefaultSelection: undefined as string | undefined,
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

vi.mock('@/utils/globalAudience', () => ({
  shouldUseEnglishCopy: () => false,
}));

vi.mock('@/components/ui/GameHeader', () => ({
  default: () => <div data-testid="game-header" />,
}));

vi.mock('@/components/ui/PaymentIssueBanner', () => ({
  default: () => null,
}));

vi.mock('@/components/ui/WebPaywallModal', () => ({
  default: ({ open, defaultSelection }: { open: boolean; defaultSelection?: string }) => {
    mockState.lastDefaultSelection = defaultSelection;
    return open ? (
      <div data-testid="web-paywall-modal" data-selection={defaultSelection ?? ''}>
        paywall
      </div>
    ) : null;
  },
}));

describe('PricingTable', () => {
  afterEach(() => {
    cleanup();
    mockState.profile = {
      rank: 'free',
      country: 'JP',
      preferred_locale: 'ja',
      billing_currency: 'JPY',
      isAdmin: false,
      lemon_trial_used: false,
      stripe_trial_start: null,
    };
    mockState.geoCountry = 'JP';
    mockState.billingPayload = null;
    mockState.lastDefaultSelection = undefined;
  });

  it('renders three plan cards with accurate free, premium, and bundle copy', () => {
    render(<PricingTable />);

    expect(screen.getByRole('heading', { name: 'プランを選択' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'フリー' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'プレミアム' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'プレミアム＋コーチング' })).toBeDefined();
    expect(screen.getByText('フレーズディフェンスの第1ブロック')).toBeDefined();
    expect(screen.getByText('コーチング体験版・サンプル教材')).toBeDefined();
    expect(screen.getByText('フレーズディフェンスの第2ブロック以降')).toBeDefined();
    expect(screen.getByText('クエスト')).toBeDefined();
    expect(screen.getByText('トレーニング')).toBeDefined();
    expect(screen.getByText('プレミアムの全機能')).toBeDefined();
    expect(screen.getByText('7日間無料トライアル')).toBeDefined();
    expect(screen.getByText(/¥9,960/)).toBeDefined();
    expect(screen.queryByText(/メインクエスト/)).toBeNull();
    expect(screen.queryByText(/年額/)).toBeNull();
    expect(screen.queryByText(/34,800/)).toBeNull();
  });

  it('opens paywall modal with monthly selection when premium CTA is clicked', () => {
    render(<PricingTable />);

    fireEvent.click(screen.getByRole('button', { name: 'プレミアムを始める' }));
    expect(screen.getByTestId('web-paywall-modal').getAttribute('data-selection')).toBe('monthly');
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

    render(<PricingTable />);
    expect(screen.getByText(/月額プレミアムから即時アップグレード可/)).toBeDefined();
    expect(screen.getByRole('button', { name: '現在のプラン' })).toBeDefined();
  });

  it('blocks web checkout for active Apple subscribers', () => {
    mockState.profile.rank = 'premium';
    mockState.billingPayload = {
      provider: 'apple',
      entitlement_state: 'active',
      plan_code: 'core_monthly',
      coaching_subscription: null,
    };

    render(<PricingTable />);
    expect(
      screen.getByText(/iOS版アプリでサブスクリプション契約中のため、上位プラン（プレミアム＋コーチング）への変更や管理は iOS アプリ内/),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'プレミアムを始める' })).toBeNull();
  });

  it('disables web checkout CTA and shows regional alert in tax-unsupported countries such as Brazil', () => {
    mockState.geoCountry = 'BR';
    render(<PricingTable />);

    const cta = screen.getByRole('button', { name: 'お住まいの地域では Web 決済非対応' });
    expect((cta as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toContain('BR');
  });
});
