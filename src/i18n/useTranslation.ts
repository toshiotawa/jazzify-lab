import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  getI18nVersion,
  loadI18nNamespace,
  subscribeI18n,
  translate,
  type I18nNamespace,
} from '@/i18n';
import type { AppLocale } from '@/i18n/locales';

export const useTranslation = (
  locale: AppLocale,
  namespace: I18nNamespace = 'common',
): {
  locale: AppLocale;
  t: (key: string, params?: Readonly<Record<string, string | number>>) => string;
} => {
  const version = useSyncExternalStore(subscribeI18n, getI18nVersion, getI18nVersion);

  useEffect(() => {
    void loadI18nNamespace(locale, namespace);
  }, [locale, namespace]);

  const t = useCallback(
    (key: string, params?: Readonly<Record<string, string | number>>) => {
      void version;
      return translate(locale, namespace, key, params);
    },
    [locale, namespace, version],
  );

  return { locale, t };
};
