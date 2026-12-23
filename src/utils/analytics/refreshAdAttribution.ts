import { getSupabaseClient } from '@/platform/supabaseClient';
import { getGaClientId, getGaSessionId } from '@/utils/analytics/ga';
import { getMetaClickIds } from '@/utils/analytics/metaCookies';

/**
 * Refresh GA/Meta identifiers on the profile before checkout leaves the site.
 * Fire-and-forget; must not block checkout redirect.
 */
export const refreshAdAttributionIdsFireAndForget = (userId: string): void => {
  void (async () => {
    try {
      const [gaClientId, gaSessionId] = await Promise.all([getGaClientId(), getGaSessionId()]);
      const metaIds = getMetaClickIds();
      const patch: Record<string, string> = {};
      if (gaClientId) {
        patch.ga_client_id = gaClientId;
      }
      if (gaSessionId) {
        patch.ga_session_id = gaSessionId;
      }
      if (metaIds.fbp) {
        patch.meta_fbp = metaIds.fbp;
      }
      if (metaIds.fbc) {
        patch.meta_fbc = metaIds.fbc;
      }
      if (Object.keys(patch).length === 0) {
        return;
      }
      await getSupabaseClient().from('profiles').update(patch).eq('id', userId);
    } catch {
      /* analytics must not block checkout */
    }
  })();
};
