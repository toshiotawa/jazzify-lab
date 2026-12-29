import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LpTryPlay } from '@/components/landing/sections/LpTryPlay';

vi.mock('@/components/landing/useLandingCopy', () => ({
  useLandingCopy: () => ({
    copy: {
      tryPlay: {
        eyebrow: 'TRY PLAY',
        heading: 'まずは遊んでみよう',
        body: 'ドとソだけで、ジャズの返事。1分で体験できます。',
        start: '遊んでみる',
        imageAlt: 'ドとソでジャズの練習',
        close: '閉じる',
      },
    },
  }),
}));

vi.mock('@/utils/analytics/ga', () => ({
  trackEvent: vi.fn(),
}));

describe('LpTryPlay', () => {
  afterEach(() => {
    cleanup();
  });

  it('opens the dialog, focuses close, and returns focus after Escape', () => {
    render(<LpTryPlay />);
    const start = screen.getByRole('button', { name: '遊んでみる' });
    fireEvent.click(start);
    const close = screen.getByRole('button', { name: '閉じる' });
    expect(document.activeElement).toBe(close);
    expect(screen.getByTitle('まずは遊んでみよう').getAttribute('src')).toBe(
      '/embed/do-sol?from=lp&cta=signup',
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(start);
  });
});
