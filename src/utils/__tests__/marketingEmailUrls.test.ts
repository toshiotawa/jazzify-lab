import { describe, expect, it } from 'vitest';
import { buildMarketingTrackedUrl } from '../../../netlify/functions/lib/marketingEmailUrls';

describe('marketing links', () => {
  it('preserves locale and attribution', () => {
    const url = new URL(buildMarketingTrackedUrl('en', 'day0', 'cta_open', '/main/courses'));
    expect(url.origin).toBe('https://en.jazzify.jp');
    expect(url.pathname).toBe('/main/courses');
    expect(url.searchParams.get('utm_source')).toBe('email');
    expect(url.searchParams.get('utm_campaign')).toBe('day0');
    expect(url.searchParams.get('utm_content')).toBe('cta_open');
  });

  it('uses locale-specific origins for new locales', () => {
    expect(new URL(buildMarketingTrackedUrl('de', 'day0', 'cta_open', '/main/courses')).origin).toBe(
      'https://de.jazzify.jp',
    );
    expect(new URL(buildMarketingTrackedUrl('zh-Hant', 'day0', 'cta_open', '/main/courses')).origin).toBe(
      'https://zh-hant.jazzify.jp',
    );
  });
});
