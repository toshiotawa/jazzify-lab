import {
  LOCALE_CONFIGS,
  normalizeAppLocale,
  resolveSubdomainAppLocale,
  type AppLocale,
} from '@/i18n/locales';
import { isLandingPath, shouldRedirectLegacyAppHash } from '@/utils/appPaths';
import { detectBrowserLocale } from '@/utils/globalAudience';

export const LP_LOCALE_MANUAL_COOKIE = 'jazzify_lp_locale_manual';
const GLOBAL_LANG_PARAM = 'lang';
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

const resolveQueryLocale = (search: string): AppLocale | null => {
  if (!search) return null;
  const normalizedSearch = search.startsWith('?') ? search.slice(1) : search;
  if (!normalizedSearch) return null;
  const params = new URLSearchParams(normalizedSearch);
  return normalizeAppLocale(params.get(GLOBAL_LANG_PARAM));
};

const resolveHashLocale = (hash: string): AppLocale | null => {
  if (!hash) return null;
  const queryIndex = hash.indexOf('?');
  if (queryIndex === -1) return null;
  return resolveQueryLocale(hash.slice(queryIndex + 1));
};

/** `?lang=` / hash 内 `lang` のみ（サブドメイン由来は含めない）。 */
export const resolveExplicitUrlLocaleOverride = (search: string, hash: string): AppLocale | null => {
  const queryLocale = resolveQueryLocale(search);
  if (queryLocale) return queryLocale;
  return resolveHashLocale(hash);
};

export const hasAdLocaleRedirectSignal = (search: string): boolean => {
  const normalizedSearch = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(normalizedSearch);
  const hasValue = (key: string): boolean => {
    const value = params.get(key)?.trim();
    return Boolean(value && value.length > 0);
  };
  return (
    hasValue('utm_source')
    || hasValue('campaign_id')
    || hasValue('fbclid')
    || hasValue('gclid')
  );
};

export const isLikelySearchCrawler = (userAgent: string): boolean => {
  const ua = userAgent.toLowerCase();
  return /googlebot|bingbot|slurp|duckduckbot|baiduspider|yandexbot|applebot|facebookexternalhit|twitterbot|linkedinbot|embedly|outbrain|pinterest|slackbot|whatsapp|telegrambot|ia_archiver|semrushbot|ahrefsbot|mj12bot|dotbot|petalbot|bytespider/.test(ua);
};

export const hasAuthOrCheckoutReturnParams = (search: string, hash: string): boolean => {
  const normalizedSearch = search.startsWith('?') ? search.slice(1) : search;
  const searchParams = new URLSearchParams(normalizedSearch);
  if (searchParams.has('access_token') || searchParams.has('session_id')) {
    return true;
  }

  const hashBody = hash.startsWith('#') ? hash.slice(1) : hash;
  if (
    hashBody.includes('access_token=')
    || hashBody.includes('session_id=')
    || hashBody.includes('type=magiclink')
    || hashBody.includes('type=recovery')
  ) {
    return true;
  }

  const queryIndex = hash.indexOf('?');
  if (queryIndex >= 0) {
    const hashParams = new URLSearchParams(hash.slice(queryIndex + 1));
    if (hashParams.has('access_token') || hashParams.has('session_id')) {
      return true;
    }
  }

  return false;
};

export const readLpLocaleManualCookie = (): boolean => {
  if (typeof document === 'undefined') {
    return false;
  }
  return document.cookie.split(';').some((part) => {
    const trimmed = part.trim();
    if (!trimmed.startsWith(`${LP_LOCALE_MANUAL_COOKIE}=`)) {
      return false;
    }
    const value = trimmed.slice(LP_LOCALE_MANUAL_COOKIE.length + 1);
    return value.length > 0 && value !== '0';
  });
};

export const persistLpLocaleManualSelection = (hostname: string): void => {
  if (typeof document === 'undefined') {
    return;
  }
  const normalizedHost = hostname.trim().toLowerCase();
  const domainAttribute = normalizedHost.endsWith('.jazzify.jp') || normalizedHost === 'jazzify.jp'
    ? '; Domain=.jazzify.jp'
    : '';
  document.cookie = `${LP_LOCALE_MANUAL_COOKIE}=1; Max-Age=${COOKIE_MAX_AGE_SECONDS}; Path=/${domainAttribute}; SameSite=Lax`;
};

const mergeLangParamForLocale = (search: string, locale: AppLocale): string => {
  const normalizedSearch = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(normalizedSearch);
  if (locale === 'ja' || locale === 'en') {
    params.set(GLOBAL_LANG_PARAM, locale);
  } else {
    params.delete(GLOBAL_LANG_PARAM);
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
};

export const buildLocaleSwitcherHref = (
  targetLocale: AppLocale,
  pathname: string,
  search: string,
): string => {
  const origin = LOCALE_CONFIGS[targetLocale].origin;
  const mergedSearch = mergeLangParamForLocale(search, targetLocale);
  const safePath = pathname || '/';
  return `${origin}${safePath}${mergedSearch}`;
};

export const buildLpLocaleRedirectUrl = (
  browserLocale: AppLocale,
  pathname: string,
  search: string,
  hash: string,
): string => {
  const origin = LOCALE_CONFIGS[browserLocale].origin;
  const safePath = pathname || '/';
  const finalSearch = browserLocale === 'ja'
    ? mergeLangParamForLocale(search, 'ja')
    : (search.startsWith('?') ? search : search ? `?${search}` : '');
  return `${origin}${safePath}${finalSearch}${hash}`;
};

export interface LpLocaleRedirectContext {
  hostname: string;
  pathname: string;
  search: string;
  hash: string;
  userAgent: string;
  explicitUrlLocale: AppLocale | null;
  browserLocale: AppLocale;
  manualLocaleCookie: boolean;
}

export const shouldRedirectEnLpByBrowserLocale = (ctx: LpLocaleRedirectContext): AppLocale | null => {
  const subdomainLocale = resolveSubdomainAppLocale(ctx.hostname);
  if (subdomainLocale !== 'en') {
    return null;
  }

  if (!isLandingPath(ctx.pathname)) {
    return null;
  }

  if (!hasAdLocaleRedirectSignal(ctx.search)) {
    return null;
  }

  if (ctx.explicitUrlLocale) {
    return null;
  }

  if (ctx.manualLocaleCookie) {
    return null;
  }

  if (isLikelySearchCrawler(ctx.userAgent)) {
    return null;
  }

  if (shouldRedirectLegacyAppHash(ctx.pathname, ctx.hash)) {
    return null;
  }

  if (hasAuthOrCheckoutReturnParams(ctx.search, ctx.hash)) {
    return null;
  }

  if (ctx.browserLocale === 'en') {
    return null;
  }

  return ctx.browserLocale;
};

export const tryEnLpLocaleRedirect = (): boolean => {
  if (typeof window === 'undefined') {
    return false;
  }

  const { hostname, pathname, search, hash } = window.location;
  const browserLocale = detectBrowserLocale();
  const target = shouldRedirectEnLpByBrowserLocale({
    hostname,
    pathname,
    search,
    hash,
    userAgent: navigator.userAgent,
    explicitUrlLocale: resolveExplicitUrlLocaleOverride(search, hash),
    browserLocale,
    manualLocaleCookie: readLpLocaleManualCookie(),
  });

  if (!target) {
    return false;
  }

  const url = buildLpLocaleRedirectUrl(target, pathname, search, hash);
  window.location.replace(url);
  return true;
};
