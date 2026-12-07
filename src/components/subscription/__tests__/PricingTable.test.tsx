import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import PricingTable from '@/components/subscription/PricingTable';

const mockProfile = {
  rank: 'free' as const,
  country: 'JP',
  preferred_locale: 'ja',
  billing_currency: 'JPY' as const,
};

let mockGeoCountry: string | null = 'JP';

vi.mock('@/stores/authStore', () => ({
  useAuthStore: () => ({ profile: mockProfile }),
}));

vi.mock('@/stores/geoStore', () => ({
  useGeoStore: (selector: (state: { country: string | null }) => unknown) =>
    selector({ country: mockGeoCountry }),
}));

vi.mock('@/utils/useBillingAwareMembership', () => ({
  useBillingAwareMembership: () => ({ billingPayload: null }),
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
  default: ({ open }: { open: boolean }) =>
    open ? <div data-testid="web-paywall-modal">paywall</div> : null,
}));

describe('PricingTable', () => {
  it('renders two plan cards with accurate free and premium copy', () => {
    render(<PricingTable />);

    expect(screen.getByRole('heading', { name: 'プランを選択' })).toBeDefined();
    expect(screen.getByText(/フリーはフレーズディフェンスの第1ブロックまで/)).toBeDefined();
    expect(screen.getByRole('heading', { name: 'フリー' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'プレミアム' })).toBeDefined();
    expect(screen.getByText('フレーズディフェンスの第1ブロック')).toBeDefined();
    expect(screen.getByText('フレーズディフェンスの第2ブロック以降')).toBeDefined();
    expect(screen.getByText('クエスト')).toBeDefined();
    expect(screen.getByText('トレーニング')).toBeDefined();
    expect(screen.queryByText(/メインクエスト/)).toBeNull();
    expect(screen.queryByText(/年額/)).toBeNull();
    expect(screen.queryByText(/34,800/)).toBeNull();
  });

  afterEach(() => {
    mockGeoCountry = 'JP';
  });

  it('opens paywall modal when premium CTA is clicked', () => {
    render(<PricingTable />);

    fireEvent.click(screen.getByRole('button', { name: 'プレミアムを始める' }));
    expect(screen.getByTestId('web-paywall-modal')).toBeDefined();
  });

  it('disables web checkout CTA and shows regional alert in tax-unsupported countries such as Brazil', () => {
    mockGeoCountry = 'BR';
    render(<PricingTable />);

    const cta = screen.getByRole('button', { name: 'お住まいの地域では Web 決済非対応' });
    expect((cta as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toContain('BR');
  });
});