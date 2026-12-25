import { getFallbackLocaleChain, type AppLocale } from '@/i18n/locales';
import jaCommon from '@/i18n/catalogs/ja/common.json';
import enCommon from '@/i18n/catalogs/en/common.json';
import jaBilling from '@/i18n/catalogs/ja/billing.json';
import enBilling from '@/i18n/catalogs/en/billing.json';
import jaDashboard from '@/i18n/catalogs/ja/dashboard.json';
import enDashboard from '@/i18n/catalogs/en/dashboard.json';
import jaSettings from '@/i18n/catalogs/ja/settings.json';
import enSettings from '@/i18n/catalogs/en/settings.json';
import jaAccount from '@/i18n/catalogs/ja/account.json';
import enAccount from '@/i18n/catalogs/en/account.json';
import jaCommunity from '@/i18n/catalogs/ja/community.json';
import enCommunity from '@/i18n/catalogs/en/community.json';
import jaLearning from '@/i18n/catalogs/ja/learning.json';
import enLearning from '@/i18n/catalogs/en/learning.json';
import jaCoaching from '@/i18n/catalogs/ja/coaching.json';
import enCoaching from '@/i18n/catalogs/en/coaching.json';
import jaGame from '@/i18n/catalogs/ja/game.json';
import enGame from '@/i18n/catalogs/en/game.json';

export type I18nNamespace =
  | 'common'
  | 'billing'
  | 'dashboard'
  | 'settings'
  | 'account'
  | 'community'
  | 'learning'
  | 'coaching'
  | 'game';

type CatalogMap = Readonly<Record<string, string>>;
type TranslationParams = Readonly<Record<string, string | number>>;

const staticCatalogs: Partial<Record<AppLocale, Partial<Record<I18nNamespace, CatalogMap>>>> = {
  ja: {
    common: jaCommon,
    billing: jaBilling,
    dashboard: jaDashboard,
    settings: jaSettings,
    account: jaAccount,
    community: jaCommunity,
    learning: jaLearning,
    coaching: jaCoaching,
    game: jaGame,
  },
  en: {
    common: enCommon,
    billing: enBilling,
    dashboard: enDashboard,
    settings: enSettings,
    account: enAccount,
    community: enCommunity,
    learning: enLearning,
    coaching: enCoaching,
    game: enGame,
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
  'de:dashboard': () => import('@/i18n/catalogs/de/dashboard.json'),
  'de:settings': () => import('@/i18n/catalogs/de/settings.json'),
  'de:account': () => import('@/i18n/catalogs/de/account.json'),
  'de:community': () => import('@/i18n/catalogs/de/community.json'),
  'de:learning': () => import('@/i18n/catalogs/de/learning.json'),
  'de:coaching': () => import('@/i18n/catalogs/de/coaching.json'),
  'de:game': () => import('@/i18n/catalogs/de/game.json'),
  'fr:common': () => import('@/i18n/catalogs/fr/common.json'),
  'fr:billing': () => import('@/i18n/catalogs/fr/billing.json'),
  'fr:dashboard': () => import('@/i18n/catalogs/fr/dashboard.json'),
  'fr:settings': () => import('@/i18n/catalogs/fr/settings.json'),
  'fr:account': () => import('@/i18n/catalogs/fr/account.json'),
  'fr:community': () => import('@/i18n/catalogs/fr/community.json'),
  'fr:learning': () => import('@/i18n/catalogs/fr/learning.json'),
  'fr:coaching': () => import('@/i18n/catalogs/fr/coaching.json'),
  'fr:game': () => import('@/i18n/catalogs/fr/game.json'),
  'ko:common': () => import('@/i18n/catalogs/ko/common.json'),
  'ko:billing': () => import('@/i18n/catalogs/ko/billing.json'),
  'ko:dashboard': () => import('@/i18n/catalogs/ko/dashboard.json'),
  'ko:settings': () => import('@/i18n/catalogs/ko/settings.json'),
  'ko:account': () => import('@/i18n/catalogs/ko/account.json'),
  'ko:community': () => import('@/i18n/catalogs/ko/community.json'),
  'ko:learning': () => import('@/i18n/catalogs/ko/learning.json'),
  'ko:coaching': () => import('@/i18n/catalogs/ko/coaching.json'),
  'ko:game': () => import('@/i18n/catalogs/ko/game.json'),
  'it:common': () => import('@/i18n/catalogs/it/common.json'),
  'it:billing': () => import('@/i18n/catalogs/it/billing.json'),
  'it:dashboard': () => import('@/i18n/catalogs/it/dashboard.json'),
  'it:settings': () => import('@/i18n/catalogs/it/settings.json'),
  'it:account': () => import('@/i18n/catalogs/it/account.json'),
  'it:community': () => import('@/i18n/catalogs/it/community.json'),
  'it:learning': () => import('@/i18n/catalogs/it/learning.json'),
  'it:coaching': () => import('@/i18n/catalogs/it/coaching.json'),
  'it:game': () => import('@/i18n/catalogs/it/game.json'),
  'zh-Hant:common': () => import('@/i18n/catalogs/zh-Hant/common.json'),
  'zh-Hant:billing': () => import('@/i18n/catalogs/zh-Hant/billing.json'),
  'zh-Hant:dashboard': () => import('@/i18n/catalogs/zh-Hant/dashboard.json'),
  'zh-Hant:settings': () => import('@/i18n/catalogs/zh-Hant/settings.json'),
  'zh-Hant:account': () => import('@/i18n/catalogs/zh-Hant/account.json'),
  'zh-Hant:community': () => import('@/i18n/catalogs/zh-Hant/community.json'),
  'zh-Hant:learning': () => import('@/i18n/catalogs/zh-Hant/learning.json'),
  'zh-Hant:coaching': () => import('@/i18n/catalogs/zh-Hant/coaching.json'),
  'zh-Hant:game': () => import('@/i18n/catalogs/zh-Hant/game.json'),
  'es:common': () => import('@/i18n/catalogs/es/common.json'),
  'es:billing': () => import('@/i18n/catalogs/es/billing.json'),
  'es:dashboard': () => import('@/i18n/catalogs/es/dashboard.json'),
  'es:settings': () => import('@/i18n/catalogs/es/settings.json'),
  'es:account': () => import('@/i18n/catalogs/es/account.json'),
  'es:community': () => import('@/i18n/catalogs/es/community.json'),
  'es:learning': () => import('@/i18n/catalogs/es/learning.json'),
  'es:coaching': () => import('@/i18n/catalogs/es/coaching.json'),
  'es:game': () => import('@/i18n/catalogs/es/game.json'),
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
