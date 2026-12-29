import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LpAppStoreButton } from '@/components/landing/LpAppStoreButton';

vi.mock('@/utils/globalAudience', () => ({
  resolveAudienceLocale: () => 'ja',
}));

vi.mock('@/utils/analytics/appStoreCampaignUrl', () => ({
  buildAppStoreCampaignUrlFromFirstTouch: () =>
    'https://apps.apple.com/app/apple-store/id6761457001?mt=8',
}));

describe('LpAppStoreButton', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders a visible App Store badge with Apple icon on every device', () => {
    render(
      <LpAppStoreButton
        label="App Storeでダウンロード"
        ariaLabel="App StoreでJazzifyをダウンロード"
        size="md"
      />,
    );

    const link = screen.getByRole('link', { name: 'App StoreでJazzifyをダウンロード' });
    expect(link).toBeVisible();
    expect(link).toHaveAttribute('href', 'https://apps.apple.com/app/apple-store/id6761457001?mt=8');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link.querySelector('svg')).not.toBeNull();
    expect(link).toHaveTextContent('ダウンロード');
    expect(link).toHaveTextContent('App Store');
  });
});
