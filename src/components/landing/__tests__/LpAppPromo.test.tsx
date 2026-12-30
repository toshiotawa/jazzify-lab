import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LpAppPromo } from '@/components/landing/sections/LpAppPromo';
import { getLandingCopy } from '@/components/landing/landingCopy';

vi.mock('@/components/landing/useLandingCopy', () => ({
  useLandingCopy: () => ({
    copy: getLandingCopy(false, { nowMs: Date.parse('2027-01-10T12:00:00+09:00') }),
    locale: 'ja',
    isEnglish: false,
    inJapan: true,
    isTaxUnsupportedRegion: false,
  }),
}));

vi.mock('@/utils/globalAudience', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/globalAudience')>();
  return {
    ...actual,
    resolveAudienceLocale: () => 'ja',
  };
});

vi.mock('@/utils/analytics/appStoreCampaignUrl', () => ({
  buildAppStoreCampaignUrlFromFirstTouch: () =>
    'https://apps.apple.com/app/apple-store/id6761457001?mt=8',
}));

const promoKind = vi.hoisted(() => ({
  current: null as 'ios' | 'mac' | null,
}));

vi.mock('@/utils/landingAppPromo', () => ({
  resolveCurrentLandingAppPromoKind: () => promoKind.current,
}));

describe('LpAppPromo', () => {
  afterEach(() => {
    cleanup();
    promoKind.current = null;
  });

  it('shows the iPhone and iPad app section with an App Store link', () => {
    promoKind.current = 'ios';
    render(<LpAppPromo />);
    expect(screen.getByRole('heading', { name: 'iPhone / iPadアプリでも使えます' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'App StoreでJazzifyをダウンロード' })).toHaveAttribute(
      'href',
      'https://apps.apple.com/app/apple-store/id6761457001?mt=8',
    );
  });

  it('shows the Mac app section and hides the section on other devices', () => {
    promoKind.current = 'mac';
    const { rerender } = render(<LpAppPromo />);
    expect(screen.getByRole('heading', { name: 'Macアプリでも使えます' })).toBeVisible();

    promoKind.current = null;
    rerender(<LpAppPromo />);
    expect(screen.queryByRole('heading', { name: 'Macアプリでも使えます' })).toBeNull();
  });
});
