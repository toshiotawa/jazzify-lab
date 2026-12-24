import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildPublicPageSeoUrls, EN_SITE_ORIGIN, JA_SITE_ORIGIN } from '@/utils/publicPageSeo';

describe('リンクカード', () => {
  it.each([
    { file: 'index.html', origin: JA_SITE_ORIGIN, lang: 'ja' },
    { file: 'index-en.html', origin: EN_SITE_ORIGIN, lang: 'en' },
  ])('$file の静的タグと公開ページの定義が一致する', ({ file, origin, lang }) => {
    const html = readFileSync(file, 'utf8');
    const { head } = new DOMParser().parseFromString(html, 'text/html');
    const meta = (key: string) => {
      const attr = key.startsWith('og:') ? 'property' : 'name';
      const tags = head.querySelectorAll(`meta[${attr}="${key}"]`);
      expect(tags).toHaveLength(1);
      return tags[0].getAttribute('content');
    };
    const urls = buildPublicPageSeoUrls('/', origin);
    expect(urls.ogImage).toBe(`${origin}/og/jazzify-controller-${lang}.jpg`);
    const image = readFileSync(join('public', new URL(urls.ogImage).pathname));
    expect(image.readUInt16BE(0)).toBe(0xffd8);
    expect(meta('og:image:type')).toBe('image/jpeg');
    expect(meta('og:image:width')).toBe('1200');
    expect(meta('og:image:height')).toBe('630');
    expect(meta('twitter:card')).toBe('summary_large_image');
    for (const prefix of ['og', 'twitter']) {
      expect(meta(`${prefix}:title`)).toBe(urls.landingCard?.title);
      expect(meta(`${prefix}:description`)).toBe(urls.landingCard?.description);
      expect(meta(`${prefix}:image`)).toBe(urls.ogImage);
      expect(meta(`${prefix}:image:alt`)).toBe(urls.ogImageAlt);
    }
    const help = buildPublicPageSeoUrls('/help/ios-midi', origin);
    expect(help.ogImage).toBe(urls.ogImage);
    expect(help.landingCard).toBeUndefined();
  });
});
