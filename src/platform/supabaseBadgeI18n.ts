import { fetchWithCache, getSupabaseClient } from '@/platform/supabaseClient';
import { parseLocalizedI18nMap } from '@/platform/localizedI18n';
import { setBadgeI18nOverlay } from '@/utils/badgeDisplayCopy';
import type { LocalizedI18nMap } from '@/i18n/locales';

const BADGE_I18N_CACHE_KEY = 'badges:i18n';

export const loadBadgeI18nOverlay = async (): Promise<void> => {
  const { data, error } = await fetchWithCache(
    BADGE_I18N_CACHE_KEY,
    async () => await getSupabaseClient().from('badges').select('id, i18n'),
    1000 * 60 * 5,
  );

  const map = new Map<string, LocalizedI18nMap | null>();
  if (!error && data) {
    for (const row of data) {
      if (typeof row.id === 'string') {
        map.set(row.id, parseLocalizedI18nMap(row.i18n));
      }
    }
  }
  setBadgeI18nOverlay(map);
};