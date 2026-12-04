import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import GameHeader from '@/components/ui/GameHeader';
import { useAppRouteOpen } from '@/hooks/useAppRouteOpen';
import { fetchOwnCoachingEntitlementState } from '@/platform/supabaseCoaching';
import { fetchCoachingSlideCatalogAudience } from '@/platform/supabaseCoachingHub';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { canAccessCoaching, canShowCoachingMenu } from '@/utils/coachingAccess';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import { isIOSWebView } from '@/utils/iosbridge';
import {
  createStripeCheckoutSession,
  stripeCheckoutUserMessage,
} from '@/utils/stripeBillingClient';
import { useBillingAwareMembership } from '@/utils/useBillingAwareMembership';

const coachingCheckoutFlagEnabled =
  import.meta.env.VITE_ENABLE_STRIPE_COACHING_CHECKOUT === 'true';

const CoachingInfoPage: React.FC = () => {
  const open = useAppRouteOpen({ hash: '#coaching-info', path: '/main/coaching-info' });
  const navigate = useNavigate();
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((s) => s.country);
  const [menuVisible, setMenuVisible] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [redirectChecked, setRedirectChecked] = useState(false);

  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const localeCode = isEnglishCopy ? 'en' : 'ja';
  const { isPremiumMember, billingPayload } = useBillingAwareMembership(localeCode);
  const billingCurrency = profile?.billing_currency === 'USD' ? 'USD' : 'JPY';

  const canStartCoaching = billingPayload?.can_start_coaching === true;
  const inAppBrowserOnly = isIOSWebView();
  const showWebCheckout =
    coachingCheckoutFlagEnabled && menuVisible && !inAppBrowserOnly && canStartCoaching;

  useEffect(() => {
    if (!open || !profile?.id) {
      setMenuVisible(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      const audience = await fetchCoachingSlideCatalogAudience();
      if (cancelled) {
        return;
      }
      setMenuVisible(canShowCoachingMenu({ isAdmin: profile.isAdmin, audience }));
      const entitlement = await fetchOwnCoachingEntitlementState();
      if (cancelled) {
        return;
      }
      const hasCoaching = canAccessCoaching({
        isAdmin: profile.isAdmin,
        rank: profile.rank,
        coachingEntitlementState: entitlement.entitlementState,
      });
      if (hasCoaching) {
        navigate('/main/coaching', { replace: true });
      }
      setRedirectChecked(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate, open, profile?.id, profile?.isAdmin, profile?.rank]);

  useEffect(() => {
    if (!open) {
      setRedirectChecked(false);
      setCheckoutError(null);
    }
  }, [open]);

  if (!open || !redirectChecked) {
    return null;
  }

  const handleApply = async (): Promise<void> => {
    setCheckoutBusy(true);
    setCheckoutError(null);
    try {
      const result = await createStripeCheckoutSession('coaching', 'monthly');
      if (!result.url) {
        setCheckoutError(stripeCheckoutUserMessage(result, isEnglishCopy));
        return;
      }
      window.location.href = result.url;
    } finally {
      setCheckoutBusy(false);
    }
  };

  const priceHint = isEnglishCopy
    ? billingCurrency === 'USD'
      ? 'Coaching is billed monthly in USD via Stripe (separate from Premium).'
      : 'Coaching is billed monthly in JPY via Stripe (separate from Premium).'
    : billingCurrency === 'USD'
      ? 'コーチングは月額（USD）で Stripe 決済です（Premium とは別契約）。'
      : 'コーチングは月額9,800円（税込）で Stripe 決済です（Premium とは別契約）。';

  return (
    <div className="w-full h-full flex flex-col bg-gradient-game text-white">
      <GameHeader />
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-2xl mx-auto space-y-4">
          <h1 className="text-2xl font-bold">
            {isEnglishCopy ? 'Personal coaching' : '個別コーチング'}
          </h1>
          <p className="text-sm text-gray-300 leading-relaxed">
            {isEnglishCopy
              ? 'Coaching gives you a clear daily plan, slide lessons, and messaging with your coach.'
              : 'コーチングでは「今日やること」、スライド教材、コーチとのメッセージが使えます。'}
          </p>
          <p className="text-sm text-gray-400">{priceHint}</p>

          {!menuVisible ? (
            <p className="text-sm text-gray-400">{isEnglishCopy ? 'Coaching applications are not open yet.' : 'コーチングの申し込みは現在準備中です。'}</p>
          ) : null}

          {!isPremiumMember ? (
            <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-4 space-y-3">
              <p className="text-sm text-amber-100">
                {isEnglishCopy
                  ? 'Coaching requires an active paid Premium membership. Start or upgrade to Premium first.'
                  : 'コーチングのお申し込みには、有料 Premium 会員登録が必要です。'}
              </p>
              {!canStartCoaching ? (
                <p className="text-xs text-amber-200/90">
                  {isEnglishCopy
                    ? 'If you are on a free trial, you can apply for coaching after your paid Premium subscription starts.'
                    : '無料トライアル中の場合は、有料 Premium へ移行後にお申し込みいただけます。'}
                </p>
              ) : null}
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
          ) : null}

          {menuVisible && isPremiumMember && !canStartCoaching ? (
            <p className="text-sm text-amber-200">{isEnglishCopy ? 'Coaching is available after your paid Premium subscription starts, subject to eligibility.' : 'お申し込みには有料 Premium への移行と対象条件の確認が必要です。'}</p>
          ) : null}

          {inAppBrowserOnly ? null : showWebCheckout ? (
            <div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={checkoutBusy}
                onClick={() => void handleApply()}
              >
                {checkoutBusy
                  ? '…'
                  : isEnglishCopy
                    ? 'Apply for coaching'
                    : 'コーチングを申し込む'}
              </button>
              {checkoutError ? <p className="text-sm text-rose-300 mt-2">{checkoutError}</p> : null}
            </div>
          ) : menuVisible && isPremiumMember && !coachingCheckoutFlagEnabled ? (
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