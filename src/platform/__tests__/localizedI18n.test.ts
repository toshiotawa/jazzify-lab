import { describe, expect, it } from 'vitest';
import { parseLocalizedI18nMap } from '@/platform/localizedI18n';

describe('parseLocalizedI18nMap', () => {
  it('returns null for nullish, non-object, array, or empty objects', () => {
    expect(parseLocalizedI18nMap(null)).toBeNull();
    expect(parseLocalizedI18nMap(undefined)).toBeNull();
    expect(parseLocalizedI18nMap('text')).toBeNull();
    expect(parseLocalizedI18nMap(['de'])).toBeNull();
    expect(parseLocalizedI18nMap({})).toBeNull();
  });

  it('keeps supported locale entries with string or null values and strips invalid entries', () => {
    const parsed = parseLocalizedI18nMap({
      de: { title: 'Titel', description: null, count: 42 },
      fr: { title: 'Titre', nested: { bad: true } },
      pt: { title: 'Unsupported' },
      es: 'not-an-object',
    });

    expect(parsed).toEqual({
      de: { title: 'Titel', description: null },
      fr: { title: 'Titre' },
    });
  });

  it('returns null when supported locale entries contain no valid fields', () => {
    expect(parseLocalizedI18nMap({ de: { bad: 123 }, fr: {} })).toBeNull();
  });
});
