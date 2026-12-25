/**
 * Build integration: replace the English text-baked PNG blog CTA banners
 * (<a class="blog-cta" data-blog-cta="top|bottom"><img …jazzify-cta-*.png></a>)
 * with a localized HTML/CSS card that pairs the shared text-free visual
 * (/blog/_shared/cta/jazzify-cta-shared-notext.webp) with localized copy.
 *
 * Runs after `astro build` for every blog locale, so Markdown files (including ones
 * being translated) are left untouched. The <a> keeps class "blog-cta", href
 * (UTM parameters) and all data-* attributes so CTA analytics keep working.
 */
import {
  BLOG_CTA_SHARED_ASSET,
  BLOG_CTA_SHARED_ASSET_PATH,
  getBlogCtaCopy,
  resolveBlogCtaVariant,
} from '../i18n/blogCtaCopy.mjs';

const escapeHtml = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const classList = (node) => {
  const cls = node?.properties?.className;
  if (Array.isArray(cls)) return cls.map(String);
  if (typeof cls === 'string') return cls.split(/\s+/);
  return [];
};

const isCtaAnchor = (node) =>
  node?.type === 'element' && node.tagName === 'a' && classList(node).includes('blog-cta');

const RAW_CTA_RE = /<a\b[^>]*\bclass="[^"]*\bblog-cta\b[^"]*"[^>]*>[\s\S]*?<\/a>/g;

const attr = (tag, name) => {
  const match = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return match ? match[1] : null;
};

export const renderBlogCtaCardHtml = ({ href, position, slug, category, locale, variant }) => {
  const copy = getBlogCtaCopy(locale);
  const isCampaign = variant === 'campaign';
  const offer = isCampaign ? copy.campaignOffer : copy.evergreenOffer;
  const aria = `${copy.button} — ${copy.headline}`;
  const pos = position === 'bottom' ? 'bottom' : 'top';

  const dataAttrs = [
    `data-blog-cta="${pos}"`,
    slug ? `data-article-slug="${escapeHtml(slug)}"` : '',
    category ? `data-article-category="${escapeHtml(category)}"` : '',
    `data-cta-asset="${BLOG_CTA_SHARED_ASSET}"`,
    `data-cta-variant="${variant}"`,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    `<a class="blog-cta blog-cta-card blog-cta-card--${pos}" href="${escapeHtml(href)}" aria-label="${escapeHtml(aria)}" ${dataAttrs}>` +
    `<span class="blog-cta-card__body">` +
    `<span class="blog-cta-card__eyebrow">${escapeHtml(copy.eyebrow)}</span>` +
    `<span class="blog-cta-card__headline">${escapeHtml(copy.headline)}</span>` +
    `<span class="blog-cta-card__lead">${escapeHtml(copy.lead)}</span>` +
    `<span class="blog-cta-card__offer"><span class="blog-cta-card__offer-main">${escapeHtml(offer)}</span>` +
    (isCampaign ? `<span class="blog-cta-card__deadline">${escapeHtml(copy.campaignDeadline)}</span>` : '') +
    `</span>` +
    `<span class="blog-cta-card__button"><span class="blog-cta-card__button-icon" aria-hidden="true">→</span>${escapeHtml(copy.button)}</span>` +
    (isCampaign ? `<span class="blog-cta-card__note">${escapeHtml(copy.webOnlyNote)}</span>` : '') +
    `</span>` +
    `<span class="blog-cta-card__visual" aria-hidden="true"><img src="${BLOG_CTA_SHARED_ASSET_PATH}" alt="" width="1280" height="720" loading="lazy" decoding="async"></span>` +
    `</a>`
  );
};

const cardFromRawAnchor = (anchorHtml, locale, variant) => {
  const openTag = anchorHtml.slice(0, anchorHtml.indexOf('>') + 1);
  const href = attr(openTag, 'href') ?? '#';
  const position = attr(openTag, 'data-blog-cta') ?? 'top';
  const slug = attr(openTag, 'data-article-slug');
  const category = attr(openTag, 'data-article-category');
  // Attribute values in Markdown are already HTML-escaped; decode the few entities we re-escape.
  const decode = (v) => (v == null ? v : v.replaceAll('&amp;', '&'));
  return renderBlogCtaCardHtml({
    href: decode(href),
    position,
    slug: decode(slug),
    category: decode(category),
    locale,
    variant,
  });
};

const cardFromElement = (node, locale, variant) => {
  const props = node.properties ?? {};
  return renderBlogCtaCardHtml({
    href: typeof props.href === 'string' ? props.href : '#',
    position: props.dataBlogCta ?? 'top',
    slug: props.dataArticleSlug ?? null,
    category: props.dataArticleCategory ?? null,
    locale,
    variant,
  });
};

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const collectHtmlFiles = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) collectHtmlFiles(full, out);
    else if (name.endsWith('.html')) out.push(full);
  }
  return out;
};

/** Replace every legacy PNG CTA anchor in an HTML string. Returns [html, replacedCount]. */
export const replaceBlogCtaAnchors = (html, locale, variant) => {
  let count = 0;
  const next = html.replace(RAW_CTA_RE, (anchor) => {
    if (anchor.includes('blog-cta-card')) return anchor;
    count += 1;
    return cardFromRawAnchor(anchor, locale, variant);
  });
  return [next, count];
};

export function blogCtaCardIntegration(options = {}) {
  const locale = options.locale || process.env.BLOG_LOCALE || 'en';
  return {
    name: 'jazzify-blog-cta-card',
    hooks: {
      'astro:build:done': ({ dir, logger }) => {
        const variant = options.variant || resolveBlogCtaVariant();
        const outDir = fileURLToPath(dir);
        let pages = 0;
        let replaced = 0;
        for (const file of collectHtmlFiles(outDir)) {
          const html = readFileSync(file, 'utf8');
          if (!html.includes('blog-cta')) continue;
          const [next, count] = replaceBlogCtaAnchors(html, locale, variant);
          if (count > 0) {
            writeFileSync(file, next);
            pages += 1;
            replaced += count;
          }
        }
        logger.info(
          `Localized CTA cards (${locale}, ${variant}): replaced ${replaced} PNG banner(s) in ${pages} page(s).`,
        );
      },
    },
  };
}
