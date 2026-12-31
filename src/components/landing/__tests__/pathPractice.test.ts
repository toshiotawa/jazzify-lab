import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PATH_LOCALES } from '../../../../seo-locales/registry.mjs';
import { renderLandingHtml, renderCtaBox } from '../../../../seo-locales/templates/renderLanding.mjs';
import { renderBlogIndexHtml } from '../../../../seo-locales/templates/renderBlogIndex.mjs';
import { renderBlogArticleHtml } from '../../../../seo-locales/templates/renderBlogArticle.mjs';

describe('path-based international pages', () => {
  for (const localeMeta of PATH_LOCALES) {
    const { pathSlug } = localeMeta;
    it(`keeps the LP and article promotion aligned for ${pathSlug}`, () => {
      const data = JSON.parse(readFileSync(`seo-locales/data/${pathSlug}/landing.json`, 'utf8'));
      const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
      const lp = parse(renderLandingHtml({ localeMeta, data, alternates: [], cssHref: '/styles.css' }));
      const heading = lp.querySelector('h1')?.textContent;
      expect(heading).toBeTruthy();
      expect(lp.querySelector('main a[href*="id6761457001"]')).not.toBeNull();
      expect(lp.querySelectorAll('footer a[href="/login"], footer a[href="/signup"]')).toHaveLength(2);
      expect(lp.querySelector('main a[href="/signup"], #pricing, video, details[open]')).toBeNull();
      expect(lp.body.textContent).not.toContain(data.disclosures.billingBody);
      const blogIndex = parse(renderBlogIndexHtml({
        localeMeta,
        landingData: data,
        posts: [],
        alternates: [],
        cssHref: '/styles.css',
        bannerScriptHref: '/seo-locales/locale-banner.js',
      }));
      expect(blogIndex.querySelector('script[data-current-locale]')?.getAttribute('data-current-locale')).toBe(localeMeta.code);
      const article = parse(renderBlogArticleHtml({
        localeMeta,
        landingData: data,
        post: { slug: 'practice', title: 'Practice', description: 'Practice', categoryLabel: 'Guides', toc: [] },
        relatedPosts: [],
        alternates: [],
        cssHref: '/styles.css',
        bannerScriptHref: '/seo-locales/locale-banner.js',
      }));
      expect(article.querySelector('script[src="/seo-locales/locale-banner.js"]')).not.toBeNull();
      for (const position of ['top', 'bottom']) {
        const card = parse(renderCtaBox({ localeMeta, landingData: data, slug: 'practice', position }));
        expect(card.querySelector('h3')?.textContent).toEqual(heading);
        expect(card.querySelectorAll('img')).toHaveLength(position === 'top' ? 0 : 1);
        expect(card.querySelector('a[href*="id6761457001"]')).not.toBeNull();
      }
    });
  }
});
