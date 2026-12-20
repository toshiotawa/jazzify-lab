import { resolveLandingInJapan } from '@/components/landing/landingCopy';
import { getWindow } from '@/platform';
import { isJapanResidentCountry } from '@/utils/coachingAccess';

/**
 * コーチング文言で「講師 / instructor」を出してよい地域（日本）かどうか。
 * LP（landingCopy.ts）と同じく言語ではなく居住地で決める。
 * プロフィールの国 → geo の国 → 公開ホスト の順で判定する。
 */
export const resolveCoachingCopyInJapan = (
  profileCountry: string | null | undefined,
  geoCountry: string | null | undefined,
  hostname: string,
): boolean => {
  const profile = profileCountry?.trim() ?? '';
  if (profile !== '') {
    return isJapanResidentCountry(profile);
  }
  return resolveLandingInJapan(geoCountry, hostname);
};

export const readCoachingCopyHostname = (): string => {
  try {
    return getWindow().location.hostname;
  } catch {
    return '';
  }
};
