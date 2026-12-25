import type { Announcement } from '@/platform/supabaseAnnouncements';
import { resolveLocalizedRecordField, type AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';

const resolveAnnouncementField = (
  announcement: Announcement,
  field: 'title' | 'content' | 'link_text',
  locale: AppLocale,
): string => {
  const jaValue = announcement[field] ?? '';
  const enValue = field === 'title'
    ? announcement.title_en
    : field === 'content'
      ? announcement.content_en
      : announcement.link_text_en;
  return resolveLocalizedRecordField(
    {
      [field]: locale === 'ja' ? jaValue : '',
      [`${field}_en`]: enValue,
      i18n: announcement.i18n,
    },
    field,
    locale,
  );
};

export const announcementDisplayTitle = (
  announcement: Announcement,
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const resolvedLocale: AppLocale = resolveFallbackAppLocale(isEnglish, locale);
  return resolveAnnouncementField(announcement, 'title', resolvedLocale);
};

export const announcementDisplayContent = (
  announcement: Announcement,
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const resolvedLocale: AppLocale = resolveFallbackAppLocale(isEnglish, locale);
  return resolveAnnouncementField(announcement, 'content', resolvedLocale);
};

export const announcementDisplayLinkText = (
  announcement: Announcement,
  isEnglish: boolean,
  fallbackEn: string,
  fallbackJa: string,
  locale?: AppLocale,
): string => {
  const resolvedLocale: AppLocale = resolveFallbackAppLocale(isEnglish, locale);
  const resolved = resolveAnnouncementField(announcement, 'link_text', resolvedLocale).trim();
  if (resolved) return resolved;
  return resolvedLocale === 'ja' ? fallbackJa : fallbackEn;
};

export const filterAnnouncementsForLocale = (
  announcements: Announcement[],
  isEnglish: boolean,
  locale?: AppLocale,
): Announcement[] => {
  const resolvedLocale: AppLocale = resolveFallbackAppLocale(isEnglish, locale);
  if (resolvedLocale === 'ja') {
    return announcements;
  }
  return announcements.filter((announcement) => {
    const title = announcementDisplayTitle(announcement, true, resolvedLocale);
    const content = announcementDisplayContent(announcement, true, resolvedLocale);
    return title.length > 0 && content.length > 0;
  });
};
