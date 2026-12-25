import type { EarTrainingStage, FantasyStage, Lesson } from '@/types';
import { translate } from '@/i18n';
import {
  resolveLocalizedRecordField,
  type AppLocale,
  type LocalizedI18nMap,
} from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { hasNonEmptyEnglishField } from '@/utils/localeField';

/** DB 上のチュートリアルブロック既定名 */
const TUTORIAL_LESSON_BLOCK_NAME_JA = 'チュートリアル';

type LessonLocalized = Pick<Lesson, 'title' | 'block_number' | 'block_name'> & {
  description?: string;
  title_en?: string | null;
  description_en?: string | null;
  block_name_en?: string | null;
  i18n?: LocalizedI18nMap | null;
};

type LessonSongTitleFields = {
  title: string | null | undefined;
  title_en?: string | null;
  i18n?: LocalizedI18nMap | null;
};

const QUEST_TITLE_PREFIX_JA = /^クエスト\d+[：:]\s*/;
const QUEST_TITLE_PREFIX_EN = /^Quest\s+\d+[：:]\s*/i;
const QUEST_TITLE_PREFIX_FR = /^Quête\s+\d+\s*[：:]\s*/i;
const QUEST_TITLE_PREFIX_KO = /^퀘스트\s*\d+\s*[：:]\s*/i;
const QUEST_TITLE_PREFIX_IT = /^Missione\s+\d+\s*[：:]\s*/i;
const QUEST_TITLE_PREFIX_ES = /^Misión\s+\d+\s*[：:]\s*/i;
const QUEST_TITLE_PREFIX_ZH_HANT = /^任務\s*\d+\s*[：:]\s*/;
/** 課題タイトル先頭の「1-1. 」など。UI がリスト番号を別途付けるため除去する。 */
const LESSON_SONG_INDEX_PREFIX = /^\d+-\d+\.\s*/;

const resolveOptionalLocaleField = (
  jaValue: string | null | undefined,
  enValue: string | null | undefined,
  i18n: LocalizedI18nMap | null | undefined,
  field: string,
  locale: AppLocale,
): string => resolveLocalizedRecordField(
  {
    [field]: locale === 'ja' ? (jaValue ?? '') : '',
    [`${field}_en`]: enValue,
    i18n,
  },
  field,
  locale,
);

export const stripQuestTitlePrefix = (
  title: string,
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const resolvedLocale: AppLocale = resolveFallbackAppLocale(isEnglish, locale);
  if (resolvedLocale === 'ja') {
    return title.replace(QUEST_TITLE_PREFIX_JA, '').trim();
  }
  const stripped = resolvedLocale === 'fr'
    ? title.replace(QUEST_TITLE_PREFIX_FR, '')
    : resolvedLocale === 'ko'
      ? title.replace(QUEST_TITLE_PREFIX_KO, '')
      : resolvedLocale === 'zh-Hant'
        ? title.replace(QUEST_TITLE_PREFIX_ZH_HANT, '')
        : resolvedLocale === 'it'
          ? title.replace(QUEST_TITLE_PREFIX_IT, '')
          : resolvedLocale === 'es'
            ? title.replace(QUEST_TITLE_PREFIX_ES, '')
            : title;
  return stripped.replace(QUEST_TITLE_PREFIX_EN, '').trim();
};

const stripLessonSongIndexPrefix = (title: string): string =>
  title.replace(LESSON_SONG_INDEX_PREFIX, '').trim();

export const lessonSongDisplayTitle = (
  song: LessonSongTitleFields,
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const resolvedLocale: AppLocale = resolveFallbackAppLocale(isEnglish, locale);
  const resolved = resolveOptionalLocaleField(
    song.title,
    song.title_en,
    song.i18n,
    'title',
    resolvedLocale,
  ).trim();
  return resolved ? stripLessonSongIndexPrefix(resolved) : '';
};

type FantasyStageLocaleFields = Pick<
  FantasyStage,
  'name' | 'name_en' | 'description' | 'description_en' | 'i18n'
>;

/** 非日本語 UI では name_en / i18n を解決（未設定なら空＝日本語にフォールバックしない） */
export const fantasyStageDisplayName = (
  stage: FantasyStageLocaleFields,
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const resolvedLocale: AppLocale = resolveFallbackAppLocale(isEnglish, locale);
  return resolveOptionalLocaleField(stage.name, stage.name_en, stage.i18n, 'name', resolvedLocale);
};

/** 非日本語 UI では description_en / i18n を解決（未設定なら空） */
export const fantasyStageDisplayDescription = (
  stage: FantasyStageLocaleFields,
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const resolvedLocale: AppLocale = resolveFallbackAppLocale(isEnglish, locale);
  const resolved = resolveOptionalLocaleField(
    stage.description,
    stage.description_en,
    stage.i18n,
    'description',
    resolvedLocale,
  );
  return resolvedLocale === 'ja' ? resolved.trim() : resolved;
};

type EarTrainingStageLocaleFields = Pick<
  EarTrainingStage,
  'title' | 'title_en' | 'description' | 'description_en' | 'i18n'
>;

/** 非日本語 UI では title_en / i18n を解決（未設定なら空） */
export const earTrainingStageDisplayTitle = (
  stage: EarTrainingStageLocaleFields,
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const resolvedLocale: AppLocale = resolveFallbackAppLocale(isEnglish, locale);
  return resolveOptionalLocaleField(stage.title, stage.title_en, stage.i18n, 'title', resolvedLocale);
};

/**
 * 非日本語 UI: i18n[locale] → description_en → i18n.en。無ければ空（呼び出し側で汎用フォールバック可）。
 * 日本語 UI: description のみ。
 */
export const earTrainingStageDisplayDescription = (
  stage: EarTrainingStageLocaleFields,
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const resolvedLocale: AppLocale = resolveFallbackAppLocale(isEnglish, locale);
  const resolved = resolveOptionalLocaleField(
    stage.description,
    stage.description_en,
    stage.i18n,
    'description',
    resolvedLocale,
  );
  return resolvedLocale === 'ja' ? resolved.trim() : resolved;
};

const hasEnglishLessonTitle = (lesson: Pick<Lesson, 'title_en'>): boolean =>
  hasNonEmptyEnglishField(lesson.title_en);

export const lessonDisplayTitle = (
  lesson: LessonLocalized,
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const resolvedLocale: AppLocale = resolveFallbackAppLocale(isEnglish, locale);
  const resolved = resolveOptionalLocaleField(
    lesson.title,
    lesson.title_en,
    lesson.i18n,
    'title',
    resolvedLocale,
  );
  return resolved ? stripQuestTitlePrefix(resolved, resolvedLocale !== 'ja', resolvedLocale) : '';
};

export const lessonDisplayDescription = (
  lesson: LessonLocalized,
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const resolvedLocale: AppLocale = resolveFallbackAppLocale(isEnglish, locale);
  return resolveOptionalLocaleField(
    lesson.description,
    lesson.description_en,
    lesson.i18n,
    'description',
    resolvedLocale,
  );
};

export const lessonDisplayBlockName = (
  lesson: LessonLocalized,
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const blockNumber = lesson.block_number ?? 1;
  const resolvedLocale: AppLocale = resolveFallbackAppLocale(isEnglish, locale);
  if (resolvedLocale !== 'ja') {
    const localized = resolveOptionalLocaleField(
      lesson.block_name,
      lesson.block_name_en,
      lesson.i18n,
      'block_name',
      resolvedLocale,
    );
    if (localized) {
      return localized;
    }
    if (lesson.block_name === TUTORIAL_LESSON_BLOCK_NAME_JA) {
      return translate(resolvedLocale, 'learning', 'lessonBlock.tutorialName');
    }
    return translate(resolvedLocale, 'learning', 'lessonBlock.defaultName', { number: blockNumber });
  }
  if (lesson.block_name) {
    return lesson.block_name;
  }
  return translate(resolvedLocale, 'learning', 'lessonBlock.defaultName', { number: blockNumber });
};

export const filterLessonsForEnglishUi = <T extends Pick<Lesson, 'title_en'>>(lessons: T[]): T[] =>
  lessons.filter((lesson) => hasEnglishLessonTitle(lesson));
