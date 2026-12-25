import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import cards from '../../../social-cards.json';
import { BLOG_LOCALE_CONFIGS, I18N_BLOG_LOCALES, getBlogLocaleConfig } from '../i18n/blogLocales.mjs';

export const ACTIVE_BLOG_LOCALE = process.env.BLOG_LOCALE || 'en';
export const ACTIVE_BLOG_CONFIG = getBlogLocaleConfig(ACTIVE_BLOG_LOCALE);

export const CATEGORY_LABELS = ACTIVE_BLOG_CONFIG.categories;

export const CATEGORIES = [
  { slug: 'album-guides', label: CATEGORY_LABELS['album-guides'] },
  { slug: 'artists-listening', label: CATEGORY_LABELS['artists-listening'] },
  { slug: 'practice-guides', label: CATEGORY_LABELS['practice-guides'] },
  { slug: 'theory-voicings', label: CATEGORY_LABELS['theory-voicings'] },
  { slug: 'gear-setup', label: CATEGORY_LABELS['gear-setup'] },
] as const;

export type BlogCategory = (typeof CATEGORIES)[number]['slug'];

export const BLOG_PATH = '/blog/';
export const BLOG_ORIGIN = ACTIVE_BLOG_CONFIG.origin;

const resolvedCard =
  ACTIVE_BLOG_LOCALE in cards
    ? cards[ACTIVE_BLOG_LOCALE as keyof typeof cards]
    : cards.en;

export const DEFAULT_OG_IMAGE = resolvedCard.image;
export const DEFAULT_OG_ALT = resolvedCard.alt;

export const articlePath = (slug: string): string => `${BLOG_PATH}${slug}/`;
export const categoryPath = (category: BlogCategory): string =>
  `${BLOG_PATH}category/${category}/`;

export interface BlogHreflangAlternate {
  hreflang: string;
  href: string;
}

const resolveBlogI18nDir = (locale: string): string => {
  const fallback = resolve(process.cwd(), 'src/data/blog-i18n', locale);
  const candidates = [
    fallback,
    resolve(process.cwd(), 'en-blog/src/data/blog-i18n', locale),
    resolve(import.meta.dirname, `../data/blog-i18n/${locale}`),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? fallback;
};

const availableI18nLocales = I18N_BLOG_LOCALES.filter((locale) => {
  const dir = resolveBlogI18nDir(locale);
  return existsSync(dir) && readdirSync(dir).some((name) => name.endsWith('.md'));
});

export const getBlogAlternates = (subPath: string): BlogHreflangAlternate[] => {
  const normalized = subPath.startsWith('/') ? subPath : `/${subPath}`;
  const locales = ['en', ...availableI18nLocales];
  const alternates: BlogHreflangAlternate[] = locales.map((locale) => {
    const cfg = BLOG_LOCALE_CONFIGS[locale as keyof typeof BLOG_LOCALE_CONFIGS];
    return {
      hreflang: cfg.bcp47,
      href: `${cfg.origin}${normalized}`,
    };
  });
  alternates.push({
    hreflang: 'x-default',
    href: `${BLOG_LOCALE_CONFIGS.en.origin}${normalized}`,
  });
  return alternates;
};
