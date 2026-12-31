import { isNonJapaneseLocale } from '@/i18n/locales';
import {
  isWebCheckoutSupportedCountry,
  normalizeIsoCountryCode,
} from '@/utils/managedPaymentsCountries';

export type BillingCurrency = 'JPY' | 'USD';

const JAPAN_COUNTRY_CODES = new Set(['JP', 'JPN', 'JAPAN']);

const isJapanCountryCode = (country: string | null | undefined): boolean | null => {
  const normalized = country?.trim().toUpperCase();
  if (!normalized) return null;
  return JAPAN_COUNTRY_CODES.has(normalized);
};

interface JapanStripeEligibilityInput {
  country?: string | null;
  geoCountry?: string | null;
  billing_currency?: string | null;
  preferred_locale?: string | null;
  isEnglishCopy?: boolean;
}

export function isStripePremiumCheckoutEnabled(
  flagValue: string | undefined = import.meta.env.VITE_ENABLE_STRIPE_PREMIUM_CHECKOUT,
): boolean {
  return flagValue === 'true';
}

export function isStripeGlobalPremiumCheckoutEnabled(
  flagValue: string | undefined = import.meta.env.VITE_ENABLE_STRIPE_GLOBAL_PREMIUM_CHECKOUT,
): boolean {
  return flagValue === 'true';
}

export interface StripePremiumCheckoutEligibilityInput extends JapanStripeEligibilityInput {
  isEnglishCopy: boolean;
  billingCurrency: BillingCurrency;
  isIOSWebView?: boolean;
}

export function shouldUseStripePremiumWebCheckout(
  input: StripePremiumCheckoutEligibilityInput,
): boolean {
  if (input.isIOSWebView === true) return false;

  if (
    isStripePremiumCheckoutEnabled() &&
    input.billingCurrency === 'JPY' &&
    isJapanStripeEligible({
      country: input.country,
      geoCountry: input.geoCountry,
      billing_currency: input.billing_currency,
      preferred_locale: input.preferred_locale,
      isEnglishCopy: input.isEnglishCopy,
    })
  ) {
    return true;
  }

  if (
    isStripeGlobalPremiumCheckoutEnabled() &&
    input.billingCurrency === 'USD' &&
    !isJapanStripeEligible({
      country: input.country,
      geoCountry: input.geoCountry,
      billing_currency: input.billing_currency,
      preferred_locale: input.preferred_locale,
      isEnglishCopy: input.isEnglishCopy,
    })
  ) {
    return true;
  }

  return false;
}

export function isJapanLibraryOnlyBlocked(input: JapanStripeEligibilityInput): boolean {
  if (isJapanCountryCode(input.country) === true) return true;
  if (isJapanCountryCode(input.geoCountry) === true) return true;
  return isJapanStripeEligible(input);
}

export function isJapanStripeEligible(profile: JapanStripeEligibilityInput): boolean {
  if (profile.billing_currency === 'USD') return false;

  const profileCountryIsJapan = isJapanCountryCode(profile.country);
  if (profileCountryIsJapan === false) return false;

  const geoCountryIsJapan =
    profileCountryIsJapan === null ? isJapanCountryCode(profile.geoCountry) : null;
  if (geoCountryIsJapan === false) return false;

  // Explicitly synced Japan + JPY accounts use JPY Stripe even when UI language is English.
  if (profileCountryIsJapan === true && profile.billing_currency === 'JPY') {
    return true;
  }

  if (profile.isEnglishCopy === true) return false;
  if (isNonJapaneseLocale(profile.preferred_locale)) return false;

  return (
    profileCountryIsJapan === true ||
    geoCountryIsJapan === true ||
    profile.billing_currency === 'JPY' ||
    profile.preferred_locale === 'ja'
  );
}

export function resolveDisplayBillingCurrency(options: {
  profileBillingCurrency?: BillingCurrency | null;
  isEnglishCopy: boolean;
}): BillingCurrency {
  if (options.profileBillingCurrency === 'USD' || options.profileBillingCurrency === 'JPY') {
    return options.profileBillingCurrency;
  }
  return options.isEnglishCopy ? 'USD' : 'JPY';
}

export function resolveEffectiveBillingCountry(
  geoCountry: string | null | undefined,
  profileCountry: string | null | undefined,
): string | null {
  return normalizeIsoCountryCode(geoCountry) ?? normalizeIsoCountryCode(profileCountry);
}

export function isWebCheckoutBlockedByTaxRegion(
  geoCountry: string | null | undefined,
  profileCountry: string | null | undefined,
): boolean {
  const geo = normalizeIsoCountryCode(geoCountry);
  if (geo) {
    return !isWebCheckoutSupportedCountry(geo);
  }
  const profileCode = normalizeIsoCountryCode(profileCountry);
  if (profileCode) {
    return !isWebCheckoutSupportedCountry(profileCode);
  }
  return false;
}

export function hasBillingRegionMismatch(input: {
  country?: string | null;
  billing_currency?: string | null;
  geoCountry?: string | null;
}): boolean {
  const geo = normalizeIsoCountryCode(input.geoCountry);
  if (!geo) return false;

  const expectedCurrency: BillingCurrency = geo === 'JP' ? 'JPY' : 'USD';
  const profileCountry = normalizeIsoCountryCode(input.country);

  if (profileCountry === null) return true;
  if ((geo === 'JP') !== (profileCountry === 'JP')) return true;
  if (input.billing_currency !== expectedCurrency) return true;
  if (
    profileCountry !== 'JP' &&
    !isWebCheckoutSupportedCountry(profileCountry) &&
    isWebCheckoutSupportedCountry(geo)
  ) {
    return true;
  }
  return false;
}
