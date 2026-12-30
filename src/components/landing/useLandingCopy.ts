import { useEffect } from 'react';
import { getLandingCopy, resolveLandingInJapan, type LandingCopyOptions } from '@/components/landing/landingCopy';
import type { AppLocale } from '@/i18n/locales';
import { getWindow } from '@/platform';
import { useGeoStore } from '@/stores/geoStore';
import { isWebCheckoutBlockedByTaxRegion } from '@/utils/billingCurrency';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';

type LandingCopy = ReturnType<typeof getLandingCopy>;

const readHostname = (): string => {
  try {
    return getWindow().location.hostname;
  } catch {
    return '';
  }
};

export const useLandingCopy = (): {
  copy: LandingCopy;
  locale: AppLocale;
  isEnglish: boolean;
  inJapan: boolean;
  isTaxUnsupportedRegion: boolean;
} => {
  const geoCountry = useGeoStore((state) => state.country);
  const ensureCountry = useGeoStore((state) => state.ensureCountry);
  useEffect(() => {
    void ensureCountry();
  }, [ensureCountry]);

  const locale = resolveAudienceLocale();
  const isEnglish = shouldUseEnglishCopy();
  const inJapan = resolveLandingInJapan(geoCountry, readHostname());
  const isTaxUnsupportedRegion = isWebCheckoutBlockedByTaxRegion(geoCountry, null);
  const options: LandingCopyOptions = { inJapan, locale, geoCountry };
  return {
    copy: getLandingCopy(isEnglish, options),
    locale,
    isEnglish,
    inJapan,
    isTaxUnsupportedRegion,
  };
};
