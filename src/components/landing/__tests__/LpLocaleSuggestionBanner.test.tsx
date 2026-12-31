import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LpLocaleSuggestionBanner } from '@/components/landing/LpLocaleSuggestionBanner';

vi.mock('@/utils/lpLocaleSuggestion', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/lpLocaleSuggestion')>();
  return {
    ...actual,
    readLpLocaleBannerDismissed: () => false,
    resolveLpLocaleSuggestion: () => ({
      key: 'ja',
      url: 'https://jazzify.jp/',
      label: 'jazzify.jp',
      message: '日本語ページへ移動する',
      dismissLabel: '閉じる',
      lang: 'ja',
      dir: 'ltr',
      kind: 'subdomain',
    }),
  };
});

describe('LpLocaleSuggestionBanner', () => {
  const prototype = HTMLDialogElement.prototype;

  beforeEach(() => {
    Object.defineProperties(prototype, {
      showModal: {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.setAttribute('open', '');
        },
      },
      close: {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.removeAttribute('open');
        },
      },
    });
  });

  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(prototype, 'showModal');
    Reflect.deleteProperty(prototype, 'close');
  });

  it('shows a centered dialog on overseas landing pages', () => {
    render(<LpLocaleSuggestionBanner currentLocale="en" />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeTruthy();
    const link = screen.getByRole('link', { name: /日本語ページへ移動する/ });
    expect(link.getAttribute('href')).toBe('https://jazzify.jp/');
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('keeps the top banner on the Japanese landing page', () => {
    render(<LpLocaleSuggestionBanner currentLocale="ja" />);
    expect(screen.getByRole('region')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
