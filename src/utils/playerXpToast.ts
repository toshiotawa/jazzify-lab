import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import type { useToast } from '@/stores/toastStore';
import type { AwardPlayerXpResult, PlayerLevelUiState } from '@/platform/supabasePlayerXp';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { isIOSWebView, sendGameCallback } from '@/utils/iosbridge';

export const PLAYER_XP_UPDATED_EVENT = 'jazzify:player-xp-updated';

type ToastApi = Pick<ReturnType<typeof useToast>, 'success' | 'info'>;

/**
 * 「+EXP」 と必要なら「レベルアップ」を出す。
 * gainedXp<=0 で何もしない（サーバー側重複済み）。
 */
export function showPlayerXpToasts(
  toast: ToastApi,
  award: AwardPlayerXpResult,
  isEnglishCopy: boolean,
  locale?: AppLocale,
): void {
  if (award.gainedXp <= 0) return;

  const loc = resolveFallbackAppLocale(isEnglishCopy, locale);
  const gainBody = translate(loc, 'common', 'xp.gainedBody', { xp: award.gainedXp });

  toast.success(gainBody, {
    title: translate(loc, 'common', 'xp.gainedTitle'),
    duration: 3500,
  });

  if (award.leveledUp) {
    const levelBody = translate(loc, 'common', 'xp.levelUpBody', { level: award.newLevel });
    toast.info(levelBody, {
      title: translate(loc, 'common', 'xp.levelUpTitle'),
      duration: 4500,
    });
  }

  if (isIOSWebView()) {
    sendGameCallback('playerXpChanged');
  }

  if (typeof window !== 'undefined') {
    const detail: PlayerLevelUiState = {
      totalXp: award.totalXp,
      level: award.newLevel,
      inLevelXp: award.inLevelXp,
      nextLevelXp: award.nextLevelXp,
    };
    window.dispatchEvent(
      new CustomEvent<PlayerLevelUiState>(PLAYER_XP_UPDATED_EVENT, { detail }),
    );
  }
}
