import { SUPPORTED_LOCALES, type LocalizedI18nMap } from '@/i18n/locales';

const isPlainObject = (value: unknown): value is object =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Safely normalizes a Supabase `i18n` jsonb column into a `LocalizedI18nMap`.
 * Returns `null` when empty, nullish, or malformed so callers avoid `as` casts.
 */
export const parseLocalizedI18nMap = (value: unknown): LocalizedI18nMap | null => {
  if (!isPlainObject(value) || Object.keys(value).length === 0) {
    return null;
  }

  const result: LocalizedI18nMap = {};
  let hasLocale = false;

  for (const locale of SUPPORTED_LOCALES) {
    const rawEntry: unknown = Reflect.get(value, locale);
    if (!isPlainObject(rawEntry)) {
      continue;
    }

    const entry: Record<string, string | null | undefined> = {};
    let hasField = false;
    for (const [key, fieldValue] of Object.entries(rawEntry)) {
      if (typeof fieldValue === 'string' || fieldValue === null) {
        entry[key] = fieldValue;
        hasField = true;
      }
    }

    if (hasField) {
      result[locale] = entry;
      hasLocale = true;
    }
  }

  return hasLocale ? result : null;
};
