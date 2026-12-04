import { useEffect } from 'react';
import { getLandingCopy, resolveLandingInJapan, type LandingCopyOptions } from '@/components/landing/landingCopy';
import { getWindow } from '@/platform';
import { useGeoStore } from '@/stores/geoStore';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';

type LandingCopy = ReturnType<typeof getLandingCopy>;

const readHostname = (): string => {
  try {
    return getWindow().location.hostname;
  } catch {
    return '';
  }
};

export const useLandingCopy = (): { copy: LandingCopy; isEnglish: boolean; inJapan: boolean } => {
  const geoCountry = useGeoStore((state) => state.country);
  const ensureCountry = useGeoStore((state) => state.ensureCountry);
  useEffect(() => {
    void ensureCountry();
  }, [ensureCountry]);

  const isEnglish = shouldUseEnglishCopy();
  const inJapan = resolveLandingInJapan(geoCountry, readHostname());
  const options: LandingCopyOptions = { inJapan };
  return { copy: getLandingCopy(isEnglish, options), isEnglish, inJapan };
};
