import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMetaClickIds } from '@/utils/analytics/metaCookies';

describe('metaCookies', () => {
  afterEach(() => {
    document.cookie.split(';').forEach((part) => {
      const name = part.split('=')[0]?.trim();
      if (name) {
        document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/`;
      }
    });
    vi.unstubAllGlobals();
  });

  it('reads _fbp cookie', () => {
    document.cookie = '_fbp=fb.1.123.abc; path=/';
    expect(getMetaClickIds().fbp).toBe('fb.1.123.abc');
  });

  it('builds _fbc from fbclid when cookie is missing', () => {
    vi.stubGlobal('location', {
      ...window.location,
      search: '?fbclid=click123&utm_source=ig',
    });
    const fbc = getMetaClickIds().fbc;
    expect(fbc).toMatch(/^fb\.1\.\d+\.click123$/);
  });
});
