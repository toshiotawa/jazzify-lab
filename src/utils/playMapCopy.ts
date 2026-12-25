import { resolveLocalizedRecordField, type AppLocale, type LocalizedI18nMap } from '@/i18n/locales';
import type { PlayMapBlock, PlayMapNode } from '@/platform/supabasePlayMap';

type PlayMapNodeTitleFields = Pick<PlayMapNode, 'title' | 'titleEn' | 'i18n'>;

export const playMapNodeDisplayTitle = (
  node: PlayMapNodeTitleFields,
  locale: AppLocale,
): string => resolveLocalizedRecordField(
  {
    title: node.title,
    title_en: node.titleEn,
    i18n: node.i18n,
  },
  'title',
  locale,
);

type PlayMapBlockLabelFields = Pick<PlayMapBlock, 'label' | 'labelEn' | 'i18n'>;

export const playMapBlockDisplayLabel = (
  block: PlayMapBlockLabelFields,
  locale: AppLocale,
): string => resolveLocalizedRecordField(
  {
    label: block.label,
    label_en: block.labelEn,
    i18n: block.i18n,
  },
  'label',
  locale,
);

export const playMapNodeDisplayTitleFromFields = (
  fields: {
    title: string;
    titleEn?: string | null;
    i18n?: LocalizedI18nMap | null;
  },
  locale: AppLocale,
): string => resolveLocalizedRecordField(
  {
    title: fields.title,
    title_en: fields.titleEn,
    i18n: fields.i18n,
  },
  'title',
  locale,
);