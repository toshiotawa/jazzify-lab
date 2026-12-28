import React, { useEffect, useState } from 'react';
import { FaChevronRight } from 'react-icons/fa';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { canAccessCoaching } from '@/utils/coachingAccess';
import { fetchOwnCoachingEntitlementState } from '@/platform/supabaseCoaching';
import { fetchCoachingReadOnly } from '@/platform/coachingReadOnly';
import {
  loadCoachingTrialProgress,
  recordCoachingTrialEventFireAndForget,
} from '@/platform/coachingTrialProgress';
import {
  resolveCoachingTodayCardPresentation,
  type CoachingTodayCardKind,
} from '@/utils/coachingTrial';
import { useBillingAwareMembership } from '@/utils/useBillingAwareMembership';
import { isIOSWebView } from '@/utils/iosbridge';
import CoachingIntroSlides from '@/components/coaching/trial/CoachingIntroSlides';

const CoachingTodayCard: React.FC = () => {
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((s) => s.country);
  const navigate = useNavigate();
  const audienceLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const { t } = useTranslation(audienceLocale, 'dashboard');
  const { isPremiumMember } = useBillingAwareMembership(audienceLocale);
  const [kind, setKind] = useState<CoachingTodayCardKind | null>(null);
  const [showIntro, setShowIntro] = useState(false);

  useEffect(() => {
    if (!profile?.id) {
      setKind(null);
      setShowIntro(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const entitlement = await fetchOwnCoachingEntitlementState();
        const canOpen =
          !entitlement.failed &&
          canAccessCoaching({
            isAdmin: profile.isAdmin,
            rank: profile.rank,
            coachingEntitlementState: entitlement.entitlementState,
          });
        if (canOpen) {
          if (!cancelled) {
            setKind('subscribed');
            setShowIntro(false);
          }
          return;
        }

        let archiveLoaded = false;
        let archive = false;
        try {
          const readOnly = await fetchCoachingReadOnly(profile.id, audienceLocale !== 'ja');
          archive = readOnly.archive === true;
          archiveLoaded = true;
        } catch {
          archiveLoaded = false;
        }

        const progressLoad = await loadCoachingTrialProgress(profile.id);
        if (cancelled) {
          return;
        }
        const presentation = resolveCoachingTodayCardPresentation({
          entitlementFailed: entitlement.failed,
          canOpenCoaching: false,
          archiveLoaded,
          archive,
          progressLoaded: progressLoad.loaded,
          completedAt: progressLoad.progress.completedAt,
          introSeenAt: progressLoad.progress.introSeenAt,
          isAdmin: profile.isAdmin,
          rank: profile.rank,
          coachingEntitlementState: entitlement.entitlementState,
          isPremiumMember,
        });
        setKind(presentation.kind);
        setShowIntro(presentation.showIntro);
      } catch {
        if (!cancelled) {
          setKind('open');
          setShowIntro(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    audienceLocale,
    isPremiumMember,
    profile?.id,
    profile?.isAdmin,
    profile?.rank,
  ]);

  const openCoaching = (startTrial: boolean): void => {
    const path = startTrial ? '/main/coaching?startTrial=1' : '/main/coaching';
    if (isIOSWebView()) {
      window.location.hash = startTrial ? '#coaching?startTrial=1' : '#coaching';
      return;
    }
    navigate(path);
  };

  const handleIntroStart = (): void => {
    if (profile?.id) {
      recordCoachingTrialEventFireAndForget(profile.id, 'intro_seen');
    }
    setShowIntro(false);
    openCoaching(true);
  };

  if (!kind) {
    return null;
  }

  const titleKey =
    kind === 'subscribed'
      ? 'todayCard.subscribedTitle'
      : kind === 'archive'
        ? 'todayCard.archiveTitle'
        : kind === 'trial_done'
          ? 'todayCard.trialDoneTitle'
          : kind === 'open'
            ? 'todayCard.openTitle'
            : 'todayCard.trialBeforeTitle';
  const actionKey =
    kind === 'subscribed'
      ? 'todayCard.subscribedAction'
      : kind === 'archive'
        ? 'todayCard.archiveAction'
        : kind === 'trial_done'
          ? 'todayCard.trialDoneAction'
          : kind === 'open'
            ? 'todayCard.openAction'
            : 'todayCard.trialBeforeAction';
  const bodyKey =
    kind === 'subscribed'
      ? 'todayCard.subscribedBody'
      : kind === 'archive'
        ? 'todayCard.archiveBody'
        : kind === 'trial_done'
          ? 'todayCard.trialDoneBody'
          : kind === 'open'
            ? 'todayCard.openBody'
            : 'todayCard.trialBeforeBody';

  return (
    <>
      {showIntro ? (
        <CoachingIntroSlides locale={audienceLocale} onStart={handleIntroStart} />
      ) : null}
      <button
        type="button"
        onClick={() => openCoaching(kind === 'trial_before')}
        className="w-full rounded-xl border border-violet-500/40 bg-gradient-to-r from-violet-950/70 to-slate-900 p-5 text-left transition-colors hover:border-violet-400/60"
      >
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-violet-300">
          {t('todayCard.eyebrow')}
        </p>
        <div className="mt-2 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-extrabold text-white">{t(titleKey)}</h2>
            <p className="mt-1 text-sm text-slate-300">{t(bodyKey)}</p>
          </div>
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-violet-200">
            {t(actionKey)}
            <FaChevronRight className="h-3 w-3" aria-hidden />
          </span>
        </div>
      </button>
    </>
  );
};

export default CoachingTodayCard;
