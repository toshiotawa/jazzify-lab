import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaTag } from 'react-icons/fa';
import GameHeader from '@/components/ui/GameHeader';
import { useAppRouteOpen } from '@/hooks/useAppRouteOpen';
import { fetchOwnCoachingEntitlementState } from '@/platform/supabaseCoaching';
import { fetchActiveBillingCampaigns } from '@/platform/supabaseBillingCampaigns';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import {
  campaignDisplayTexts,
  selectMatchingBillingCampaign,
  type ActiveBillingCampaign,
} from '@/utils/billingCampaigns';
import {
  hasBillingRegionMismatch,
  isWebCheckoutBlockedByTaxRegion,
  resolveDisplayBillingCurrency,
  resolveEffectiveBillingCountry,
  shouldUseStripePremiumWebCheckout,
} from '@/utils/billingCurrency';
import {
  normalizeIsoCountryCode,
  UNSUPPORTED_WEB_CHECKOUT_REGION_COPY,
} from '@/utils/managedPaymentsCountries';
import { canAccessCoaching } from '@/utils/coachingAccess';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import { isIOSWebView } from '@/utils/iosbridge';
import {
  BUNDLE_PRICING_JPY,
  BUNDLE_PRICING_USD,
  formatJpyAmount,
  formatUsdAmount,
} from '@/utils/premiumPricing';
import {
  changeStripePlan,
  createStripeCheckoutSession,
  isRegionMismatchBlockCode,
  previewStripeCoachingUpgrade,
  stripeCheckoutUserMessage,
  syncBillingRegion,
  type StripeCheckoutRegionBlockCode,
  type StripeUpgradePreview,
} from '@/utils/stripeBillingClient';
import { useBillingAwareMembership } from '@/utils/useBillingAwareMembership';
import { hasNonExpiredBillingProvider } from '@/utils/membershipDisplay';

const coachingCheckoutFlagEnabled =
  import.meta.env.VITE_ENABLE_STRIPE_COACHING_CHECKOUT === 'true';

const CoachingInfoPage: React.FC = () => {
  const open = useAppRouteOpen({ hash: '#coaching-info', path: '/main/coaching-info' });
  const navigate = useNavigate();
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((s) => s.country);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [syncingRegion, setSyncingRegion] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutErrorCode, setCheckoutErrorCode] = useState<
    StripeCheckoutRegionBlockCode | undefined
  >(undefined);
  const [redirectChecked, setRedirectChecked] = useState(false);
  const [campaigns, setCampaigns] = useState<ActiveBillingCampaign[]>([]);
  const [upgradePreview, setUpgradePreview] = useState<StripeUpgradePreview | null>(null);
  const [upgradeIdempotencyKey, setUpgradeIdempotencyKey] = useState<string | null>(null);
  const [upgradeSyncPending, setUpgradeSyncPending] = useState(false);

  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const localeCode = isEnglishCopy ? 'en' : 'ja';
  const { isPremiumMember, billingPayload, refetchBilling } =
    useBillingAwareMembership(localeCode);
  const billingCurrency = resolveDisplayBillingCurrency({
    profileBillingCurrency: profile?.billing_currency ?? billingPayload?.billing_currency ?? null,
    isEnglishCopy,
  });

  const normalizedGeoCountry = normalizeIsoCountryCode(geoCountry);
  const effectiveBillingCountry = resolveEffectiveBillingCountry(geoCountry, profile?.country);
  const isTaxUnsupportedRegion = isWebCheckoutBlockedByTaxRegion(geoCountry, profile?.country);
  const expectedSyncCurrency = normalizedGeoCountry === 'JP' ? 'JPY' : 'USD';
  const showRegionSyncButton =
    !isTaxUnsupportedRegion &&
    !isPremiumMember &&
    normalizedGeoCountry !== null &&
    (isRegionMismatchBlockCode(checkoutErrorCode) ||
      hasBillingRegionMismatch({
        country: profile?.country ?? null,
        billing_currency: profile?.billing_currency ?? null,
        geoCountry,
      }));

  const inAppBrowserOnly = isIOSWebView();
  const showAppleBillingNotice = hasNonExpiredBillingProvider(billingPayload, 'apple');
  const isApplePaymentRetry =
    showAppleBillingNotice && billingPayload?.entitlement_state === 'payment_issue_no_access';
  const useStripeCheckout = shouldUseStripePremiumWebCheckout({
    country: profile?.country ?? null,
    geoCountry: geoCountry ?? null,
    billing_currency: profile?.billing_currency ?? null,
    preferred_locale: profile?.preferred_locale ?? null,
    isEnglishCopy,
    billingCurrency,
    isIOSWebView: inAppBrowserOnly,
  });

  const trialUsed =
    profile?.lemon_trial_used === true ||
    profile?.stripe_trial_start != null ||
    billingPayload?.trial_used === true;

  const hasCoachingPaymentIssue =
    billingPayload?.coaching_subscription?.entitlement_state === 'payment_issue_no_access';
  const canStartCoaching = billingPayload?.can_start_coaching === true;
  const canStartCoachingCheckout =
    (coachingCheckoutFlagEnabled || profile?.isAdmin === true) &&
    !inAppBrowserOnly &&
    !showAppleBillingNotice;
  const showWebCoachingAddonCheckout = canStartCoachingCheckout && canStartCoaching;
  const showWebBundleCheckout =
    canStartCoachingCheckout &&
    !isPremiumMember &&
    useStripeCheckout &&
    billingPayload?.coaching_subscription == null;

  useEffect(() => {
    if (!open || !profile?.id) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const [entitlement, activeCampaigns] = await Promise.all([
          fetchOwnCoachingEntitlementState(),
          fetchActiveBillingCampaigns().catch((): ActiveBillingCampaign[] => []),
        ]);
        if (cancelled) {
          return;
        }
        setCampaigns(activeCampaigns);
        const hasCoaching =
          !profile.isAdmin &&
          !entitlement.failed &&
          canAccessCoaching({
            isAdmin: false,
            rank: profile.rank,
            coachingEntitlementState: entitlement.entitlementState,
          });
        if (hasCoaching) {
          navigate('/main/coaching', { replace: true });
        }
      } catch {
        // Keep page available with empty campaigns if entitlement check fails.
      } finally {
        if (!cancelled) {
          setRedirectChecked(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate, open, profile?.id, profile?.isAdmin, profile?.rank]);

  useEffect(() => {
    if (!open) {
      setRedirectChecked(false);
      setCheckoutError(null);
      setCheckoutErrorCode(undefined);
    }
  }, [open]);

  const matchedBundleCampaign = useMemo(() => {
    if (!showWebBundleCheckout) return null;
    return selectMatchingBillingCampaign(
      campaigns,
      'bundle_monthly',
      billingCurrency,
      !trialUsed,
    );
  }, [billingCurrency, campaigns, showWebBundleCheckout, trialUsed]);

  const bundleCampaignTexts = useMemo(
    () =>
      matchedBundleCampaign ? campaignDisplayTexts(matchedBundleCampaign, isEnglishCopy) : null,
    [isEnglishCopy, matchedBundleCampaign],
  );

  if (!open || !redirectChecked) {
    return null;
  }

  const handleSyncRegion = async (): Promise<void> => {
    setSyncingRegion(true);
    setCheckoutError(null);
    try {
      const result = await syncBillingRegion();
      if (!result.ok) {
        setCheckoutError(
          (isEnglishCopy ? result.messageEn : result.messageJa) ??
            result.error ??
            (isEnglishCopy ? 'Failed to sync billing region.' : '地域設定の更新に失敗しました。'),
        );
        return;
      }
      setCheckoutErrorCode(undefined);
      await Promise.all([
        useAuthStore.getState().fetchProfile({ forceRefresh: true }),
        refetchBilling(),
      ]);
    } finally {
      setSyncingRegion(false);
    }
  };

  const handleApply = async (product: 'coaching_plan' | 'bundle'): Promise<void> => {
    if (isTaxUnsupportedRegion) {
      setCheckoutErrorCode('unsupported_region_tax');
      setCheckoutError(
        isEnglishCopy
          ? UNSUPPORTED_WEB_CHECKOUT_REGION_COPY.messageEn
          : UNSUPPORTED_WEB_CHECKOUT_REGION_COPY.messageJa,
      );
      return;
    }
    setCheckoutBusy(true);
    setCheckoutError(null);
    setCheckoutErrorCode(undefined);
    try {
      const result = await createStripeCheckoutSession(product, 'monthly');
      if (!result.url) {
        setCheckoutErrorCode(result.errorCode);
        setCheckoutError(stripeCheckoutUserMessage(result, isEnglishCopy));
        return;
      }
      window.location.href = result.url;
    } finally {
      setCheckoutBusy(false);
    }
  };

  const formatPreviewMinor = (amountMinor: number | null, currency: 'JPY' | 'USD'): string => {
    if (amountMinor === null) return isEnglishCopy ? 'Unavailable' : '確認中';
    if (currency === 'USD') return formatUsdAmount(Number((amountMinor / 100).toFixed(2)));
    return formatJpyAmount(amountMinor);
  };

  const handleLoadUpgradePreview = async (): Promise<void> => {
    if (isTaxUnsupportedRegion) {
      setCheckoutErrorCode('unsupported_region_tax');
      setCheckoutError(
        isEnglishCopy
          ? UNSUPPORTED_WEB_CHECKOUT_REGION_COPY.messageEn
          : UNSUPPORTED_WEB_CHECKOUT_REGION_COPY.messageJa,
      );
      return;
    }
    setCheckoutBusy(true);
    setCheckoutError(null);
    setCheckoutErrorCode(undefined);
    setUpgradeSyncPending(false);
    try {
      const result = await previewStripeCoachingUpgrade();
      if (!result.ok || !result.preview) {
        setCheckoutError(
          result.error ??
            (isEnglishCopy
              ? 'Failed to calculate the prorated upgrade amount.'
              : '日割り差額の見積もりに失敗しました。'),
        );
        return;
      }
      setUpgradePreview(result.preview);
      setUpgradeIdempotencyKey(`upgrade_coaching_${result.preview.prorationDate}`);
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleUpgradeFromPremium = async (): Promise<void> => {
    if (!upgradePreview) {
      await handleLoadUpgradePreview();
      return;
    }
    setCheckoutBusy(true);
    setCheckoutError(null);
    setCheckoutErrorCode(undefined);
    try {
      const result = await changeStripePlan('coaching_monthly', {
        prorationDate: upgradePreview.prorationDate,
        idempotencyKey: upgradeIdempotencyKey ?? undefined,
      });
      if (!result.ok) {
        if (result.errorCode === 'preview_expired') {
          setUpgradePreview(null);
          setUpgradeIdempotencyKey(null);
        }
        setCheckoutError(
          result.errorCode === 'payment_failed'
            ? isEnglishCopy
              ? 'Immediate payment for the prorated upgrade failed. Please update your payment method in Account settings and try again.'
              : '日割り差額のお支払いに失敗しました。アカウント設定から支払い方法を更新のうえ再度お試しください。'
            : result.errorCode === 'preview_expired'
              ? isEnglishCopy
                ? 'The estimate expired. Please review the updated estimate before confirming.'
                : '見積もりの有効期限が切れました。最新金額を再確認してから確定してください。'
              : (result.error ??
                  (isEnglishCopy
                    ? 'Failed to upgrade to Premium + Coaching.'
                    : '上位プランへのアップグレードに失敗しました。')),
        );
        return;
      }
      if (result.pendingSync) {
        setUpgradeSyncPending(true);
        setUpgradePreview(null);
        await refetchBilling();
        return;
      }
      await Promise.all([
        useAuthStore.getState().fetchProfile({ forceRefresh: true }),
        refetchBilling(),
      ]);
      navigate('/main/coaching', { replace: true });
    } finally {
      setCheckoutBusy(false);
    }
  };

  const bundlePriceLabel =
    billingCurrency === 'USD'
      ? `${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/month`
      : `月額${formatJpyAmount(BUNDLE_PRICING_JPY.monthly)}（税込）`;

  const priceHint = isEnglishCopy
    ? billingCurrency === 'USD'
      ? `The Premium + Coaching plan is ${bundlePriceLabel} via Stripe. The 7-day free trial applies only to first-time signups from a Free account. Existing monthly Stripe Premium members can upgrade immediately (the prorated difference for the remaining period is billed now; no free trial).`
      : `The Premium + Coaching plan is ¥${BUNDLE_PRICING_JPY.monthly.toLocaleString('en-US')}/month (tax incl.) via Stripe. The 7-day free trial applies only to first-time signups from a Free account. Existing monthly Stripe Premium members can upgrade immediately (the prorated difference for the remaining period is billed now; no free trial).`
    : billingCurrency === 'USD'
      ? `上位プラン「プレミアム＋コーチング」は月額${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}（Stripe 決済）。7日間無料はFree会員からの初回申込限定です。既存のStripe月額プレミアム会員の方は即時アップグレードでき、初回は残期間分の差額のみ日割り請求されます（無料期間はありません）。`
      : `上位プラン「プレミアム＋コーチング」は${bundlePriceLabel}（Stripe 決済）。7日間無料はFree会員からの初回申込限定です。既存のStripe月額プレミアム会員の方は即時アップグレードでき、初回は残期間分の差額のみ日割り請求されます（無料期間はありません）。`;

  return (
    <div className="w-full h-full flex flex-col bg-gradient-game text-white">
      <GameHeader />
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-3xl mx-auto space-y-6 pb-8">
          <header className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">
              {isEnglishCopy ? 'Top Plan · Premium + Coaching' : '上位プラン · プレミアム＋コーチング'}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold leading-snug">
              {isEnglishCopy
                ? 'A personalized 14-day jazz practice plan, starting today.'
                : '契約当日から始まる、あなた専用の14日間ジャズ練習プラン。'}
            </h1>
            <p className="text-sm text-gray-300 leading-relaxed">
              {isEnglishCopy
                ? 'Share your instrument, level, goals, and practice environment in the Day 1 questionnaire. Every day at 0:00 in your timezone, your next set of slides, interactive playing challenges, and practice note unlocks.'
                : '契約したその日が第1ブロックの1日目。初回アンケートで楽器・経験・目標・音を出せる環境を共有するだけで、毎日0:00（あなたのタイムゾーン）に最適なスライド教材・実践ゲーム課題・練習メモが届きます。'}
            </p>
            <p className="text-sm text-gray-400">{priceHint}</p>
            <button type="button" className="text-emerald-300 font-semibold underline underline-offset-4"
              onClick={() => navigate('/main/coaching')}>
              {isEnglishCopy ? 'View coaching preview or history' : 'コーチングの見本・受講履歴を見る'}
            </button>
          </header>

          <div className="grid gap-3 sm:grid-cols-2">
            {(isEnglishCopy
              ? [
                  {
                    title: 'Day 1 starts with your questionnaire',
                    body: 'Tell us your instrument, experience, daily practice time, and goals to shape your first 14-day block and longer-term roadmap.',
                  },
                  {
                    title: 'Unlocks at 0:00 local time · catch up anytime',
                    body: 'Days unlock in order at midnight in your timezone (future dates stay locked). Missed a day? Complete past days together whenever you have time.',
                  },
                  {
                    title: 'Slides + embedded game drills + daily note',
                    body: 'Learn concepts in slides, practice them directly in embedded challenges (Staff Battle, Phrase Defense, Precision Training), and report difficulty in your daily note.',
                  },
                  {
                    title: 'Daily AI replies & schedule flexibility',
                    body: 'AI replies once a day and refines your curriculum from your messages and progress. You can also request playing tasks only on days you can play out loud.',
                  },
                ]
              : [
                  {
                    title: '1日目の初回アンケートから専用プラン設計',
                    body: '楽器・経験・練習時間・中長期の目標を共有し、最初の14日間ブロックの課題とゴールを一緒に組み立てます。',
                  },
                  {
                    title: '現地タイムゾーンの0:00開放・まとめ消化OK',
                    body: '順番にクリアして次へ進み、未来の日付は当日までロック。練習できない日があっても後からまとめてプレイして追いつけます。',
                  },
                  {
                    title: 'スライド教材・ゲーム実践課題・毎日の練習メモ',
                    body: 'スライド内に譜面バトルやフレーズディフェンス、精密トレーニング等の実践課題を収録。「簡単／難しい」を毎日のメモで伝えられます。',
                  },
                  {
                    title: '1日1回のAI返信＋2週間に1度の永吉俊雄による調整',
                    body: '日々の返信は基本的にAIが1日1回対応。ブロック切替ごと（約2週間に1度）に永吉俊雄がカリキュラム調整・必要な手動返信を行います。音を出せる曜日のリクエストも可能です。',
                  },
                ]
            ).map((card) => (
              <div
                key={card.title}
                className="rounded-xl border border-slate-700/90 bg-slate-800/75 p-4 space-y-1.5"
              >
                <h2 className="text-sm font-bold text-white">{card.title}</h2>
                <p className="text-xs text-gray-300 leading-relaxed">{card.body}</p>
              </div>
            ))}
          </div>

          {showAppleBillingNotice ? (
            <div
              role="alert"
              className="rounded-xl border border-orange-500/45 bg-orange-950/35 p-4 space-y-2"
            >
              <p className="text-sm font-bold text-orange-200">
                {isApplePaymentRetry
                  ? isEnglishCopy
                    ? 'App Store payment retry in progress'
                    : 'App Store でお支払い再試行中'
                  : isEnglishCopy
                    ? 'Subscribed via iOS app'
                    : 'iOS版アプリでサブスクリプション契約中'}
              </p>
              <p className="text-xs sm:text-sm text-orange-100/90 leading-relaxed">
                {isApplePaymentRetry
                  ? isEnglishCopy
                    ? 'Your App Store subscription is currently retrying payment, so Web checkout is unavailable. Please review or update your payment method in Settings → Apple ID → Subscriptions.'
                    : 'iOS版アプリ（App Store）でのお支払い再試行中のため、Web からは新規契約できません。端末の 設定 → Apple ID → サブスクリプション からお支払い方法を確認・更新してください。'
                  : isEnglishCopy
                    ? 'Your subscription is active through the iOS app. Please manage or upgrade to Premium + Coaching inside the iOS app, or via Settings → Apple ID → Subscriptions.'
                    : 'iOS版アプリでサブスクリプション契約中のため、上位プラン（プレミアム＋コーチング）への変更や管理は iOS アプリ内、または端末の 設定 → Apple ID → サブスクリプション から行ってください。'}
              </p>
            </div>
          ) : null}

          {!coachingCheckoutFlagEnabled && !profile?.isAdmin ? (
            <p className="text-sm text-gray-400">
              {isEnglishCopy
                ? 'Coaching applications are not open yet.'
                : 'コーチングの申し込みは現在準備中です。'}
            </p>
          ) : null}

          {hasCoachingPaymentIssue && !showAppleBillingNotice ? (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-4 space-y-3">
              <p className="text-sm text-rose-100">
                {isEnglishCopy
                  ? 'Your coaching subscription is paused due to a billing issue. Please update your payment method in Account settings.'
                  : 'お支払いの確認ができずコーチングが一時停止しています。アカウント設定からお支払い方法を更新してください。'}
              </p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  navigate('/main/account');
                }}
              >
                {isEnglishCopy ? 'Open Account settings' : 'アカウント設定を開く'}
              </button>
            </div>
          ) : null}

          {!showAppleBillingNotice && !hasCoachingPaymentIssue && !isPremiumMember ? (
            showWebBundleCheckout ? (
              <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/30 p-5 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-emerald-100">
                    {isEnglishCopy
                      ? 'Start Premium + Personal Coaching together'
                      : 'Premium＋個別コーチングをまとめて申し込む'}
                  </h2>
                  {!trialUsed ? (
                    <span className="rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-200">
                      {isEnglishCopy ? '7-day free trial · First-time from Free' : 'Free初回同時申込・7日間無料'}
                    </span>
                  ) : null}
                </div>
                <p className="text-sm text-slate-200">{bundlePriceLabel}</p>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {!trialUsed
                    ? isEnglishCopy
                      ? 'No charge today. After 7 days, Premium and Personal Coaching are billed together once a month. You can cancel coaching alone or both anytime.'
                      : '本日のお支払いはありません。7日後からPremiumとコーチングをまとめて毎月1回ご請求します。コーチングのみの解約・全体の解約どちらもアプリ内からいつでも可能です。'
                    : isEnglishCopy
                      ? 'Premium and Personal Coaching are billed together once a month. You can cancel coaching alone or both anytime.'
                      : 'Premiumとコーチングをまとめて毎月1回ご請求します。コーチングのみの解約・全体の解約どちらもアプリ内からいつでも可能です。'}
                </p>

                {bundleCampaignTexts ? (
                  <div className="rounded-lg border border-amber-500/45 bg-amber-950/30 px-3.5 py-2.5 space-y-1">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
                      <FaTag className="w-3 h-3 shrink-0 text-amber-400" aria-hidden />
                      <span>
                        {bundleCampaignTexts.badge ||
                          (isEnglishCopy ? 'Campaign active' : 'キャンペーン適用中')}
                      </span>
                      {bundleCampaignTexts.discountedPriceLabel ? (
                        <span className="ml-auto text-amber-100">
                          {bundleCampaignTexts.discountedPriceLabel}
                        </span>
                      ) : null}
                    </div>
                    {bundleCampaignTexts.copy ? (
                      <p className="text-xs text-amber-100/90">{bundleCampaignTexts.copy}</p>
                    ) : null}
                    <p className="text-[11px] text-amber-300/80">
                      {isEnglishCopy
                        ? 'Discount is applied automatically at checkout.'
                        : '割引は決済画面で自動適用されます。'}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    {isEnglishCopy
                      ? 'Have a promo code? You can enter it on the Stripe checkout screen.'
                      : 'クーポンコードをお持ちの方は次の決済画面で入力できます。'}
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={checkoutBusy || syncingRegion || isTaxUnsupportedRegion}
                    onClick={() => void handleApply('coaching_plan')}
                  >
                    {checkoutBusy
                      ? '…'
                      : !trialUsed
                        ? isEnglishCopy
                          ? 'Start 7-day free trial (Premium + Coaching)'
                          : '7日間無料で始める（Premium＋コーチング）'
                        : isEnglishCopy
                          ? 'Subscribe to Premium + Coaching'
                          : 'Premium＋コーチングを申し込む'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm self-center"
                    disabled={checkoutBusy || syncingRegion}
                    onClick={() => {
                      window.location.hash = '#pricing';
                    }}
                  >
                    {isEnglishCopy ? 'View Premium only' : 'Premium 単体を見る'}
                  </button>
                </div>
                {isTaxUnsupportedRegion ? (
                  <p role="alert" className="text-xs text-amber-200 mt-1">
                    {isEnglishCopy
                      ? `Web checkout unavailable (${effectiveBillingCountry ?? 'Unsupported region'}): ${UNSUPPORTED_WEB_CHECKOUT_REGION_COPY.messageEn}`
                      : `Web 決済対象外地域（${effectiveBillingCountry ?? '非対応地域'}）: ${UNSUPPORTED_WEB_CHECKOUT_REGION_COPY.messageJa}`}
                  </p>
                ) : null}
                {checkoutError && !isTaxUnsupportedRegion ? (
                  <p className="text-sm text-rose-300 mt-1">{checkoutError}</p>
                ) : null}
                {showRegionSyncButton ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline mt-1"
                    disabled={checkoutBusy || syncingRegion}
                    onClick={() => void handleSyncRegion()}
                  >
                    {syncingRegion
                      ? isEnglishCopy
                        ? 'Syncing region…'
                        : '地域設定を更新中…'
                      : isEnglishCopy
                        ? `Sync account to ${normalizedGeoCountry} (${expectedSyncCurrency})`
                        : `現在の地域（${normalizedGeoCountry} / ${expectedSyncCurrency}）に合わせる`}
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-4 space-y-3">
                <p className="text-sm text-amber-100">
                  {isEnglishCopy
                    ? 'Coaching requires an active paid Premium membership. Start or upgrade to Premium first.'
                    : 'コーチングのお申し込みには、有料 Premium 会員登録が必要です。'}
                </p>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    window.location.hash = '#pricing';
                  }}
                >
                  {isEnglishCopy ? 'Get Premium' : 'Premium を購入する'}
                </button>
              </div>
            )
          ) : null}

          {!showAppleBillingNotice &&
          !hasCoachingPaymentIssue &&
          isPremiumMember &&
          billingPayload !== null &&
          !canStartCoaching ? (
            <p className="text-sm text-amber-200">
              {isEnglishCopy
                ? 'Premium + Coaching is available after your paid Premium subscription starts, subject to eligibility.'
                : '上位プランへのお申し込みには有料 Premium への移行と対象条件の確認が必要です。'}
            </p>
          ) : null}

          {inAppBrowserOnly || showAppleBillingNotice ? null : showWebCoachingAddonCheckout ? (
            <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/30 p-5 space-y-3">
              <h2 className="text-base font-bold text-emerald-100">
                {isEnglishCopy
                  ? 'Upgrade to Premium + Coaching'
                  : '上位プラン（プレミアム＋コーチング）へアップグレード'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                {isEnglishCopy
                  ? `Switch immediately from your monthly Premium plan to Premium + Coaching (${bundlePriceLabel}). The prorated difference for the remaining billing period is charged now (the 7-day free trial does not apply to upgrades from Premium).`
                  : `現在の月額プレミアムから上位プラン（プレミアム＋コーチング：${bundlePriceLabel}）へ即時アップグレードします。初回は残期間分の差額のみ日割り請求されます（既存プレミアム会員からのアップグレードは7日間無料の対象外です）。`}
              </p>
              {upgradeSyncPending ? (
                <div
                  role="status"
                  className="rounded-lg border border-sky-500/45 bg-sky-950/40 px-3.5 py-2.5 text-xs text-sky-100"
                >
                  {isEnglishCopy
                    ? 'Your upgrade payment succeeded and is now syncing. Please do not submit payment again—refresh in a moment.'
                    : 'アップグレード決済は完了し、契約状態を同期中です。再度のお支払いは不要ですので、少し待ってから画面を更新してください。'}
                </div>
              ) : null}
              {upgradePreview ? (
                <div className="rounded-lg border border-emerald-500/45 bg-slate-900/60 px-3.5 py-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between text-slate-200">
                    <span>{isEnglishCopy ? 'Due today (prorated)' : '本日のご請求予定額（日割り）'}</span>
                    <span className="font-bold text-emerald-200">
                      {formatPreviewMinor(upgradePreview.amountDueMinor, upgradePreview.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span>
                      {isEnglishCopy ? 'Next billing' : '次回更新'}
                      {upgradePreview.nextBillingDate
                        ? ` (${new Date(upgradePreview.nextBillingDate).toLocaleDateString(isEnglishCopy ? 'en-US' : 'ja-JP')})`
                        : ''}
                    </span>
                    <span>
                      {formatPreviewMinor(upgradePreview.nextBillingAmountMinor, upgradePreview.currency)}
                    </span>
                  </div>
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={checkoutBusy || upgradeSyncPending || isTaxUnsupportedRegion}
                  onClick={() => void handleUpgradeFromPremium()}
                >
                  {checkoutBusy
                    ? '…'
                    : upgradePreview
                      ? isEnglishCopy
                        ? 'Confirm upgrade'
                        : 'この内容でアップグレードを確定'
                      : isEnglishCopy
                        ? 'Review upgrade cost'
                        : '日割り金額を確認して進む'}
                </button>
                {upgradePreview && !checkoutBusy ? (
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => {
                      setUpgradePreview(null);
                      setUpgradeIdempotencyKey(null);
                    }}
                  >
                    {isEnglishCopy ? 'Cancel' : 'キャンセル'}
                  </button>
                ) : null}
              </div>
              {isTaxUnsupportedRegion ? (
                <p role="alert" className="text-xs text-amber-200 mt-2">
                  {isEnglishCopy
                    ? `Web checkout unavailable (${effectiveBillingCountry ?? 'Unsupported region'}): ${UNSUPPORTED_WEB_CHECKOUT_REGION_COPY.messageEn}`
                    : `Web 決済対象外地域（${effectiveBillingCountry ?? '非対応地域'}）: ${UNSUPPORTED_WEB_CHECKOUT_REGION_COPY.messageJa}`}
                </p>
              ) : null}
              {checkoutError && !isTaxUnsupportedRegion ? (
                <p className="text-sm text-rose-300 mt-2">{checkoutError}</p>
              ) : null}
            </div>
          ) : isPremiumMember && !coachingCheckoutFlagEnabled && !profile?.isAdmin ? (
            <p className="text-sm text-gray-400">
              {isEnglishCopy
                ? 'Coaching applications are not open yet. Please check back soon.'
                : 'コーチングの申し込みは現在準備中です。'}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default CoachingInfoPage;
