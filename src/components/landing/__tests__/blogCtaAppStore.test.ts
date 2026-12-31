import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { replaceBlogCtaAnchors } from '../../../../en-blog/src/lib/blogCtaCardIntegration.mjs';
import { practiceCopy } from '../copy/practice';

describe('localized Jazzify promotion', () => {
  it.each(Object.entries(practiceCopy))('uses the same message on the %s landing page and article', (locale, page) => {
    const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
    const lp = parse(readFileSync('index-' + locale.toLowerCase() + '.html', 'utf8'));
    expect(lp.title).toBe(page.title);
    expect(lp.querySelector<HTMLMetaElement>('meta[name="description"]')?.content).toBe(page.description);
    expect(lp.querySelector('h1')?.textContent?.replace(/\s/g, '')).toBe(page.shell.h1.replace(/\s/g, ''));
    expect(lp.querySelector('iframe, video, #pricing, details[open]')).toBeNull();

    const href = 'https://en.jazzify.jp/?utm_source=en_blog&utm_medium=organic';
    const anchor = `<a class="blog-cta" href="${href.replace('&', '&amp;')}" data-article-slug="practice" data-blog-cta="bottom"><img src="campaign.png"></a>`;
    const [topHtml] = replaceBlogCtaAnchors(anchor.replace('bottom', 'top'), locale);
    const top = parse(topHtml);
    expect(top.body.textContent).toContain(page.shell.h1);
    expect(top.querySelector('img, .blog-cta-card__lead')).toBeNull();
    expect(top.querySelector('.blog-app-store-badge')).not.toBeNull();
    const [html, count] = replaceBlogCtaAnchors(anchor, locale);
    expect(count).toBe(1);
    expect(replaceBlogCtaAnchors(html, locale)).toEqual([html, 0]);
    const card = parse(html).querySelector('[data-blog-cta="bottom"][data-article-slug="practice"]');
    expect(card?.textContent).toContain(page.shell.h1);
    expect(card?.querySelector('img')?.alt).toBe(page.shell.artAlt);
    expect(card?.querySelector('.blog-app-store-badge')?.getAttribute('href')).toContain('id6761457001');
    expect(card?.querySelector('.blog-cta-card__more')?.getAttribute('href')).toBe(href);
    expect(html).not.toMatch(/campaign|\$4\.99|coaching|video/i);
  });
});
