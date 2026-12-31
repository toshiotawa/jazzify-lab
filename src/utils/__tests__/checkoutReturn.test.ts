import { afterEach, describe, expect, it } from 'vitest';
import { rememberCheckoutReturn, takeCheckoutReturn } from '@/utils/checkoutReturn';

describe('checkoutReturn', () => {
  afterEach(() => window.sessionStorage.clear());

  it('returns to the phrase exactly once', () => {
    rememberCheckoutReturn('/main/play/phrases/05-major-7th-p02?lang=en');
    expect(takeCheckoutReturn()).toBe('/main/play/phrases/05-major-7th-p02?lang=en');
    expect(takeCheckoutReturn()).toBeNull();
  });

  it('clears an earlier phrase when checkout starts elsewhere', () => {
    rememberCheckoutReturn('/main/play/phrases/02');
    rememberCheckoutReturn('/main/account');
    expect(takeCheckoutReturn()).toBeNull();
  });

  it('ignores paths outside the phrase library', () => {
    rememberCheckoutReturn('https://example.com/main/play/phrases/02');
    expect(takeCheckoutReturn()).toBeNull();
    rememberCheckoutReturn('/main/play/phrases-other');
    expect(takeCheckoutReturn()).toBeNull();
  });
});
