import cards from '../../social-cards.json';
import {
  LOCALE_CONFIGS,
  PUBLISHED_LOCALES,
  X_DEFAULT_LOCALE,
  resolveLocaleFromOrigin,
  type AppLocale,
} from '@/i18n/locales';

export const JA_SITE_ORIGIN = LOCALE_CONFIGS.ja.origin;
export const EN_SITE_ORIGIN = LOCALE_CONFIGS.en.origin;
export const X_DEFAULT_SITE_ORIGIN = LOCALE_CONFIGS[X_DEFAULT_LOCALE].origin;

export interface PublicPageSeoMeta {
  title: string;
  description: string;
}

export interface HreflangAlternate {
  hrefLang: AppLocale | 'x-default';
  href: string;
}

export interface PublicPageSeoUrls {
  canonical: string;
  jaUrl: string;
  enUrl: string;
  xDefaultUrl: string;
  alternates: readonly HreflangAlternate[];
  ogLocale: string;
  ogLocaleAlternate: string;
  ogLocaleAlternates: readonly string[];
  ogImage: string;
  ogImageAlt: string;
  landingCard?: PublicPageSeoMeta;
}

const normalizePathname = (pathname: string): string => {
  if (!pathname || pathname === '/') {
    return '/';
  }
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
};

const getCardForLocale = (locale: AppLocale): { title: string; description: string; image: string; alt: string } => {
  if (locale === 'ja') {
    return cards.ja;
  }
  if (locale === 'de') {
    return cards.de;
  }
  return cards.en;
};

export const buildPublicPageSeoUrls = (
  pathname: string,
  siteOrigin: string,
): PublicPageSeoUrls => {
  const normalizedPath = normalizePathname(pathname);
  const resolvedLocale = resolveLocaleFromOrigin(siteOrigin) ?? 'ja';
  const localeConfig = LOCALE_CONFIGS[resolvedLocale];
  const card = getCardForLocale(resolvedLocale);
  const jaUrl = `${JA_SITE_ORIGIN}${normalizedPath}`;
  const enUrl = `${EN_SITE_ORIGIN}${normalizedPath}`;
  const xDefaultUrl = `${X_DEFAULT_SITE_ORIGIN}${normalizedPath}`;

  const alternates: HreflangAlternate[] = [
    ...PUBLISHED_LOCALES.map((locale) => ({
      hrefLang: locale,
      href: `${LOCALE_CONFIGS[locale].origin}${normalizedPath}`,
    })),
    {
      hrefLang: 'x-default',
      href: xDefaultUrl,
    },
  ];

  const ogLocaleAlternates = PUBLISHED_LOCALES
    .filter((locale) => locale !== resolvedLocale)
    .map((locale) => LOCALE_CONFIGS[locale].ogLocale);

  return {
    canonical: `${localeConfig.origin}${normalizedPath}`,
    jaUrl,
    enUrl,
    xDefaultUrl,
    alternates,
    ogLocale: localeConfig.ogLocale,
    ogLocaleAlternate: ogLocaleAlternates[0] ?? LOCALE_CONFIGS.en.ogLocale,
    ogLocaleAlternates,
    ogImage: card.image,
    ogImageAlt: card.alt,
    landingCard: normalizedPath === '/' ? card : undefined,
  };
};
