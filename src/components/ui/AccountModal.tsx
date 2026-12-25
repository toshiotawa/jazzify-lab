import React, { useEffect, useState, useCallback } from 'react';

import { FaSyncAlt } from 'react-icons/fa';

import { useAuthStore } from '@/stores/authStore';

import { useGeoStore } from '@/stores/geoStore';

import { useToastStore } from '@/stores/toastStore';

import { getSupabaseClient } from '@/platform/supabaseClient';

import GameHeader from '@/components/ui/GameHeader';

import {
  LOCALE_CONFIGS,
  PUBLISHED_LOCALES,
  normalizeAppLocale,
  type AppLocale,
} from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';
import {
  persistPreferredLocale,
  resolveAudienceLocale,
  shouldUseEnglishCopy,
} from '@/utils/globalAudience';

import {
  TIMEZONE_OPTIONS,
  detectBrowserTimezone,
  resolveUserTimezone,
} from '@/utils/trainingActivity';

import { useBillingAwareMembership } from '@/utils/useBillingAwareMembership';

import { hasLemonBillingHistory, hasNonExpiredBillingProvider } from '@/utils/membershipDisplay';

import { navigateToInAppPricing } from '@/utils/inAppPricingPath';

import {
  changeLemonPlan,
  cancelPendingLemonPlanChange,
  fetchLemonBillingLink,
  fetchLemonInvoices,
  type LemonInvoiceItem,
} from '@/utils/lemonBillingClient';

import {
  cancelPendingStripePlanChange,
  changeStripePlan,
  fetchCheckoutRejectionForSession,
  fetchStripeBillingLink,
  syncBillingRegion,
  type CheckoutRegionRejectionInfo,
} from '@/utils/stripeBillingClient';

import {
  cancelSubscriptionForProvider,
  fetchPaymentMethodLinkForProvider,
  resumeSubscriptionForProvider,
} from '@/utils/webBillingActions';

import PlanChangeConfirmModal from '@/components/ui/PlanChangeConfirmModal';

import CancelSubscriptionConfirmModal from '@/components/ui/CancelSubscriptionConfirmModal';

import { getPlanIntervalLabel } from '@/utils/membershipDisplay';

import { formatBillingAmountValue } from '@/utils/premiumPricing';

import {
  applyOptimisticBillingAfterResume,
  nextBillingAmountFromPayload,
} from '@/utils/billingStatusClient';

import {
  hasBillingRegionMismatch,
  isWebCheckoutBlockedByTaxRegion,
  resolveDisplayBillingCurrency,
  resolveEffectiveBillingCountry,
} from '@/utils/billingCurrency';
import {
  normalizeIsoCountryCode,
  UNSUPPORTED_WEB_CHECKOUT_REGION_COPY,
} from '@/utils/managedPaymentsCountries';

import { useAppRouteOpen } from '@/hooks/useAppRouteOpen';

import { trackMetaStartTrial } from '@/utils/analytics/metaPixel';
import { refreshBillingStatusPayload } from '@/utils/billingStatusClient';

import { isIOSWebView } from '@/utils/iosbridge';

/**

 * #account ハッシュまたは /main/account で表示されるアカウントページ

 */

const AccountPage: React.FC = () => {
  const {
    profile,

    logout,

    updateEmail,

    verifyEmailChangeOtp,

    updateNickname,

    emailChangeStatus,

    clearEmailChangeStatus,

    session,
  } = useAuthStore();

  const pushToast = useToastStore((state) => state.push);

  const open = useAppRouteOpen({
    hash: (_base, rawHash) => rawHash.startsWith('#account'),

    path: '/main/account',
  });

  const [newEmail, setNewEmail] = useState('');

  const [emailUpdating, setEmailUpdating] = useState(false);

  const [emailMessage, setEmailMessage] = useState('');

  const [preferredLocale, setPreferredLocale] = useState<AppLocale>(
    () => profile?.preferred_locale ?? resolveAudienceLocale(),
  );

  const [localeSaving, setLocaleSaving] = useState(false);

  const [timezoneValue, setTimezoneValue] = useState(
    () => profile?.timezone ?? resolveUserTimezone(profile),
  );

  const [timezoneSaving, setTimezoneSaving] = useState(false);

  const [nicknameEditing, setNicknameEditing] = useState(false);

  const [nicknameValue, setNicknameValue] = useState('');

  const [nicknameSaving, setNicknameSaving] = useState(false);

  /** メール変更 OTP 待ちの新メールアドレス（null なら未送信） */

  const [emailChangePendingAddress, setEmailChangePendingAddress] = useState<string | null>(null);

  const [emailOtpCode, setEmailOtpCode] = useState('');

  const [emailOtpVerifying, setEmailOtpVerifying] = useState(false);

  const [checkoutRejection, setCheckoutRejection] = useState<CheckoutRegionRejectionInfo | null>(
    null,
  );

  const geoCountry = useGeoStore((s) => s.country);
  const geoStatus = useGeoStore((s) => s.status);

  const activeAudienceLocale = resolveAudienceLocale({
    rank: profile?.rank,

    country: profile?.country,

    preferredLocale: profile?.preferred_locale ?? preferredLocale,

    geoCountryHint: geoCountry,
  });

  const { t: tCommon } = useTranslation(activeAudienceLocale, 'common');

  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,

    country: profile?.country,

    preferredLocale: profile?.preferred_locale ?? preferredLocale,

    geoCountryHint: geoCountry,
  });

  const localeCode = isEnglishCopy ? 'en' : 'ja';

  const { planLabel, isPremiumMember, billingPayload, refetchBilling, primeBillingPayload } =
    useBillingAwareMembership(localeCode);

  const showAppleBillingNotice = hasNonExpiredBillingProvider(billingPayload, 'apple');

  const isLegacyLemonMapped =
    billingPayload?.provider === 'lemon' && billingPayload?.migration_state?.is_mapped === true;

  const hasDoubleRenewalRisk = billingPayload?.migration_state?.double_renewal_risk === true;

  const showLemonBillingPortal =
    hasNonExpiredBillingProvider(billingPayload, 'lemon') && !isLegacyLemonMapped;

  const showStripeBillingPortal = hasNonExpiredBillingProvider(billingPayload, 'stripe');

  const showLemonBillingHistory = hasLemonBillingHistory(billingPayload);

  const [billingActionLoading, setBillingActionLoading] = useState<string | null>(null);

  const [planChangeTarget, setPlanChangeTarget] = useState<'monthly' | null>(null);

  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const [showCoachingCancelConfirm, setShowCoachingCancelConfirm] = useState(false);

  const [invoicesExpanded, setInvoicesExpanded] = useState(false);

  const [invoices, setInvoices] = useState<LemonInvoiceItem[] | null>(null);

  const [invoicesLoading, setInvoicesLoading] = useState(false);

  const [invoicesError, setInvoicesError] = useState(false);

  const [billingRefreshing, setBillingRefreshing] = useState(false);

  const refreshBillingStatus = useCallback(async () => {
    await refetchBilling();
  }, [refetchBilling]);

  const handleRefreshBillingStatus = useCallback(async () => {
    setBillingRefreshing(true);

    try {
      await Promise.all([
        refetchBilling(),

        useAuthStore.getState().fetchProfile({ forceRefresh: true }),
      ]);
    } finally {
      setBillingRefreshing(false);
    }
  }, [refetchBilling]);

  const formatPeriodEnd = useCallback(
    (iso: string | null | undefined): string | null => {
      if (!iso) return null;

      const d = new Date(iso);

      if (!Number.isFinite(d.getTime())) return null;

      return d.toLocaleDateString(isEnglishCopy ? 'en-US' : 'ja-JP');
    },
    [isEnglishCopy],
  );

  const openBillingLink = useCallback(
    async (purpose: 'payment_method') => {
      setBillingActionLoading(purpose);

      try {
        const url =
          purpose === 'payment_method'
            ? await fetchPaymentMethodLinkForProvider(billingPayload?.provider)
            : await (async (): Promise<string | null> => {
                if (billingPayload?.provider === 'stripe') return fetchStripeBillingLink(purpose);
                if (billingPayload?.provider === 'lemon') return fetchLemonBillingLink(purpose);
                return null;
              })();

        if (url) {
          window.open(url, '_blank');
        } else {
          alert(isEnglishCopy ? 'Failed to open billing page' : '請求ページを開けませんでした');
        }
      } finally {
        setBillingActionLoading(null);
      }
    },
    [billingPayload?.provider, isEnglishCopy],
  );

  const handleChangePlan = useCallback(async (target: 'monthly') => {
    setPlanChangeTarget(target);
  }, []);

  const confirmPlanChange = useCallback(async () => {
    if (!planChangeTarget) return;

    setBillingActionLoading(`change_${planChangeTarget}`);

    try {
      const result =
        billingPayload?.provider === 'stripe'
          ? await changeStripePlan(planChangeTarget)
          : billingPayload?.provider === 'lemon'
            ? await changeLemonPlan(planChangeTarget)
            : { ok: false, error: 'Unsupported billing provider' };

      if (result.ok) {
        pushToast(
          billingPayload?.provider === 'stripe'
            ? isEnglishCopy
              ? 'Plan updated'
              : 'プランを変更しました'
            : isEnglishCopy
              ? 'Plan change scheduled'
              : 'プラン変更を予約しました',

          'success',
        );

        setPlanChangeTarget(null);

        await refreshBillingStatus();
      } else {
        alert(
          result.error ?? (isEnglishCopy ? 'Failed to change plan' : 'プラン変更に失敗しました'),
        );
      }
    } finally {
      setBillingActionLoading(null);
    }
  }, [billingPayload?.provider, isEnglishCopy, planChangeTarget, pushToast, refreshBillingStatus]);

  const handleCancelPendingPlanChange = useCallback(async () => {
    setBillingActionLoading('cancel_pending');

    try {
      const result =
        billingPayload?.provider === 'stripe'
          ? await cancelPendingStripePlanChange()
          : billingPayload?.provider === 'lemon'
            ? await cancelPendingLemonPlanChange()
            : { ok: false, error: 'Unsupported billing provider' };

      if (result.ok) {
        pushToast(
          isEnglishCopy ? 'Scheduled plan change cancelled' : 'プラン変更の予約を取り消しました',
          'success',
        );

        await refreshBillingStatus();
      } else {
        alert(
          result.error ??
            (isEnglishCopy ? 'Failed to cancel plan change' : 'プラン変更の取り消しに失敗しました'),
        );
      }
    } finally {
      setBillingActionLoading(null);
    }
  }, [billingPayload?.provider, isEnglishCopy, pushToast, refreshBillingStatus]);

  const handleResumeSubscription = useCallback(async () => {
    const msg = isEnglishCopy
      ? 'Resume your subscription? Billing will continue as before.'
      : '解約を取り消してサブスクリプションを再開しますか？';

    if (!confirm(msg)) return;

    setBillingActionLoading('resume');

    try {
      const result =
        billingPayload?.provider === 'stripe' || billingPayload?.provider === 'lemon'
          ? await resumeSubscriptionForProvider(billingPayload.provider, 'premium')
          : { ok: false, error: 'Unsupported billing provider' };

      if (result.ok) {
        const optimistic = applyOptimisticBillingAfterResume(
          billingPayload,

          result.clearedScheduledCancel === true,
        );

        if (optimistic) {
          primeBillingPayload(optimistic);
        }

        pushToast(isEnglishCopy ? 'Subscription resumed' : '解約を取り消しました', 'success');

        await refreshBillingStatus();
      } else {
        alert(
          result.error ??
            (isEnglishCopy ? 'Failed to resume subscription' : '解約取り消しに失敗しました'),
        );
      }
    } finally {
      setBillingActionLoading(null);
    }
  }, [billingPayload, isEnglishCopy, primeBillingPayload, pushToast, refreshBillingStatus]);

  const handleConfirmCancelSubscription = useCallback(async () => {
    setBillingActionLoading('cancel');

    try {
      const result =
        billingPayload?.provider === 'stripe' || billingPayload?.provider === 'lemon'
          ? await cancelSubscriptionForProvider(billingPayload.provider, 'premium')
          : { ok: false, error: 'Unsupported billing provider' };

      if (result.ok) {
        pushToast(
          isEnglishCopy
            ? 'Cancellation scheduled. You can use premium until the period ends'
            : '解約を予約しました。期間終了までご利用いただけます',

          'success',
        );

        setShowCancelConfirm(false);

        await refreshBillingStatus();
      } else {
        pushToast(
          result.error ?? (isEnglishCopy ? 'Failed to cancel subscription' : '解約に失敗しました'),

          'error',
        );
      }
    } finally {
      setBillingActionLoading(null);
    }
  }, [billingPayload?.provider, isEnglishCopy, pushToast, refreshBillingStatus]);

  const handleResumeCoachingSubscription = useCallback(async () => {
    const msg = isEnglishCopy
      ? 'Resume your coaching subscription? Billing will continue as before.'
      : 'コーチングの解約を取り消して契約を再開しますか？';

    if (!confirm(msg)) return;

    setBillingActionLoading('coaching_resume');

    try {
      const result = await resumeSubscriptionForProvider('stripe', 'coaching');

      if (result.ok) {
        pushToast(
          isEnglishCopy ? 'Coaching subscription resumed' : 'コーチングの解約を取り消しました',
          'success',
        );

        await refreshBillingStatus();
      } else {
        alert(
          result.error ??
            (isEnglishCopy
              ? 'Failed to resume coaching subscription'
              : 'コーチングの解約取り消しに失敗しました'),
        );
      }
    } finally {
      setBillingActionLoading(null);
    }
  }, [isEnglishCopy, pushToast, refreshBillingStatus]);

  const handleConfirmCancelCoachingSubscription = useCallback(async () => {
    setBillingActionLoading('coaching_cancel');

    try {
      const result = await cancelSubscriptionForProvider('stripe', 'coaching');

      if (result.ok) {
        pushToast(
          isEnglishCopy
            ? 'Coaching cancellation scheduled. You can use coaching until the period ends'
            : 'コーチングの解約を予約しました。期間終了までご利用いただけます',
          'success',
        );

        setShowCoachingCancelConfirm(false);

        await refreshBillingStatus();
      } else {
        pushToast(
          result.error ??
            (isEnglishCopy
              ? 'Failed to cancel coaching subscription'
              : 'コーチングの解約に失敗しました'),
          'error',
        );
      }
    } finally {
      setBillingActionLoading(null);
    }
  }, [isEnglishCopy, pushToast, refreshBillingStatus]);

  const handleCoachingPaymentMethod = useCallback(async () => {
    setBillingActionLoading('coaching_payment');

    try {
      const url = await fetchPaymentMethodLinkForProvider('stripe');

      if (url) {
        window.open(url, '_blank');
      }
    } finally {
      setBillingActionLoading(null);
    }
  }, []);

  const handleSyncBillingRegion = useCallback(async () => {
    setBillingActionLoading('sync_billing_region');
    try {
      const result = await syncBillingRegion();
      if (!result.ok) {
        pushToast(
          (isEnglishCopy ? result.messageEn : result.messageJa) ??
            result.error ??
            (isEnglishCopy
              ? 'Could not update your region and currency.'
              : '居住国・課金通貨を更新できませんでした。'),
          'error',
        );
        return;
      }
      setCheckoutRejection(null);
      await Promise.all([
        useAuthStore.getState().fetchProfile({ forceRefresh: true }),
        refetchBilling(),
      ]);
      pushToast(
        isEnglishCopy
          ? `Updated region to ${result.country ?? ''} (${result.billingCurrency ?? ''}).`
          : `居住国・課金通貨を ${result.country ?? ''}（${result.billingCurrency ?? ''}）に合わせました。`,
        'success',
      );
    } finally {
      setBillingActionLoading(null);
    }
  }, [isEnglishCopy, pushToast, refetchBilling]);

  const handleToggleInvoices = useCallback(async () => {
    if (invoicesExpanded) {
      setInvoicesExpanded(false);

      return;
    }

    setInvoicesExpanded(true);

    if (invoicesLoading) return;

    if (invoices !== null && !invoicesError) return;

    setInvoicesLoading(true);

    setInvoicesError(false);

    try {
      const fetched = await fetchLemonInvoices();

      if (fetched === null) {
        // invoices を null のままにして、次回展開時に再試行できるようにする

        setInvoicesError(true);
      } else {
        setInvoices(fetched);
      }
    } finally {
      setInvoicesLoading(false);
    }
  }, [invoices, invoicesError, invoicesExpanded, invoicesLoading]);

  const handleNicknameSave = useCallback(async () => {
    const trimmed = nicknameValue.trim();

    if (!trimmed || trimmed === profile?.nickname) {
      setNicknameEditing(false);

      return;
    }

    setNicknameSaving(true);

    const result = await updateNickname(trimmed);

    setNicknameSaving(false);

    if (result.success) {
      pushToast(isEnglishCopy ? 'Nickname updated' : 'ニックネームを更新しました', 'success');

      setNicknameEditing(false);
    } else {
      pushToast(result.message, 'error');
    }
  }, [nicknameValue, profile?.nickname, updateNickname, pushToast, isEnglishCopy]);

  const periodEndLabel = formatPeriodEnd(billingPayload?.current_period_ends_at);

  const pendingEffectiveLabel = formatPeriodEnd(
    billingPayload?.pending_plan_effective_at ?? billingPayload?.current_period_ends_at,
  );

  const isCancelScheduled = billingPayload?.pending_cancel_effective_at != null;

  const isCancelledGrace = billingPayload?.entitlement_state === 'cancelled_but_active_until_end';

  const cancelEffectiveLabel = formatPeriodEnd(
    billingPayload?.pending_cancel_effective_at ?? billingPayload?.current_period_ends_at,
  );

  const canChangePlan = billingPayload?.can_change_plan === true;

  const canCancelPendingPlanChange = billingPayload?.can_cancel_pending_plan_change === true;

  const canResume = billingPayload?.can_resume === true;

  const canManagePayment = billingPayload?.can_manage_payment === true;

  const canCancelSubscription =
    billingPayload?.entitlement_state === 'active' && !isCancelScheduled;

  const pendingPlanCode = billingPayload?.pending_plan_code ?? null;

  const pendingIntervalLabel = pendingPlanCode
    ? getPlanIntervalLabel(pendingPlanCode, localeCode)
    : null;

  const billingCurrency = resolveDisplayBillingCurrency({
    profileBillingCurrency: profile?.billing_currency ?? billingPayload?.billing_currency ?? null,

    isEnglishCopy,
  });

  const nextBillingAmount = nextBillingAmountFromPayload(billingPayload);

  const nextBillingLabel =
    nextBillingAmount != null
      ? formatBillingAmountValue(
          nextBillingAmount,
          pendingPlanCode ?? billingPayload?.plan_code ?? 'unknown',
          localeCode,
          billingCurrency,
        )
      : null;

  const hasBundledCoaching =
    billingPayload?.coaching_subscription?.is_bundled_with_premium === true;

  const coachingEntitlementState = billingPayload?.coaching_subscription?.entitlement_state;

  const isCoachingEntitlementActive =
    coachingEntitlementState === 'active' ||
    coachingEntitlementState === 'payment_issue_with_access' ||
    coachingEntitlementState === 'cancelled_but_active_until_end';

  const displayPlanLabel =
    hasBundledCoaching && isCoachingEntitlementActive && billingPayload?.plan_code !== 'core_yearly'
      ? isEnglishCopy
        ? 'Premium + Coaching (Monthly)'
        : 'プレミアム＋コーチング（月額）'
      : planLabel;

  const showChangeToMonthly = canChangePlan && billingPayload?.plan_code === 'core_yearly';

  const coachingCheckoutEnabled = import.meta.env.VITE_ENABLE_STRIPE_COACHING_CHECKOUT === 'true';

  const normalizedGeoCountry = normalizeIsoCountryCode(geoCountry);
  const normalizedProfileCountry = normalizeIsoCountryCode(profile?.country);
  const effectiveBillingCountry = resolveEffectiveBillingCountry(geoCountry, profile?.country);
  const expectedSyncCurrency = normalizedGeoCountry === 'JP' ? 'JPY' : 'USD';
  const hasActiveCoachingSubscription = billingPayload?.coaching_subscription != null;
  const isTaxUnsupportedRegion =
    !isIOSWebView() &&
    !showAppleBillingNotice &&
    isWebCheckoutBlockedByTaxRegion(geoCountry, profile?.country);
  const canSyncBillingRegion =
    !isIOSWebView() &&
    !showAppleBillingNotice &&
    !isPremiumMember &&
    !hasActiveCoachingSubscription &&
    geoStatus === 'success' &&
    normalizedGeoCountry !== null &&
    hasBillingRegionMismatch({
      country: profile?.country ?? null,
      billing_currency: profile?.billing_currency ?? null,
      geoCountry,
    });

  const showCoachingSection = Boolean(
    billingPayload &&
      (billingPayload.coaching_subscription ||
        (coachingCheckoutEnabled &&
          !isIOSWebView() &&
          !showAppleBillingNotice &&
          isPremiumMember)),
  );

  /** フリー・期限切れでは次回更新日・請求額を出さない（DBに period 残存していても） */

  const showBillingSchedule =
    isPremiumMember && !pendingPlanCode && !isCancelScheduled && !isCancelledGrace;

  /** deleteAccount と同様: profiles.rank が free かつ課金上もフリー相当のときのみ退会可 */

  const canWithdrawAccount =
    (profile?.rank ?? 'free') === 'free' && !isPremiumMember && !hasActiveCoachingSubscription;

  // アカウント画面を開いたとき・Checkout 戻り時に最新状態を取得（即時反映）

  useEffect(() => {
    if (!open || !profile?.id) return;

    let cancelled = false;

    const initialRank = profile.rank;

    const extractSessionId = (): string | null => {
      const hashQueryIndex = window.location.hash.indexOf('?');
      const hashQuery = hashQueryIndex >= 0 ? window.location.hash.slice(hashQueryIndex + 1) : '';
      const fromHash = new URLSearchParams(hashQuery).get('session_id');
      if (fromHash) return fromHash;
      return new URLSearchParams(window.location.search).get('session_id');
    };

    const checkoutSessionId = extractSessionId();
    const hasCheckoutSession = checkoutSessionId !== null;

    const refreshOnce = async () => {
      await Promise.all([
        useAuthStore.getState().fetchProfile({ forceRefresh: true }),

        refetchBilling(),
      ]);
    };

    const refreshWithPolling = async () => {
      const maxTries = 7; // 約10秒（1.5s * 6回 + 初回）
      let browserConversionFired = false;
      const userId = profile.id;
      const accessToken = useAuthStore.getState().session?.access_token ?? null;

      for (let i = 0; i < maxTries && !cancelled; i++) {
        const [, , rejection] = await Promise.all([
          useAuthStore.getState().fetchProfile({ forceRefresh: true }),

          refetchBilling(),

          checkoutSessionId ? fetchCheckoutRejectionForSession(checkoutSessionId) : Promise.resolve(null),
        ]);

        if (cancelled) break;

        if (rejection) {
          setCheckoutRejection(rejection);
          break;
        }

        const currentRank = useAuthStore.getState().profile?.rank;

        if (currentRank && currentRank !== initialRank) {
          setCheckoutRejection(null);
          if (!browserConversionFired) {
            browserConversionFired = true;
            // Browser can confirm trial status; the paid conversion must come
            // from the invoice webhook with the actual amount/currency.
            const billingSnapshot = await refreshBillingStatusPayload(accessToken);
            if (!cancelled && billingSnapshot?.status === 'trial') {
              trackMetaStartTrial(userId);
            }
          }
          break;
        }

        if (i < maxTries - 1) {
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
    };

    if (hasCheckoutSession) {
      void refreshWithPolling();
    } else {
      void refreshOnce();
    }

    return () => {
      cancelled = true;
    };
  }, [open, profile?.id, refetchBilling]);

  useEffect(() => {
    setPreferredLocale(profile?.preferred_locale ?? resolveAudienceLocale());
  }, [profile?.preferred_locale]);

  useEffect(() => {
    setTimezoneValue(profile?.timezone ?? resolveUserTimezone(profile));
  }, [profile?.timezone, profile?.country]);

  // メールアドレス変更ステータスを監視してToast表示

  useEffect(() => {
    if (emailChangeStatus && emailChangeStatus.type) {
      pushToast(
        emailChangeStatus.message,

        emailChangeStatus.type,

        {
          duration: emailChangeStatus.type === 'success' ? 5000 : 7000,

          title: emailChangeStatus.title,
        },
      );

      clearEmailChangeStatus();
    }
  }, [emailChangeStatus, pushToast, clearEmailChangeStatus]);

  if (!open) return null;

  return (
    <div className="w-full h-full flex flex-col bg-gradient-game text-white">
      {/* Global header */}

      <GameHeader />

      {/* Page body */}

      <div className="flex-1 w-full flex flex-col items-center overflow-auto p-6">
        <div className="w-full max-w-md space-y-6 [&_button]:font-accent [&_button]:font-bold">
          <h2 className="text-xl font-extrabold tracking-tight text-center user-name">
            {isEnglishCopy ? 'Account' : 'アカウント'}
          </h2>

          {profile ? (
            <div className="space-y-4">
              {/* ニックネーム */}

              <div className="bg-slate-800/80 rounded-xl p-4 border border-slate-700/50">
                <label className="text-xs text-gray-400">
                  {isEnglishCopy ? 'Nickname' : 'ニックネーム'}
                </label>

                {nicknameEditing ? (
                  <div className="flex gap-2 mt-1">
                    <input
                      type="text"

                      className="flex-1 p-2 rounded-lg bg-slate-700 text-sm focus:outline-none focus:ring-1 focus:ring-primary-400"

                      value={nicknameValue}

                      onChange={(e) => setNicknameValue(e.target.value)}

                      maxLength={20}

                      disabled={nicknameSaving}

                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleNicknameSave();
                      }}
                    />

                    <button
                      className="px-3 py-2 rounded-lg bg-primary-600 hover:bg-primary-500 text-xs text-white transition-colors disabled:opacity-50 whitespace-nowrap"

                      disabled={
                        nicknameSaving ||
                        !nicknameValue.trim() ||
                        nicknameValue.trim() === profile?.nickname
                      }

                      onClick={() => void handleNicknameSave()}
                    >
                      {nicknameSaving ? '...' : isEnglishCopy ? 'Save' : '保存'}
                    </button>

                    <button
                      className="px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs text-gray-200 transition-colors whitespace-nowrap"

                      onClick={() => setNicknameEditing(false)}

                      disabled={nicknameSaving}
                    >
                      {isEnglishCopy ? 'Cancel' : 'キャンセル'}
                    </button>
                  </div>
                ) : (
                  <div className="flex justify-between items-center mt-1">
                    <span className="font-extrabold text-sm user-name">{profile?.nickname}</span>

                    <button
                      className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs text-gray-200 transition-colors"

                      onClick={() => {
                        setNicknameValue(profile?.nickname ?? '');
                        setNicknameEditing(true);
                      }}
                    >
                      {isEnglishCopy ? 'Edit' : '編集'}
                    </button>
                  </div>
                )}
              </div>

              {/* 言語設定 */}

              <div className="bg-slate-800/80 rounded-xl p-4 border border-slate-700/50 space-y-3">
                <div className="space-y-2">
                  <label htmlFor="preferredLocale" className="text-xs text-gray-400">
                    {tCommon('account.languageLabel')}
                  </label>

                  <div className="flex gap-2">
                    <select
                      id="preferredLocale"

                      className="flex-1 p-2 rounded-lg bg-slate-700 text-sm focus:outline-none focus:ring-1 focus:ring-primary-400"

                      value={preferredLocale}

                      onChange={(e) => {
                        const next = normalizeAppLocale(e.target.value);
                        if (next) setPreferredLocale(next);
                      }}

                      disabled={localeSaving}
                    >
                      {PUBLISHED_LOCALES.map((loc) => (
                        <option key={loc} value={loc}>
                          {LOCALE_CONFIGS[loc].nativeName}
                        </option>
                      ))}
                    </select>

                    <button
                      className="px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs text-gray-200 transition-colors disabled:opacity-50 whitespace-nowrap"

                      disabled={
                        localeSaving ||
                        preferredLocale === (profile.preferred_locale ?? resolveAudienceLocale())
                      }

                      onClick={async () => {
                        setLocaleSaving(true);

                        try {
                          await getSupabaseClient()
                            .from('profiles')

                            .update({ preferred_locale: preferredLocale })

                            .eq('id', profile.id);

                          persistPreferredLocale(preferredLocale);

                          useAuthStore.setState((state) => {
                            if (state.profile) {
                              state.profile = {
                                ...state.profile,

                                preferred_locale: preferredLocale,
                              };
                            }
                          });

                          await Promise.all([
                            useAuthStore.getState().fetchProfile({ forceRefresh: true }),
                            refetchBilling(),
                          ]);

                          pushToast(tCommon('account.languageUpdated'), 'success');
                        } catch (err) {
                          pushToast(
                            tCommon('account.languageUpdateFailed', {
                              message: err instanceof Error ? err.message : String(err),
                            }),

                            'error',
                          );
                        } finally {
                          setLocaleSaving(false);
                        }
                      }}
                    >
                      {localeSaving ? '...' : tCommon('account.languageSave')}
                    </button>
                  </div>
                </div>

                <div className="space-y-2 pt-3 border-t border-slate-700/50">
                  <label htmlFor="profileTimezone" className="text-xs text-gray-400">
                    {isEnglishCopy ? 'Timezone' : 'タイムゾーン'}
                  </label>

                  <div className="flex gap-2">
                    <select
                      id="profileTimezone"

                      className="flex-1 p-2 rounded-lg bg-slate-700 text-sm focus:outline-none focus:ring-1 focus:ring-primary-400"

                      value={timezoneValue}

                      onChange={(event) => setTimezoneValue(event.target.value)}

                      disabled={timezoneSaving}
                    >
                      {TIMEZONE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {isEnglishCopy ? option.labelEn : option.labelJa}
                        </option>
                      ))}

                      {!TIMEZONE_OPTIONS.some(
                        (option) => option.value === detectBrowserTimezone(),
                      ) && (
                        <option value={detectBrowserTimezone()}>
                          {isEnglishCopy ? 'Browser default' : 'ブラウザ検出'} (
                          {detectBrowserTimezone()})
                        </option>
                      )}
                    </select>

                    <button
                      className="px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs text-gray-200 transition-colors disabled:opacity-50 whitespace-nowrap"

                      disabled={
                        timezoneSaving ||
                        timezoneValue === (profile.timezone ?? resolveUserTimezone(profile))
                      }

                      onClick={async () => {
                        setTimezoneSaving(true);

                        try {
                          await getSupabaseClient()
                            .from('profiles')

                            .update({ timezone: timezoneValue })

                            .eq('id', profile.id);

                          useAuthStore.setState((state) => {
                            if (state.profile) {
                              state.profile = {
                                ...state.profile,

                                timezone: timezoneValue,
                              };
                            }
                          });

                          pushToast(
                            isEnglishCopy ? 'Timezone updated' : 'タイムゾーンを更新しました',

                            'success',
                          );
                        } catch (err) {
                          pushToast(
                            (isEnglishCopy
                              ? 'Failed to update timezone: '
                              : 'タイムゾーンの更新に失敗しました: ') +
                              (err instanceof Error ? err.message : String(err)),

                            'error',
                          );
                        } finally {
                          setTimezoneSaving(false);
                        }
                      }}
                    >
                      {timezoneSaving ? '...' : isEnglishCopy ? 'Save' : '保存'}
                    </button>
                  </div>
                </div>

                {/* メールアドレス */}

                <div className="flex justify-between items-center text-sm pt-3 border-t border-slate-700/50">
                  <span className="text-gray-400">
                    {isEnglishCopy ? 'Email' : 'メールアドレス'}
                  </span>

                  <span className="font-medium text-xs truncate ml-4 max-w-[200px]">
                    {profile.email}
                  </span>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-700/50">
                  <label htmlFor="newEmail" className="text-xs text-gray-400">
                    {isEnglishCopy ? 'Change Email' : 'メールアドレス変更'}
                  </label>

                  <div className="flex gap-2">
                    <input
                      id="newEmail"

                      type="email"

                      className="flex-1 p-2 rounded-lg bg-slate-700 text-sm focus:outline-none focus:ring-1 focus:ring-primary-400"

                      value={newEmail}

                      onChange={(e) => setNewEmail(e.target.value)}

                      placeholder={isEnglishCopy ? 'New email address' : '新しいメールアドレス'}

                      disabled={emailUpdating || emailChangePendingAddress != null}
                    />

                    <button
                      type="button"

                      className="px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs text-gray-200 transition-colors disabled:opacity-50 whitespace-nowrap"

                      disabled={
                        emailUpdating ||
                        emailChangePendingAddress != null ||
                        !newEmail.trim() ||
                        newEmail.trim() === profile?.email
                      }

                      onClick={async () => {
                        const email = newEmail.trim();

                        if (!email) {
                          setEmailMessage(
                            isEnglishCopy
                              ? 'Please enter an email address'
                              : 'メールアドレスを入力してください',
                          );

                          return;
                        }

                        if (email === profile?.email) {
                          setEmailMessage(
                            isEnglishCopy
                              ? 'Same as current email'
                              : '現在のメールアドレスと同じです',
                          );

                          return;
                        }

                        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

                        if (!emailRegex.test(email)) {
                          setEmailMessage(
                            isEnglishCopy
                              ? 'Please enter a valid email address'
                              : '有効なメールアドレスを入力してください',
                          );

                          return;
                        }

                        setEmailUpdating(true);

                        setEmailMessage('');

                        try {
                          const result = await updateEmail(email, isEnglishCopy);

                          setEmailMessage(result.message);

                          if (result.success) {
                            setEmailChangePendingAddress(email);

                            setEmailOtpCode('');
                          }
                        } catch (err) {
                          setEmailMessage(
                            (isEnglishCopy ? 'Failed to send code: ' : '送信に失敗しました: ') +
                              (err instanceof Error ? err.message : String(err)),
                          );
                        } finally {
                          setEmailUpdating(false);
                        }
                      }}
                    >
                      {emailUpdating ? '...' : isEnglishCopy ? 'Send code' : 'コードを送信'}
                    </button>
                  </div>

                  {emailChangePendingAddress != null && (
                    <div className="space-y-2 mt-3 p-3 rounded-lg bg-slate-900/50 border border-slate-600/50">
                      <p className="text-xs text-gray-400">
                        {isEnglishCopy ? 'Sent to' : '送信先'}:{' '}
                        <span className="text-gray-200 font-medium">
                          {emailChangePendingAddress}
                        </span>
                      </p>

                      <label htmlFor="emailOtp" className="text-xs text-gray-400">
                        {isEnglishCopy ? '6-digit code' : '6桁の確認コード'}
                      </label>

                      <div className="flex gap-2 flex-wrap">
                        <input
                          id="emailOtp"

                          type="text"

                          inputMode="numeric"

                          autoComplete="one-time-code"

                          maxLength={6}

                          className="flex-1 min-w-[8rem] p-2 rounded-lg bg-slate-700 text-sm tracking-widest focus:outline-none focus:ring-1 focus:ring-primary-400"

                          value={emailOtpCode}

                          onChange={(e) =>
                            setEmailOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }

                          placeholder={isEnglishCopy ? '000000' : '000000'}

                          disabled={emailOtpVerifying}
                        />

                        <button
                          type="button"

                          className="px-3 py-2 rounded-lg bg-primary-600 hover:bg-primary-500 text-xs text-white transition-colors disabled:opacity-50 whitespace-nowrap"

                          disabled={emailOtpVerifying || emailOtpCode.replace(/\s/g, '').length < 6}

                          onClick={async () => {
                            const pending = emailChangePendingAddress;

                            if (!pending) return;

                            setEmailOtpVerifying(true);

                            setEmailMessage('');

                            try {
                              const result = await verifyEmailChangeOtp(
                                pending,

                                emailOtpCode,

                                isEnglishCopy,
                              );

                              setEmailMessage(result.message);

                              if (result.success) {
                                pushToast(
                                  isEnglishCopy ? 'Email updated' : 'メールアドレスを更新しました',

                                  'success',
                                );

                                setEmailChangePendingAddress(null);

                                setNewEmail('');

                                setEmailOtpCode('');
                              }
                            } catch (err) {
                              setEmailMessage(
                                (isEnglishCopy ? 'Verification failed: ' : '確認に失敗しました: ') +
                                  (err instanceof Error ? err.message : String(err)),
                              );
                            } finally {
                              setEmailOtpVerifying(false);
                            }
                          }}
                        >
                          {emailOtpVerifying ? '...' : isEnglishCopy ? 'Verify' : '確認'}
                        </button>
                      </div>

                      <div className="flex gap-2 flex-wrap">
                        <button
                          type="button"

                          className="text-xs text-primary-300 hover:underline disabled:opacity-50"

                          disabled={emailUpdating || emailOtpVerifying}

                          onClick={async () => {
                            const pending = emailChangePendingAddress;

                            if (!pending) return;

                            setEmailUpdating(true);

                            setEmailMessage('');

                            try {
                              const result = await updateEmail(pending, isEnglishCopy);

                              setEmailMessage(result.message);
                            } finally {
                              setEmailUpdating(false);
                            }
                          }}
                        >
                          {isEnglishCopy ? 'Resend code' : 'コードを再送信'}
                        </button>

                        <button
                          type="button"

                          className="text-xs text-gray-400 hover:underline"

                          disabled={emailOtpVerifying}

                          onClick={() => {
                            setEmailChangePendingAddress(null);

                            setEmailOtpCode('');

                            setEmailMessage('');
                          }}
                        >
                          {isEnglishCopy ? 'Cancel' : 'キャンセル'}
                        </button>
                      </div>
                    </div>
                  )}

                  {emailMessage && (
                    <div
                      className={`text-xs p-2 rounded-lg ${
                        emailMessage.includes('送信しました') ||
                        emailMessage.includes('verification code') ||
                        emailMessage.includes('更新しました') ||
                        emailMessage.includes('updated')
                          ? 'text-green-400 bg-green-900/20'
                          : 'text-red-400 bg-red-900/20'
                      }`}
                    >
                      {emailMessage}
                    </div>
                  )}
                </div>
              </div>

              {/* あなたのプラン */}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold">
                    {isEnglishCopy ? 'Your Plan' : 'あなたのプラン'}
                  </h3>

                  <button
                    type="button"

                    className="btn btn-xs btn-ghost gap-1.5 text-gray-400 hover:text-gray-200 shrink-0"

                    disabled={billingRefreshing || billingActionLoading !== null}

                    onClick={() => void handleRefreshBillingStatus()}

                    aria-label={isEnglishCopy ? 'Refresh plan status' : 'プラン状態を更新'}
                  >
                    <FaSyncAlt
                      className={`w-3 h-3 ${billingRefreshing ? 'animate-spin' : ''}`}

                      aria-hidden
                    />

                    <span>
                      {billingRefreshing
                        ? isEnglishCopy
                          ? 'Updating…'
                          : '更新中…'
                        : isEnglishCopy
                          ? 'Refresh'
                          : '状態を更新'}
                    </span>
                  </button>
                </div>

                <div className="bg-slate-800 p-4 rounded-lg space-y-2">
                  <div className="flex justify-between items-center">
                    <span>{isEnglishCopy ? 'Current Plan' : 'ご利用中のプラン'}</span>

                    <span className="font-semibold text-primary-400">{displayPlanLabel}</span>
                  </div>

                  {periodEndLabel && showBillingSchedule && !isCancelledGrace && (
                    <p className="text-xs text-gray-400">
                      {isEnglishCopy
                        ? `Next renewal: ${periodEndLabel}`
                        : `次回更新日: ${periodEndLabel}`}
                    </p>
                  )}

                  {showBillingSchedule && !isCancelledGrace && nextBillingLabel && (
                    <p className="text-xs text-gray-400">
                      {isEnglishCopy
                        ? `Next charge: ${nextBillingLabel}`
                        : `次回請求額: ${nextBillingLabel}`}
                    </p>
                  )}

                  {pendingPlanCode && pendingEffectiveLabel && pendingIntervalLabel && (
                    <p className="text-xs text-blue-200">
                      {isEnglishCopy
                        ? `Switching to ${pendingIntervalLabel} on ${pendingEffectiveLabel}`
                        : `${pendingEffectiveLabel}から${pendingIntervalLabel}に切り替わります`}
                    </p>
                  )}

                  {pendingPlanCode && nextBillingLabel && (
                    <p className="text-xs text-gray-400">
                      {isEnglishCopy
                        ? `Next charge: ${nextBillingLabel}`
                        : `次回請求額: ${nextBillingLabel}`}
                    </p>
                  )}

                  {pendingPlanCode && (
                    <p className="text-xs text-gray-400">
                      {isEnglishCopy ? 'No additional charge today' : '本日の追加請求：なし'}
                    </p>
                  )}

                  {cancelEffectiveLabel && (isCancelledGrace || isCancelScheduled) && (
                    <p className="text-xs text-amber-300">
                      {isEnglishCopy
                        ? `Access until: ${cancelEffectiveLabel}`
                        : `利用期限: ${cancelEffectiveLabel}（解約予定）`}
                    </p>
                  )}

                  {checkoutRejection && (
                    <div
                      role="alert"
                      className="rounded-lg border border-rose-500/45 bg-rose-950/35 p-3 text-xs text-rose-100 space-y-1.5 mt-2"
                    >
                      <p className="font-semibold text-rose-200">
                        {checkoutRejection.code === 'unsupported_region_tax'
                          ? isEnglishCopy
                            ? 'Payment canceled: unsupported billing region'
                            : '決済は自動キャンセルされました（対象外地域）'
                          : isEnglishCopy
                            ? 'Payment canceled: region mismatch'
                            : '決済は自動キャンセルされました（地域不一致）'}
                      </p>
                      <p className="leading-relaxed">
                        {checkoutRejection.code === 'unsupported_region_tax'
                          ? isEnglishCopy
                            ? UNSUPPORTED_WEB_CHECKOUT_REGION_COPY.messageEn
                            : UNSUPPORTED_WEB_CHECKOUT_REGION_COPY.messageJa
                          : isEnglishCopy
                            ? 'Your billing address or card country did not match your account checkout region, so the subscription was automatically canceled.'
                            : '請求先住所またはカード発行国がアカウントの決済地域と一致しなかったため、サブスクリプションを自動キャンセルしました。'}
                        {checkoutRejection.refunded
                          ? isEnglishCopy
                            ? ' A full refund has been issued.'
                            : ' お支払い済み金額の返金処理も完了しています。'
                          : ''}
                      </p>
                    </div>
                  )}

                  {!isPremiumMember && !showAppleBillingNotice && isTaxUnsupportedRegion && (
                    <div
                      role="alert"
                      className="rounded-lg border border-amber-500/45 bg-amber-950/35 p-3 text-xs text-amber-100 space-y-1 mt-2"
                    >
                      <p className="font-semibold text-amber-200">
                        {isEnglishCopy
                          ? `Web checkout unavailable (${effectiveBillingCountry ?? 'Unsupported region'})`
                          : `Web 決済対象外地域（${effectiveBillingCountry ?? '非対応地域'}）`}
                      </p>
                      <p className="leading-relaxed">
                        {isEnglishCopy
                          ? UNSUPPORTED_WEB_CHECKOUT_REGION_COPY.messageEn
                          : UNSUPPORTED_WEB_CHECKOUT_REGION_COPY.messageJa}
                      </p>
                    </div>
                  )}

                  {!isPremiumMember && !showAppleBillingNotice && (
                    <button
                      type="button"

                      className="w-full py-2.5 rounded-lg font-semibold text-sm bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black transition-all duration-200 mt-2 disabled:opacity-50"

                      disabled={isTaxUnsupportedRegion}

                      onClick={() =>
                        navigateToInAppPricing({
                          plan: 'bundle_monthly',
                          source: 'account_modal',
                          returnTo: '/main/account',
                        })
                      }
                    >
                      {isEnglishCopy ? 'Subscribe to Premium' : 'プレミアムに登録する'}
                    </button>
                  )}

                  {showAppleBillingNotice && (
                    <div className="bg-orange-900/20 rounded-lg p-3 border border-orange-700/30 mt-2">
                      <p className="text-sm text-orange-200 font-semibold mb-1">
                        {isEnglishCopy ? 'Subscribed via iOS app' : 'iOS版アプリでサブスクリプション契約中'}
                      </p>

                      <p className="text-xs text-gray-300 leading-relaxed">
                        {isEnglishCopy
                          ? 'Your subscription is active through the iOS app. Please manage or upgrade to Premium + Coaching inside the iOS app, or via Settings → Apple ID → Subscriptions.'
                          : 'iOS版アプリでサブスクリプション契約中のため、上位プラン（プレミアム＋コーチング）への変更や管理は iOS アプリ内、または端末の 設定 → Apple ID → サブスクリプション から行ってください。'}
                      </p>
                    </div>
                  )}

                  {(showLemonBillingPortal || showStripeBillingPortal || hasDoubleRenewalRisk) && (
                    <div className="bg-blue-900/20 rounded-lg p-3 border border-blue-700/30 mt-2 space-y-2">
                      {hasDoubleRenewalRisk && (
                        <div
                          role="alert"
                          className="rounded border border-amber-500/50 bg-amber-950/40 px-2.5 py-2 text-xs text-amber-100"
                        >
                          {isEnglishCopy
                            ? 'Both legacy and new renewal schedules are active. Cancellation is not yet complete until both are confirmed stopped. Please contact support.'
                            : '旧契約と新契約の両方で更新が有効です。双方の停止確認が完了するまで解約完了ではありません。サポートまでご連絡ください。'}
                        </div>
                      )}
                      <p className="text-sm text-blue-200 font-semibold mb-1">
                        {billingPayload?.provider === 'stripe'
                          ? isEnglishCopy
                            ? 'Web billing (Stripe)'
                            : 'Web課金（Stripe）'
                          : isEnglishCopy
                            ? 'Web billing (Lemon Squeezy)'
                            : 'Web課金（Lemon Squeezy）'}
                      </p>

                      {showChangeToMonthly && (
                        <button
                          type="button"

                          className="btn btn-sm btn-outline w-full"

                          disabled={billingActionLoading !== null}

                          onClick={() => void handleChangePlan('monthly')}
                        >
                          {billingActionLoading === 'change_monthly'
                            ? isEnglishCopy
                              ? 'Processing…'
                              : '処理中…'
                            : isEnglishCopy
                              ? 'Switch to monthly plan'
                              : '月額プランに変更する'}
                        </button>
                      )}

                      {canCancelPendingPlanChange && pendingIntervalLabel && (
                        <button
                          type="button"

                          className="btn btn-sm btn-outline w-full"

                          disabled={billingActionLoading !== null}

                          onClick={() => void handleCancelPendingPlanChange()}
                        >
                          {billingActionLoading === 'cancel_pending'
                            ? isEnglishCopy
                              ? 'Processing…'
                              : '処理中…'
                            : isEnglishCopy
                              ? `Cancel switch to ${pendingIntervalLabel}`
                              : `${pendingIntervalLabel}への変更を取り消す`}
                        </button>
                      )}

                      {canResume && (
                        <button
                          type="button"

                          className="btn btn-sm btn-primary w-full"

                          disabled={billingActionLoading !== null}

                          onClick={() => void handleResumeSubscription()}
                        >
                          {billingActionLoading === 'resume'
                            ? isEnglishCopy
                              ? 'Processing…'
                              : '処理中…'
                            : isEnglishCopy
                              ? 'Resume subscription'
                              : '解約を取り消す'}
                        </button>
                      )}

                      {canCancelSubscription && (
                        <button
                          type="button"

                          className="btn btn-sm btn-outline w-full text-red-300 border-red-700/50"

                          disabled={billingActionLoading !== null}

                          onClick={() => setShowCancelConfirm(true)}
                        >
                          {billingActionLoading === 'cancel'
                            ? isEnglishCopy
                              ? 'Processing…'
                              : '処理中…'
                            : isEnglishCopy
                              ? 'Cancel subscription'
                              : '解約する'}
                        </button>
                      )}

                      {canManagePayment && (
                        <button
                          type="button"

                          className="btn btn-sm btn-outline w-full"

                          disabled={billingActionLoading !== null}

                          onClick={() => void openBillingLink('payment_method')}
                        >
                          {billingActionLoading === 'payment_method'
                            ? isEnglishCopy
                              ? 'Opening…'
                              : '開いています…'
                            : isEnglishCopy
                              ? 'Update payment method'
                              : '支払い方法を変更する'}
                        </button>
                      )}
                    </div>
                  )}

                  {!isIOSWebView() && !showAppleBillingNotice && (
                    <div className="pt-2 border-t border-slate-700/60 mt-2 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-gray-400">
                        <span>
                          {isEnglishCopy ? 'Billing region / currency' : '居住国・課金通貨'}
                        </span>
                        <span className="text-gray-200 font-medium">
                          {normalizedProfileCountry ?? (isEnglishCopy ? 'Unset' : '未設定')} /{' '}
                          {billingCurrency}
                        </span>
                      </div>

                      {canSyncBillingRegion && (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline w-full mt-1"
                          disabled={billingActionLoading !== null}
                          onClick={() => void handleSyncBillingRegion()}
                        >
                          {billingActionLoading === 'sync_billing_region'
                            ? isEnglishCopy
                              ? 'Updating…'
                              : '更新中…'
                            : isEnglishCopy
                              ? `Sync to current region (${normalizedGeoCountry} / ${expectedSyncCurrency})`
                              : `現在の地域（${normalizedGeoCountry} / ${expectedSyncCurrency}）に合わせる`}
                        </button>
                      )}
                    </div>
                  )}

                  {showCoachingSection && billingPayload && (
                      <div className="bg-emerald-900/20 rounded-lg p-3 border border-emerald-700/30 mt-2 space-y-2">
                        <p className="text-sm text-emerald-200 font-semibold mb-1">
                          {isEnglishCopy ? 'Premium + Coaching' : '上位プラン（プレミアム＋コーチング）'}
                        </p>

                        {billingPayload.coaching_subscription ? (
                          <>
                            {(() => {
                              const coachingSub = billingPayload.coaching_subscription;
                              const pendingCancel =
                                coachingSub.pending_cancel_effective_at != null ||
                                coachingSub.entitlement_state === 'cancelled_but_active_until_end';

                              if (coachingSub.entitlement_state === 'payment_issue_no_access') {
                                return (
                                  <p className="text-xs text-red-300">
                                    {isEnglishCopy
                                      ? 'Coaching billing failed. Update payment to restore access.'
                                      : 'コーチングのお支払いに問題があります。支払い情報を更新してください。'}
                                  </p>
                                );
                              }

                              if (coachingSub.entitlement_state === 'payment_issue_with_access') {
                                return (
                                  <p className="text-xs text-amber-300">
                                    {isEnglishCopy
                                      ? 'There is a payment issue on coaching. Please update your payment method.'
                                      : 'コーチングのお支払いに問題があります。支払い情報を更新してください。'}
                                  </p>
                                );
                              }

                              if (pendingCancel) {
                                return (
                                  <p className="text-xs text-gray-400">
                                    {isEnglishCopy
                                      ? 'Coaching cancellation is scheduled for the end of the current period.'
                                      : 'コーチングは現在の請求期間の終了時に解約されます。'}
                                  </p>
                                );
                              }

                                return (
                                  <p className="text-xs text-gray-400">
                                    {coachingSub.provider === 'apple'
                                      ? isEnglishCopy
                                        ? 'Managed via the iOS app / Apple ID Subscriptions.'
                                        : 'iOS アプリ内（Apple ID サブスクリプション）で管理中です。'
                                      : coachingSub.is_bundled_with_premium
                                        ? isEnglishCopy
                                          ? `Premium + Coaching is billed monthly as one subscription${nextBillingLabel ? ` (${nextBillingLabel})` : ''}.`
                                          : `プレミアム＋コーチングを月額合計でまとめて請求中です${nextBillingLabel ? `（${nextBillingLabel}）` : ''}。`
                                        : isEnglishCopy
                                          ? 'Coaching upgrade is active alongside your Premium subscription.'
                                          : 'プレミアム契約にコーチングを追加して利用中です。'}
                                  </p>
                                );
                            })()}

                            {(() => {
                              const coachingSub = billingPayload.coaching_subscription;
                              const coachingPendingCancel =
                                coachingSub.pending_cancel_effective_at != null ||
                                coachingSub.entitlement_state === 'cancelled_but_active_until_end';
                              const hideCoachingSchedule =
                                coachingSub.entitlement_state === 'payment_issue_no_access';
                              if (hideCoachingSchedule) return null;

                              const periodEnd = coachingPendingCancel
                                ? (coachingSub.pending_cancel_effective_at ??
                                  coachingSub.current_period_ends_at)
                                : coachingSub.current_period_ends_at;
                              const periodEndLabel = formatPeriodEnd(periodEnd);
                              const coachingCurrency = coachingSub.billing_currency;
                              const coachingNextAmount =
                                coachingCurrency === 'USD'
                                  ? coachingSub.next_billing_amount_usd
                                  : coachingSub.next_billing_amount_jpy;
                              const showCoachingNextAmount =
                                !coachingSub.is_bundled_with_premium &&
                                !coachingPendingCancel &&
                                coachingSub.provider !== 'apple' &&
                                coachingNextAmount != null;

                              if (!periodEndLabel && !showCoachingNextAmount) return null;

                              return (
                                <>
                                  {periodEndLabel && (
                                    <p className="text-xs text-gray-400">
                                      {coachingPendingCancel
                                        ? isEnglishCopy
                                          ? `Coaching ends: ${periodEndLabel}`
                                          : `コーチング終了日: ${periodEndLabel}`
                                        : isEnglishCopy
                                          ? `Next renewal: ${periodEndLabel}`
                                          : `次回更新日: ${periodEndLabel}`}
                                    </p>
                                  )}
                                  {showCoachingNextAmount && coachingNextAmount != null && (
                                    <p className="text-xs text-gray-400">
                                      {isEnglishCopy
                                        ? `Next charge: ${formatBillingAmountValue(coachingNextAmount, 'core_monthly', localeCode, coachingCurrency)}`
                                        : `次回請求額: ${formatBillingAmountValue(coachingNextAmount, 'core_monthly', localeCode, coachingCurrency)}`}
                                    </p>
                                  )}
                                </>
                              );
                            })()}

                            {billingPayload.coaching_subscription.can_resume &&
                              billingPayload.coaching_subscription.provider === 'stripe' && (
                              <button
                                type="button"
                                className="btn btn-sm btn-primary w-full"
                                disabled={billingActionLoading !== null}
                                onClick={() => void handleResumeCoachingSubscription()}
                              >
                                {billingActionLoading === 'coaching_resume'
                                  ? isEnglishCopy
                                    ? 'Processing…'
                                    : '処理中…'
                                  : isEnglishCopy
                                    ? 'Resume coaching'
                                    : 'コーチングの解約を取り消す'}
                              </button>
                            )}

                            {billingPayload.coaching_subscription.can_cancel &&
                              billingPayload.coaching_subscription.provider === 'stripe' && (
                              <button
                                type="button"
                                className="btn btn-sm btn-outline w-full text-red-300 border-red-700/50"
                                disabled={billingActionLoading !== null}
                                onClick={() => setShowCoachingCancelConfirm(true)}
                              >
                                {billingActionLoading === 'coaching_cancel'
                                  ? isEnglishCopy
                                    ? 'Processing…'
                                    : '処理中…'
                                  : isEnglishCopy
                                    ? 'Cancel coaching'
                                    : 'コーチングを解約する'}
                              </button>
                            )}

                            {billingPayload.coaching_subscription.can_manage_payment &&
                              billingPayload.coaching_subscription.provider === 'stripe' &&
                              !isIOSWebView() &&
                              !showStripeBillingPortal && (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline w-full"
                                  disabled={billingActionLoading !== null}
                                  onClick={() => void handleCoachingPaymentMethod()}
                                >
                                  {billingActionLoading === 'coaching_payment'
                                    ? isEnglishCopy
                                      ? 'Opening…'
                                      : '開いています…'
                                    : isEnglishCopy
                                      ? 'Update coaching payment method'
                                      : 'コーチングの支払い方法を変更する'}
                                </button>
                              )}
                          </>
                        ) : (
                          <>
                            <p className="text-xs text-gray-300 leading-relaxed">
                              {isEnglishCopy
                                ? billingCurrency === 'USD'
                                  ? 'Upgrade your monthly Premium plan to Premium + Coaching ($59.99/month). The prorated difference for the remaining period is billed immediately.'
                                  : 'Upgrade your monthly Premium plan to Premium + Coaching (¥9,960/month, tax incl.). The prorated difference for the remaining period is billed immediately.'
                                : billingCurrency === 'USD'
                                  ? '上位プラン（プレミアム＋コーチング：月額$59.99）へ即時アップグレードできます。初回は残期間分の差額のみ日割り請求されます。'
                                  : '上位プラン（プレミアム＋コーチング：月額9,960円・税込）へ即時アップグレードできます。初回は残期間分の差額のみ日割り請求されます。'}
                            </p>

                            {!isIOSWebView() ? (
                              <button
                                type="button"
                                className="btn btn-sm btn-outline w-full"
                                onClick={() => {
                                  window.location.hash = '#coaching-info';
                                }}
                              >
                                {isEnglishCopy
                                  ? 'Upgrade to Premium + Coaching →'
                                  : '上位プランの詳細・アップグレード →'}
                              </button>
                            ) : (
                              <p className="text-xs text-amber-300">
                                {isEnglishCopy
                                  ? 'Manage your plan inside the iOS app or via Settings → Apple ID → Subscriptions.'
                                  : '上位プランへの変更・管理は iOS アプリ内、または設定 → Apple ID → サブスクリプションから行ってください。'}
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    )}

                  {showLemonBillingHistory && (
                    <div className="bg-blue-900/20 rounded-lg p-3 border border-blue-700/30 mt-2 space-y-2">
                      <p className="text-sm text-blue-200 font-semibold mb-1">
                        {isEnglishCopy
                          ? 'Web billing history (Lemon Squeezy)'
                          : 'Web課金の請求履歴（Lemon Squeezy）'}
                      </p>

                      <button
                        type="button"

                        className="btn btn-sm btn-outline w-full"

                        disabled={billingActionLoading !== null || invoicesLoading}

                        onClick={() => void handleToggleInvoices()}
                      >
                        {invoicesLoading
                          ? isEnglishCopy
                            ? 'Loading…'
                            : '読み込み中…'
                          : isEnglishCopy
                            ? invoicesExpanded
                              ? 'Hide billing history'
                              : 'View billing history'
                            : invoicesExpanded
                              ? '請求履歴を閉じる'
                              : '請求履歴を見る'}
                      </button>

                      {invoicesExpanded && (
                        <div className="rounded-lg border border-blue-700/20 bg-slate-900/40 p-2 space-y-2">
                          {invoicesLoading && (
                            <p className="text-xs text-gray-400">
                              {isEnglishCopy ? 'Loading…' : '読み込み中…'}
                            </p>
                          )}

                          {!invoicesLoading && invoicesError && (
                            <p className="text-xs text-red-300">
                              {isEnglishCopy
                                ? 'Failed to load billing history'
                                : '請求履歴を取得できませんでした'}
                            </p>
                          )}

                          {!invoicesLoading && !invoicesError && invoices?.length === 0 && (
                            <p className="text-xs text-gray-400">
                              {isEnglishCopy
                                ? 'No billing history yet'
                                : '請求履歴はまだありません'}
                            </p>
                          )}

                          {!invoicesLoading &&
                            !invoicesError &&
                            invoices &&
                            invoices.length > 0 && (
                              <ul className="space-y-2">
                                {invoices.map((invoice) => {
                                  const dateLabel = formatPeriodEnd(invoice.created_at);

                                  const invoicePlanLabel = invoice.plan_code
                                    ? getPlanIntervalLabel(
                                        invoice.plan_code,

                                        isEnglishCopy ? 'en' : 'ja',
                                      )
                                    : null;

                                  const statusLabel = (() => {
                                    if (!invoice.status) return invoice.status_formatted;

                                    const normalized = invoice.status.toLowerCase();

                                    if (isEnglishCopy) {
                                      if (normalized === 'paid') return 'Paid';

                                      if (normalized === 'refunded') return 'Refunded';

                                      if (normalized === 'pending') return 'Pending';

                                      if (normalized === 'failed') return 'Failed';

                                      return invoice.status;
                                    }

                                    return invoice.status_formatted ?? invoice.status;
                                  })();

                                  return (
                                    <li
                                      key={invoice.id}

                                      className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-gray-300 border-b border-slate-700/50 pb-2 last:border-0 last:pb-0"
                                    >
                                      <div className="space-y-0.5">
                                        {dateLabel && <p className="text-gray-200">{dateLabel}</p>}

                                        {invoicePlanLabel && (
                                          <p className="text-gray-300">{invoicePlanLabel}</p>
                                        )}

                                        {invoice.total_formatted && (
                                          <p className="text-gray-300">{invoice.total_formatted}</p>
                                        )}

                                        {statusLabel && (
                                          <p className="text-gray-400">{statusLabel}</p>
                                        )}
                                      </div>

                                      {invoice.invoice_url && (
                                        <a
                                          href={invoice.invoice_url}

                                          target="_blank"

                                          rel="noopener noreferrer"

                                          className="text-blue-300 hover:text-blue-200 underline shrink-0"
                                        >
                                          {isEnglishCopy ? 'Receipt' : '領収書'}
                                        </a>
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* 退会（アカウント削除） */}

              <div className="space-y-2 border-t border-slate-700 pt-4">
                <h3 className="text-lg font-semibold text-red-400">
                  {isEnglishCopy ? 'Delete Account' : '退会（アカウント削除）'}
                </h3>

                <p className="text-xs text-gray-400">
                  {isEnglishCopy
                    ? 'Deleting your account will prevent you from logging in. Public data will be anonymized as "Deleted User". You must be on the Free plan to delete your account.'
                    : '退会するとログインできなくなります。公開データは「退会ユーザー」として匿名化されます。退会はフリープランのみ可能です。'}
                </p>

                {!canWithdrawAccount && (
                  <p className="text-xs text-amber-400">
                    {hasActiveCoachingSubscription && !isPremiumMember
                      ? isEnglishCopy
                        ? 'You still have an active coaching subscription. Cancel coaching first, then delete your account after the coaching period ends.'
                        : '個別コーチング契約が残っているため退会できません。先にコーチングを解約のうえ、利用期間終了後に退会してください。'
                      : isPremiumMember
                        ? isEnglishCopy
                          ? 'Your subscription period has not ended yet. Please cancel first and wait until your plan expires.'
                          : 'まだサブスクリプションの利用期間が残っているため、退会できません。先に解約のうえ、利用期間終了後に退会してください。'
                        : isEnglishCopy
                          ? 'Your account is not on the Free plan yet. Use Refresh to update your plan status, then try again after it shows Free.'
                          : 'まだフリープランではないため、退会できません。「状態を更新」でプラン表示を確認し、フリーになってから退会してください。'}
                  </p>
                )}

                <div className="flex gap-2">
                  <button
                    className={`btn btn-sm ${canWithdrawAccount ? 'btn-danger' : 'btn-secondary'}`}

                    disabled={!canWithdrawAccount}

                    onClick={async () => {
                      if (
                        !confirm(
                          isEnglishCopy
                            ? 'Are you sure you want to delete your account? This action cannot be undone.'
                            : '本当に退会しますか？この操作は取り消せません。',
                        )
                      )
                        return;

                      try {
                        const response = await fetch('/.netlify/functions/deleteAccount', {
                          method: 'POST',

                          headers: {
                            'Content-Type': 'application/json',

                            Authorization: (() => {
                              try {
                                return `Bearer ${useAuthStore.getState().session?.access_token || ''}`;
                              } catch {
                                return '';
                              }
                            })(),
                          },
                        });

                        if (response.ok) {
                          // 退会成功時は即座にログアウトしてから退会完了ページへリダイレクト

                          // サーバー側でセッションは無効化されているが、クライアント側のストアもクリアする

                          await logout();

                          window.location.href = '/withdrawal-complete';
                        } else {
                          const err = await response.json().catch(() => ({
                            error: isEnglishCopy
                              ? 'Failed to delete account'
                              : '退会に失敗しました',
                          }));

                          const errorMessage = err.details
                            ? `${err.error}: ${err.details}`
                            : err.error;

                          alert(
                            errorMessage ||
                              (isEnglishCopy ? 'Failed to delete account' : '退会に失敗しました'),
                          );
                        }
                      } catch (e) {
                        alert(
                          isEnglishCopy
                            ? 'An error occurred while deleting account'
                            : '退会処理中にエラーが発生しました',
                        );
                      }
                    }}

                    title={
                      !canWithdrawAccount
                        ? hasActiveCoachingSubscription && !isPremiumMember
                          ? isEnglishCopy
                            ? 'Cancel coaching first, then delete your account after coaching ends.'
                            : 'コーチングを解約し、利用期間終了後に退会してください。'
                          : isPremiumMember
                            ? isEnglishCopy
                              ? 'Your subscription period has not ended yet. Please cancel first.'
                              : 'まだサブスクリプションの利用期間が残っています。先に解約してください。'
                            : isEnglishCopy
                              ? 'You must be on the Free plan to delete your account.'
                              : 'フリープランになるまで退会できません。'
                        : ''
                    }
                  >
                    {isEnglishCopy ? 'Delete Account' : '退会する'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-center text-sm">
              {isEnglishCopy
                ? 'Could not retrieve profile information.'
                : 'プロフィール情報が取得できませんでした。'}
            </p>
          )}
        </div>

        <div className="mt-8 w-full max-w-md space-y-3">
          <a
            href="/contact"

            className="btn btn-sm btn-outline w-full block text-center"
          >
            {isEnglishCopy ? 'Contact Us' : 'お問い合わせ'}
          </a>

          <button
            className="btn btn-sm btn-outline w-full"

            onClick={async () => {
              await logout();

              window.location.href = '/';
            }}
          >
            {isEnglishCopy ? 'Log Out' : 'ログアウト'}
          </button>
        </div>
      </div>

      <PlanChangeConfirmModal
        open={planChangeTarget !== null}

        target="monthly"

        periodEndLabel={periodEndLabel}

        isEnglishCopy={isEnglishCopy}

        billingCurrency={billingCurrency}

        provider={billingPayload?.provider ?? null}

        loading={billingActionLoading === 'change_monthly'}

        onClose={() => setPlanChangeTarget(null)}

        onConfirm={() => void confirmPlanChange()}
      />

      <CancelSubscriptionConfirmModal
        open={showCancelConfirm}

        periodEndLabel={periodEndLabel}

        pendingPlanCode={pendingPlanCode}

        hasBundledCoaching={hasBundledCoaching}

        isEnglishCopy={isEnglishCopy}

        loading={billingActionLoading === 'cancel'}

        onClose={() => setShowCancelConfirm(false)}

        onConfirm={() => void handleConfirmCancelSubscription()}
      />

      <CancelSubscriptionConfirmModal
        open={showCoachingCancelConfirm}

        periodEndLabel={formatPeriodEnd(
          billingPayload?.coaching_subscription?.pending_cancel_effective_at ??
            billingPayload?.coaching_subscription?.current_period_ends_at ??
            null,
        )}

        pendingPlanCode={null}

        productKind="coaching"

        isEnglishCopy={isEnglishCopy}

        loading={billingActionLoading === 'coaching_cancel'}

        onClose={() => setShowCoachingCancelConfirm(false)}

        onConfirm={() => void handleConfirmCancelCoachingSubscription()}
      />
    </div>
  );
};

export default AccountPage;
