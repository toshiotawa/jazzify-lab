import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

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

vi.mock('@/utils/globalAudience', () => ({
  shouldUseEnglishCopy: () => mockState.english,
}));

vi.mock('@/components/ui/GameHeader', () => ({
  default: () => <div data-testid="game-header" />,
}));

vi.mock('@/components/ui/PaymentIssueBanner', () => ({
  default: () => null,
}));

vi.mock('@/components/ui/WebPaywallModal', () => ({
  default: () => null,
}));

describe('PricingTable coaching bundle copy by region', () => {
  afterEach(() => {
    cleanup();
    mockState.country = 'JP';
    mockState.english = false;
  });

  it('keeps instructor messaging for Japan in English and Japanese', () => {
    mockState.country = 'JP';
    mockState.english = true;
    render(<PricingTable />);
    expect(screen.getByText('AI & instructor messaging')).toBeDefined();
    cleanup();

    mockState.english = false;
    render(<PricingTable />);
    expect(screen.getByText('AI・講師とのメッセージ相談')).toBeDefined();
  });

  it('drops instructor / 講師 wording for overseas users in both languages', () => {
    mockState.country = 'US';
    mockState.english = true;
    render(<PricingTable />);
    expect(screen.getByText('AI practice messaging')).toBeDefined();
    expect(screen.queryByText(/instructor/i)).toBeNull();
    cleanup();

    mockState.english = false;
    render(<PricingTable />);
    expect(screen.getByText('AIとのメッセージ相談')).toBeDefined();
    expect(screen.queryByText(/講師/)).toBeNull();
  });
});
