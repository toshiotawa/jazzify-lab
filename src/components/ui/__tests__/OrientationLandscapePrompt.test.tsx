import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import OrientationLandscapePrompt from '@/components/ui/OrientationLandscapePrompt';

const mockMatchMedia = (portraitMobile: boolean): void => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches:
      query === '(max-width: 767px)'
        ? portraitMobile
        : query === '(orientation: portrait)'
          ? portraitMobile
          : false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
    onchange: null,
  }));
};

describe('OrientationLandscapePrompt', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('suggests landscape without blocking portrait play', () => {
    mockMatchMedia(true);
    render(<OrientationLandscapePrompt locale="ja" />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('横向きにすると広く表示できます');
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('hides the prompt when the phone is already landscape', () => {
    mockMatchMedia(false);
    render(<OrientationLandscapePrompt locale="ja" />);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
