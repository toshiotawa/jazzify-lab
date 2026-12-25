import { LOCALE_CONFIGS, SUPPORTED_LOCALES } from '../../../src/i18n/locales';

type HeadersLike = Record<string, string | undefined>;

const ALLOWED_SITE_ORIGINS: ReadonlySet<string> = new Set([
  ...SUPPORTED_LOCALES.map((locale) => LOCALE_CONFIGS[locale].origin),
  'https://www.jazzify.jp',
]);

const ensureAbsoluteUrl = (value: string | undefined | null): string | null => {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed.replace(/^\/+/, '')}`;

  try {
    const url = new URL(candidate);
    return url.origin;
  } catch {
    return null;
  }
};

const getHeader = (headers: HeadersLike, key: string): string | undefined => {
  const lowerKey = key.toLowerCase();
  const upperKey = lowerKey.toUpperCase();
  return headers[lowerKey] ?? headers[upperKey] ?? headers[key];
};

const resolveOriginFromHeaders = (headers: HeadersLike): string | null => {
  const originHeader = getHeader(headers, 'origin') ?? getHeader(headers, 'referer');
  const originFromHeaders = ensureAbsoluteUrl(originHeader);
  if (originFromHeaders) {
    return originFromHeaders;
  }

  const proto = getHeader(headers, 'x-forwarded-proto') ?? 'https';
  const hostHeader = getHeader(headers, 'x-forwarded-host') ?? getHeader(headers, 'host');
  if (hostHeader) {
    const candidateHost = /^https?:\/\//i.test(hostHeader)
      ? hostHeader
      : `${proto}://${hostHeader}`;
    return ensureAbsoluteUrl(candidateHost);
  }

  return null;
};

/**
 * Resolve the site origin for checkout / billing portal return URLs.
 * Allowlisted locale subdomains from request headers take priority over `process.env.URL`
 * so users checking out from `de.jazzify.jp` return to `de.jazzify.jp` instead of `jazzify.jp`.
 */
export const resolveSiteUrl = (headers: HeadersLike): string | null => {
  const headerOrigin = resolveOriginFromHeaders(headers);
  if (headerOrigin && ALLOWED_SITE_ORIGINS.has(headerOrigin)) {
    return headerOrigin;
  }

  const envCandidates = [
    process.env.SITE_URL,
    process.env.URL,
    process.env.DEPLOY_URL,
  ];

  for (const candidate of envCandidates) {
    const normalized = ensureAbsoluteUrl(candidate);
    if (normalized) {
      return normalized;
    }
  }

  return headerOrigin;
};
