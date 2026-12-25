import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import type { DashboardNotice } from '@/platform/supabaseDashboardNotices';

export interface DashboardNoticeDisplayCopy {
  readonly title: string;
  readonly body: string;
  readonly actionLabel: string;
}

/**
 * The seeded web dashboard notice ("Account settings" / 「アカウント設定」) is stored in
 * `dashboard_notices`, which only has `ja` / `en` rows in practice, so non-Japanese locales
 * receive the English row. When the fetched notice is still that default copy, show the
 * catalog translation for the viewer's locale instead. Admin-customized notices are left as-is.
 */
const DEFAULT_ACCOUNT_NOTICE_TITLES: ReadonlySet<string> = new Set([
  'Account settings',
  'アカウント設定',
]);

const isDefaultAccountSettingsNotice = (notice: DashboardNotice): boolean =>
  notice.action_kind === 'tab'
  && notice.action_target === 'account'
  && DEFAULT_ACCOUNT_NOTICE_TITLES.has(notice.title.trim());

export const resolveDashboardNoticeDisplayCopy = (
  notice: DashboardNotice,
  locale: AppLocale,
): DashboardNoticeDisplayCopy => {
  if (locale !== 'ja' && locale !== 'en' && isDefaultAccountSettingsNotice(notice)) {
    return {
      title: translate(locale, 'dashboard', 'notice.accountSettingsTitle'),
      body: translate(locale, 'dashboard', 'notice.accountSettingsBody'),
      actionLabel: translate(locale, 'dashboard', 'notice.accountSettingsAction'),
    };
  }
  return {
    title: notice.title,
    body: notice.body,
    actionLabel: notice.action_label,
  };
};
