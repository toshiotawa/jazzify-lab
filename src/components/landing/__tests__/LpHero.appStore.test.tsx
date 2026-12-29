import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LpHero } from '@/components/landing/sections/LpHero';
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

describe('LpHero App Store badge', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows the App Store badge next to web signup even when web checkout is available', () => {
    render(
      <MemoryRouter>
        <LpHero />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: '新規登録' })).toBeVisible();
    const appStore = screen.getByRole('link', { name: 'App StoreでJazzifyをダウンロード' });
    expect(appStore).toBeVisible();
    expect(appStore).toHaveAttribute('target', '_blank');
    expect(appStore.getAttribute('href')).toContain('id6761457001');
  });
});
