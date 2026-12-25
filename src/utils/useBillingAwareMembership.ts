import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { getI18nVersion, subscribeI18n } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';
import { useAuthStore } from '@/stores/authStore';
import {
  fetchBillingStatusPayload,
  getBillingFetchGeneration,
  getBillingRefreshNonce,
  primeBillingStatusCache,
  refreshBillingStatusPayload,
  subscribeBillingRefresh,
  type BillingStatusPayload,
} from '@/utils/billingStatusClient';
import type { MembershipRank } from '@/utils/lessonAccess';
import {
  effectiveRankForAccess,
  getMembershipDisplayLabel,
  isPremiumForDisplay,
} from '@/utils/membershipDisplay';

const BILLING_FETCH_DEFER_MS = 1200;

export interface BillingAwareMembership {
  billingPayload: BillingStatusPayload | null;
  isPremiumMember: boolean;
  planLabel: string;
  effectiveRank: MembershipRank;
  refetchBilling: () => Promise<void>;
  primeBillingPayload: (payload: BillingStatusPayload) => void;
}

/**
 * profiles.rank の反映が遅い間も、billing-status に合わせてプラン表示・ゲートを揃える（Web／ネイティブの課金先と同じ考え方）。
 */
export function useBillingAwareMembership(locale: AppLocale): BillingAwareMembership {
  const session = useAuthStore(s => s.session);
  const profile = useAuthStore(s => s.profile);
  useTranslation(locale, 'common');
  const i18nVersion = useSyncExternalStore(subscribeI18n, getI18nVersion);
  const [billingPayload, setBillingPayload] = useState<BillingStatusPayload | null>(null);
  const billingRefreshNonce = useSyncExternalStore(
    subscribeBillingRefresh,
    getBillingRefreshNonce,
  );

  const refetchBilling = useCallback(async (): Promise<void> => {
    const token = session?.access_token ?? null;
    const payload = await refreshBillingStatusPayload(token);
    setBillingPayload(payload);
  }, [session?.access_token]);

  const primeBillingPayload = useCallback((payload: BillingStatusPayload): void => {
    primeBillingStatusCache(payload);
    setBillingPayload(payload);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let idleId: number | undefined;

    const run = async (): Promise<void> => {
      const token = session?.access_token ?? null;
      if (!token) {
        if (!cancelled) setBillingPayload(null);
        return;
      }
      const p = await fetchBillingStatusPayload(token, {
        force: billingRefreshNonce > 0,
        generation: getBillingFetchGeneration(),
      });
      if (!cancelled) setBillingPayload(p);
    };

    const schedule = (): void => {
      if (typeof requestIdleCallback === 'function') {
        idleId = requestIdleCallback(() => {
          void run();
        }, { timeout: BILLING_FETCH_DEFER_MS + 2000 });
        return;
      }
      timeoutId = setTimeout(() => {
        void run();
      }, BILLING_FETCH_DEFER_MS);
    };

    schedule();

    return () => {
      cancelled = true;
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
      if (idleId !== undefined && typeof cancelIdleCallback === 'function') {
        cancelIdleCallback(idleId);
      }
    };
  }, [session?.access_token, billingRefreshNonce]);

  const isPremiumMember = useMemo(
    () => isPremiumForDisplay(profile?.rank, billingPayload),
    [profile?.rank, billingPayload],
  );

  const planLabel = useMemo(
    () => getMembershipDisplayLabel(profile?.rank, billingPayload, locale),
    // i18nVersion forces recomputation once dynamically loaded locale catalogs arrive.
    [profile?.rank, billingPayload, locale, i18nVersion],
  );

  const effectiveRank = useMemo(
    () => effectiveRankForAccess(profile?.rank, billingPayload),
    [profile?.rank, billingPayload],
  );

  return {
    billingPayload,
    isPremiumMember,
    planLabel,
    effectiveRank,
    refetchBilling,
    primeBillingPayload,
  };
}
