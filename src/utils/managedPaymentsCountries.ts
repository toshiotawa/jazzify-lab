/**
 * Stripe Managed Payments indirect-tax coverage country list (ISO 3166-1 alpha-2).
 *
 * Reference: Stripe Managed Payments tax compliance documentation (80+ countries).
 * Japan (JP) is intentionally excluded from Managed Payments because domestic Japan
 * purchases are handled via standard JPY Stripe Checkout (`japan_jpy`).
 *
 * Countries not listed here (e.g. Brazil BR, Argentina AR, Chile CL, Colombia CO,
 * Peru PE, Uruguay UY, China CN, Russia RU) require merchant-side tax compliance
 * or are restricted, so Web Managed Payments checkout must be blocked.
 */
const STRIPE_MANAGED_PAYMENTS_TAX_SUPPORTED_COUNTRY_LIST = [
  // North America
  'CA',
  'US',
  // Latin America & Caribbean (tax-covered subset; BR/AR/etc. intentionally excluded)
  'BB',
  'BM',
  'KY',
  'MX',
  'VG',
  // Europe (EU 27 + covered non-EU European jurisdictions)
  'AL',
  'AT',
  'BE',
  'BG',
  'BY',
  'CH',
  'CY',
  'CZ',
  'DE',
  'DK',
  'EE',
  'ES',
  'FI',
  'FR',
  'GB',
  'GE',
  'GI',
  'GR',
  'HR',
  'HU',
  'IE',
  'IS',
  'IT',
  'LI',
  'LT',
  'LU',
  'LV',
  'MD',
  'MT',
  'NL',
  'NO',
  'PL',
  'PT',
  'RO',
  'RS',
  'SE',
  'SI',
  'SK',
  'TR',
  'UA',
  // Asia Pacific & Middle East
  'AE',
  'AM',
  'AU',
  'AZ',
  'BD',
  'BH',
  'BN',
  'HK',
  'ID',
  'IL',
  'IN',
  'KG',
  'KH',
  'KR',
  'KW',
  'KZ',
  'LA',
  'MO',
  'MY',
  'NP',
  'NZ',
  'OM',
  'PH',
  'QA',
  'SA',
  'SG',
  'TH',
  'TJ',
  'TW',
  'UZ',
  'VN',
  // Africa
  'CM',
  'EG',
  'GH',
  'KE',
  'NG',
  'UG',
  'ZA',
  'ZM',
  'ZW',
] as const;

const STRIPE_MANAGED_PAYMENTS_TAX_SUPPORTED_COUNTRIES: ReadonlySet<string> = new Set(
  STRIPE_MANAGED_PAYMENTS_TAX_SUPPORTED_COUNTRY_LIST,
);

const JAPAN_COUNTRY_ALIASES: ReadonlySet<string> = new Set(['JP', 'JPN', 'JAPAN']);

export interface ManagedPaymentsCountryEnvOverrides {
  STRIPE_MP_EXTRA_ALLOWED_COUNTRIES?: string;
  STRIPE_MP_EXTRA_BLOCKED_COUNTRIES?: string;
}

const parseCountryCodeCsv = (raw: string | undefined): Set<string> => {
  const result = new Set<string>();
  if (!raw) return result;
  for (const part of raw.split(',')) {
    const code = normalizeIsoCountryCode(part);
    if (code) result.add(code);
  }
  return result;
};

export const normalizeIsoCountryCode = (value: string | null | undefined): string | null => {
  if (!value) return null;
  const trimmed = value.trim().toUpperCase();
  if (!trimmed) return null;
  if (JAPAN_COUNTRY_ALIASES.has(trimmed)) return 'JP';
  return /^[A-Z]{2}$/.test(trimmed) ? trimmed : null;
};

export const isManagedPaymentsTaxSupportedCountry = (
  country: string | null | undefined,
  env?: ManagedPaymentsCountryEnvOverrides,
): boolean => {
  const code = normalizeIsoCountryCode(country);
  if (!code || code === 'JP') return false;

  const extraBlocked = parseCountryCodeCsv(env?.STRIPE_MP_EXTRA_BLOCKED_COUNTRIES);
  if (extraBlocked.has(code)) return false;

  const extraAllowed = parseCountryCodeCsv(env?.STRIPE_MP_EXTRA_ALLOWED_COUNTRIES);
  if (extraAllowed.has(code)) return true;

  return STRIPE_MANAGED_PAYMENTS_TAX_SUPPORTED_COUNTRIES.has(code);
};

export const isWebCheckoutSupportedCountry = (
  country: string | null | undefined,
  env?: ManagedPaymentsCountryEnvOverrides,
): boolean => {
  const code = normalizeIsoCountryCode(country);
  if (!code) return false;
  if (code === 'JP') return true;
  return isManagedPaymentsTaxSupportedCountry(code, env);
};

export const UNSUPPORTED_WEB_CHECKOUT_REGION_COPY = {
  messageJa:
    'お住まいの地域では現在 Web 版からの決済に対応していません（税務対応対象外地域）。iOS アプリ版（App Store）からのご契約をご利用ください。VPN をご利用の場合はオフにしてお試しください。',
  messageEn:
    'Web checkout is not currently available in your region due to local tax coverage limitations. Please subscribe through the Jazzify iOS app (App Store) instead. If you use a VPN, try turning it off.',
} as const;
