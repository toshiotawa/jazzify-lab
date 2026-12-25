import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import type { CoachingDashboardBanner } from '@/platform/supabaseCoachingHub';

export interface CoachingBannerDisplayCopy {
  readonly badgeText: string;
  readonly title: string;
  readonly body: string;
  readonly actionLabel: string;
}

const DEFAULT_SUBSCRIBED_TITLES: ReadonlySet<string> = new Set([
  "Open today's practice",
  '今日の練習へ',
]);

const DEFAULT_UNSUBSCRIBED_TITLES: ReadonlySet<string> = new Set([
  'Daily guidance from your coach',
  'パーソナルコーチングで毎日の練習を',
  'AIコーチングで毎日の練習を',
]);

/**
 * Seeded `coaching_dashboard_banners` rows currently exist only in `ja` and `en`.
 * When the fetched row still uses the seeded default copy, display catalog translations
 * for the viewer's locale; admin-customized banners are left as-is.
 */
export const resolveCoachingBannerDisplayCopy = (
  banner: CoachingDashboardBanner,
  locale: AppLocale,
): CoachingBannerDisplayCopy => {
  const title = banner.title.trim();
  if (banner.locale !== locale) {
    if (banner.audience_state === 'subscribed' && DEFAULT_SUBSCRIBED_TITLES.has(title)) {
      return {
        badgeText: translate(locale, 'dashboard', 'coachingBanner.subscribedBadge'),
        title: translate(locale, 'dashboard', 'coachingBanner.subscribedTitle'),
        body: translate(locale, 'dashboard', 'coachingBanner.subscribedBody'),
        actionLabel: translate(locale, 'dashboard', 'coachingBanner.subscribedAction'),
      };
    }
    if (banner.audience_state === 'unsubscribed' && DEFAULT_UNSUBSCRIBED_TITLES.has(title)) {
      return {
        badgeText: translate(locale, 'dashboard', 'coachingBanner.unsubscribedBadge'),
        title: translate(locale, 'dashboard', 'coachingBanner.unsubscribedTitle'),
        body: translate(locale, 'dashboard', 'coachingBanner.unsubscribedBody'),
        actionLabel: translate(locale, 'dashboard', 'coachingBanner.unsubscribedAction'),
      };
    }
  }
  return {
    badgeText: banner.badge_text,
    title: banner.title,
    body: banner.body,
    actionLabel: banner.action_label,
  };
};
