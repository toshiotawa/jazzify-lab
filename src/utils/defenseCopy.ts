import { resolveLocalizedRecordField, type AppLocale, type LocalizedI18nMap } from '@/i18n/locales';

type DefenseStageTitleFields = {
  title: string;
  titleEn: string;
  i18n?: LocalizedI18nMap | null;
};

export const defenseStageDisplayTitle = (
  stage: DefenseStageTitleFields,
  locale: AppLocale,
): string => resolveLocalizedRecordField(
  {
    title: stage.title,
    title_en: stage.titleEn,
    i18n: stage.i18n,
  },
  'title',
  locale,
);