import { describe, expect, it } from 'vitest';
import { buildPublicPageSeoUrls, EN_SITE_ORIGIN, JA_SITE_ORIGIN } from '@/utils/publicPageSeo';

describe('buildPublicPageSeoUrls', () => {
  it('en ホストでは canonical が en ドメインになる', () => {
    const urls = buildPublicPageSeoUrls('/signup', EN_SITE_ORIGIN);
    expect(urls.canonical).toBe('https://en.jazzify.jp/signup');
    expect(urls.jaUrl).toBe('https://jazzify.jp/signup');
    expect(urls.enUrl).toBe('https://en.jazzify.jp/signup');
    expect(urls.ogLocale).toBe('en_US');
  });

  it('ja ホストでは canonical が ja ドメインになる', () => {
    const urls = buildPublicPageSeoUrls('/terms', JA_SITE_ORIGIN);
    expect(urls.canonical).toBe('https://jazzify.jp/terms');
    expect(urls.ogLocale).toBe('ja_JP');
  });

  it('ルートパスを正規化する', () => {
    const urls = buildPublicPageSeoUrls('/', EN_SITE_ORIGIN);
    expect(urls.canonical).toBe('https://en.jazzify.jp/');
    expect(urls.xDefaultUrl).toBe('https://en.jazzify.jp/');
    expect(urls.alternates).toContainEqual({ hrefLang: 'x-default', href: 'https://en.jazzify.jp/' });
    expect(urls.alternates).toContainEqual({ hrefLang: 'ja', href: 'https://jazzify.jp/' });
    expect(urls.alternates).toContainEqual({ hrefLang: 'en', href: 'https://en.jazzify.jp/' });
  });

  it('未公開ロケールホストでも canonical と x-default=en を返す', () => {
    const urls = buildPublicPageSeoUrls('/signup', 'https://de.jazzify.jp');
    expect(urls.canonical).toBe('https://de.jazzify.jp/signup');
    expect(urls.xDefaultUrl).toBe('https://en.jazzify.jp/signup');
    expect(urls.ogLocale).toBe('de_DE');
  });
});
