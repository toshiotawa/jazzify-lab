import type { AppLocale, LocalizedI18nMap } from '@/i18n/locales';
import { resolveLocalizedRecordField } from '@/i18n/locales';
import type { BadgeDefinition } from '@/utils/badgeDefinitions';

let overlayById: ReadonlyMap<string, LocalizedI18nMap | null> = new Map();

export const setBadgeI18nOverlay = (
  entries: ReadonlyMap<string, LocalizedI18nMap | null>,
): void => {
  overlayById = entries;
};

const badgeI18nForId = (badgeId: string): LocalizedI18nMap | null =>
  overlayById.get(badgeId) ?? null;

export const badgeDefinitionDisplayName = (
  badge: BadgeDefinition,
  locale: AppLocale,
): string =>
  resolveLocalizedRecordField(
    {
      name: badge.nameJa,
      name_en: badge.nameEn,
      i18n: badgeI18nForId(badge.id),
    },
    'name',
    locale,
  );

export const badgeDefinitionDisplayCondition = (
  badge: BadgeDefinition,
  locale: AppLocale,
): string =>
  resolveLocalizedRecordField(
    {
      condition_text: badge.conditionJa,
      condition_text_en: badge.conditionEn,
      i18n: badgeI18nForId(badge.id),
    },
    'condition_text',
    locale,
  );