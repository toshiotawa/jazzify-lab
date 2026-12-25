import type { Course } from '@/types';
import {
  resolveLocalizedRecordField,
  type AppLocale,
  type LocalizedI18nMap,
} from '@/i18n/locales';
import { hasNonEmptyEnglishField } from '@/utils/localeField';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';

type CourseLocalizedFields = Pick<Course, 'title'> & {
  title_en?: string | null;
  description?: string;
  description_en?: string | null;
  i18n?: LocalizedI18nMap | null;
};

const resolveCourseField = (
  course: CourseLocalizedFields,
  field: 'title' | 'description',
  locale: AppLocale,
): string => {
  const jaValue = course[field] ?? '';
  const enValue = field === 'title' ? course.title_en : course.description_en;
  return resolveLocalizedRecordField(
    {
      [field]: locale === 'ja' ? jaValue : '',
      [`${field}_en`]: enValue,
      i18n: course.i18n,
    },
    field,
    locale,
  );
};

const hasEnglishCourseTitle = (course: Pick<Course, 'title_en'>): boolean =>
  hasNonEmptyEnglishField(course.title_en);

export const courseDisplayTitle = (
  course: CourseLocalizedFields,
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const resolvedLocale: AppLocale = resolveFallbackAppLocale(isEnglish, locale);
  return resolveCourseField(course, 'title', resolvedLocale);
};

export const courseDisplayDescription = (
  course: CourseLocalizedFields,
  isEnglish: boolean,
  locale?: AppLocale,
): string | undefined => {
  const resolvedLocale: AppLocale = resolveFallbackAppLocale(isEnglish, locale);
  if (resolvedLocale === 'ja') {
    return course.description;
  }
  return resolveCourseField(course, 'description', resolvedLocale) || undefined;
};

export const filterCoursesForEnglishUi = <T extends Pick<Course, 'title_en'>>(courses: T[]): T[] =>
  courses.filter((course) => hasEnglishCourseTitle(course));
