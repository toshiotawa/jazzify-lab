import {
  resolveLocalizedRecordField,
  type AppLocale,
  type LocalizedI18nMap,
} from '@/i18n/locales';

type TrainingLocalizedTitleFields = {
  titleJa: string;
  titleEn: string;
  i18n?: LocalizedI18nMap | null;
};

const resolveTrainingTitleField = (
  row: TrainingLocalizedTitleFields,
  locale: AppLocale,
): string => resolveLocalizedRecordField(
  {
    title: row.titleJa,
    title_en: row.titleEn,
    i18n: row.i18n,
  },
  'title',
  locale,
);

export const trainingDisplayTitle = (
  row: TrainingLocalizedTitleFields,
  locale: AppLocale,
): string => resolveTrainingTitleField(row, locale);

export const trainingCategoryDisplayTitle = trainingDisplayTitle;
export const trainingGoalSetDisplayTitle = trainingDisplayTitle;