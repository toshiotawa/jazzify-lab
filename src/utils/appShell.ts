import type { AppLocale } from '@/i18n/locales';
import { STORAGE_KEY_GEO_COUNTRY, STORAGE_KEY_SIGNUP_COUNTRY } from '@/constants/storageKeys';
import { isJapanResidentCountry } from '@/utils/coachingAccess';
import { resolveAudienceLocale } from '@/utils/globalAudience';

export const LESSON_HOME_PATH = '/main/coaching';
export const LIBRARY_HOME_PATH = '/main/play/phrases';
export const ACCOUNT_HOME_PATH = '/main/account';

export interface AppShellInput {
  locale: AppLocale;
  inJapan: boolean | null;
  hasLessonAccess: boolean;
}

export const resolveInJapan = (country: string | null | undefined): boolean | null => {
  if (!country || !country.trim()) return null;
  return isJapanResidentCountry(country);
};

export const prefersLessonHome = ({ locale, inJapan }: Pick<AppShellInput, 'locale' | 'inJapan'>): boolean => {
  if (inJapan === false) return false;
  if (inJapan === true) return locale === 'ja';
  return locale === 'ja';
};

export const showsLessonTab = (input: AppShellInput): boolean =>
  prefersLessonHome(input) || input.hasLessonAccess;

export const appHomePath = (input: Pick<AppShellInput, 'locale' | 'inJapan'>): string =>
  prefersLessonHome(input) ? LESSON_HOME_PATH : LIBRARY_HOME_PATH;

const readStoredCountry = (): string | null => {
  try {
    return window.localStorage.getItem(STORAGE_KEY_SIGNUP_COUNTRY)
      ?? window.localStorage.getItem(STORAGE_KEY_GEO_COUNTRY);
  } catch {
    return null;
  }
};

export const resolveCurrentAppHomePath = (): string => {
  const locale = resolveAudienceLocale();
  return appHomePath({
    locale,
    inJapan: resolveInJapan(readStoredCountry()),
  });
};

export type AuthModalMode = 'login' | 'signup';

export const isGuestShellPath = (pathname: string): boolean => {
  const page = pathname.replace(/\/+$/, '');
  return page === LESSON_HOME_PATH || page === ACCOUNT_HOME_PATH;
};

export const guestAuthHref = (
  mode: AuthModalMode,
  homePath: string,
  redirect?: string | null,
): string => {
  const params = new URLSearchParams({ auth: mode });
  if (redirect) params.set('redirect', redirect);
  return `${homePath}?${params.toString()}`;
};

export const resolveCurrentGuestAuthHref = (
  mode: AuthModalMode,
  redirect?: string | null,
): string => guestAuthHref(mode, resolveCurrentAppHomePath(), redirect);
