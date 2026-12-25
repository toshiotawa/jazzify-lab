import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import type { useToast } from '@/stores/toastStore';
import {
  dispatchBadgesUpdated,
  grantUserBadgesForEvent,
  syncUserBadges,
  type BadgeEventParams,
  type EarnedBadge,
} from '@/platform/supabaseBadges';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { badgeDefinitionDisplayName } from '@/utils/badgeDisplayCopy';

type BadgeToastApi = Pick<ReturnType<typeof useToast>, 'success'>;

function showBadgeGrantToasts(
  toast: BadgeToastApi,
  badges: EarnedBadge[],
  isEnglishCopy: boolean,
  locale?: AppLocale,
): void {
  const loc = resolveFallbackAppLocale(isEnglishCopy, locale);
  for (const badge of badges) {
    const name = badgeDefinitionDisplayName(badge.definition, loc);
    toast.success(
      translate(loc, 'common', 'badge.earnedBody', { name }),
      {
        title: translate(loc, 'common', 'badge.earnedTitle'),
        duration: 5200,
      },
    );
  }
}

export async function grantAndToastUserBadges(
  params: BadgeEventParams,
  toast: BadgeToastApi,
  isEnglishCopy: boolean,
  locale?: AppLocale,
): Promise<EarnedBadge[]> {
  const granted = await grantUserBadgesForEvent(params);
  dispatchBadgesUpdated(granted);
  showBadgeGrantToasts(toast, granted, isEnglishCopy, locale);
  return granted;
}

export async function syncAndToastUserBadges(
  toast: BadgeToastApi,
  isEnglishCopy: boolean,
  locale?: AppLocale,
): Promise<EarnedBadge[]> {
  const granted = await syncUserBadges();
  dispatchBadgesUpdated(granted);
  showBadgeGrantToasts(toast, granted, isEnglishCopy, locale);
  return granted;
}
