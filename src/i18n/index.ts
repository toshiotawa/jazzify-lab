import { getFallbackLocaleChain, type AppLocale } from '@/i18n/locales';
import jaCommon from '@/i18n/catalogs/ja/common.json';
import enCommon from '@/i18n/catalogs/en/common.json';
import jaBilling from '@/i18n/catalogs/ja/billing.json';
import enBilling from '@/i18n/catalogs/en/billing.json';

export type I18nNamespace = 'common' | 'billing';

type CatalogMap = Readonly<Record<string, string>>;
type TranslationParams = Readonly<Record<string, string | number>>;

const staticCatalogs: Partial<Record<AppLocale, Partial<Record<I18nNamespace, CatalogMap>>>> = {
  ja: {
    common: jaCommon,
    billing: jaBilling,
  },
  en: {
    common: enCommon,
    billing: enBilling,
  },
};

const dynamicCatalogCache = new Map<string, CatalogMap>();
const inflightLoads = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
let catalogVersion = 0;

const cacheKey = (locale: AppLocale, namespace: I18nNamespace): string => `${locale}:${namespace}`;

const notifyListeners = (): void => {
  catalogVersion += 1;
  for (const listener of listeners) {
    listener();
  }
};

export const subscribeI18n = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getI18nVersion = (): number => catalogVersion;

const dynamicImporters: Readonly<Record<string, () => Promise<{ default: CatalogMap }>>> = {
  'de:common': () => import('@/i18n/catalogs/de/common.json'),
  'de:billing': () => import('@/i18n/catalogs/de/billing.json'),
  'fr:common': () => import('@/i18n/catalogs/fr/common.json'),
  'fr:billing': () => import('@/i18n/catalogs/fr/billing.json'),
  'ko:common': () => import('@/i18n/catalogs/ko/common.json'),
  'ko:billing': () => import('@/i18n/catalogs/ko/billing.json'),
  'it:common': () => import('@/i18n/catalogs/it/common.json'),
  'it:billing': () => import('@/i18n/catalogs/it/billing.json'),
  'zh-Hant:common': () => import('@/i18n/catalogs/zh-Hant/common.json'),
  'zh-Hant:billing': () => import('@/i18n/catalogs/zh-Hant/billing.json'),
  'es:common': () => import('@/i18n/catalogs/es/common.json'),
  'es:billing': () => import('@/i18n/catalogs/es/billing.json'),
};

const getLoadedCatalog = (locale: AppLocale, namespace: I18nNamespace): CatalogMap | undefined =>
  staticCatalogs[locale]?.[namespace] ?? dynamicCatalogCache.get(cacheKey(locale, namespace));

/**
 * Load a locale/namespace catalog on demand when not bundled statically.
 * Returns immediately for statically bundled `ja`/`en` catalogs.
 */
export const loadI18nNamespace = async (
  locale: AppLocale,
  namespace: I18nNamespace,
): Promise<void> => {
  if (getLoadedCatalog(locale, namespace)) return;
  const key = cacheKey(locale, namespace);
  const importer = dynamicImporters[key];
  if (!importer) return;

  const existing = inflightLoads.get(key);
  if (existing) {
    await existing;
    return;
  }

  const promise = importer()
    .then((mod) => {
      dynamicCatalogCache.set(key, mod.default);
      notifyListeners();
    })
    .finally(() => {
      inflightLoads.delete(key);
    });
  inflightLoads.set(key, promise);
  await promise;
};

const interpolate = (template: string, params?: TranslationParams): string => {
  if (!params) return template;
  return template.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (match, name: string) => {
    if (!Object.prototype.hasOwnProperty.call(params, name)) {
      return match;
    }
    return String(params[name]);
  });
};

/**
 * Resolve a translation key using the fallback chain `locale -> en -> ja`.
 * Safe to call outside React and during initialization (never performs I/O).
 */
export const translate = (
  locale: AppLocale,
  namespace: I18nNamespace,
  key: string,
  params?: TranslationParams,
): string => {
  const chain = getFallbackLocaleChain(locale);
  for (const candidate of chain) {
    const catalog = getLoadedCatalog(candidate, namespace);
    if (catalog && Object.prototype.hasOwnProperty.call(catalog, key)) {
      return interpolate(catalog[key], params);
    }
  }
  return key;
};
