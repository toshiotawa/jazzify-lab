import React, { useEffect, useState } from 'react';
import { FaCheckCircle, FaGamepad, FaLock } from 'react-icons/fa';
import { useAuthStore } from '@/stores/authStore';
import { useTranslation } from '@/i18n/useTranslation';
import type { AppLocale } from '@/i18n/locales';
import { loadCoachingTrialProgress } from '@/platform/coachingTrialProgress';
import { buildEarTrainingTimingAdjustmentHash } from '@/utils/earTrainingTimingAdjustmentLaunch';
import { recordUserMilestoneFireAndForget } from '@/utils/analytics/milestones';
import CoachingTrialInputMethod from './CoachingTrialInputMethod';

interface Props {
  locale: AppLocale;
  startImmediately?: boolean;
  onInfo: () => void;
}

const CoachingTrialDayPanel: React.FC<Props> = ({
  locale,
  startImmediately = false,
  onInfo,
}) => {
  const { t } = useTranslation(locale, 'coaching');
  const profile = useAuthStore((s) => s.profile);
  const trialUsed =
    profile?.lemon_trial_used === true || profile?.stripe_trial_start != null;
  const showFreeTrial = profile?.rank === 'free' && !trialUsed;
  const [completed, setCompleted] = useState(false);
  const [showInput, setShowInput] = useState(startImmediately);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!profile?.id) {
      setLoaded(true);
      return;
    }
    let cancelled = false;
    void loadCoachingTrialProgress(profile.id)
      .then((progressLoad) => {
        if (!cancelled) {
          setCompleted(progressLoad.progress.completedAt != null);
        }
      })
      .catch(() => {
        /* keep the playable trial even if progress cannot be read */
      })
      .finally(() => {
        if (!cancelled) {
          setLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [profile?.id]);

  const launchTrial = (): void => {
    if (profile?.id) {
      recordUserMilestoneFireAndForget(profile.id, 'first_play');
    }
    window.location.hash = buildEarTrainingTimingAdjustmentHash({ entry: 'trial' });
  };

  if (!loaded) {
    return <p className="text-sm text-slate-300">{t('common.loading')}</p>;
  }

  if (showInput) {
    return <CoachingTrialInputMethod locale={locale} onContinue={launchTrial} />;
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl bg-slate-800 p-4 space-y-3">
        <p className="text-xs font-semibold text-violet-200">{t('trial.dayLabel')}</p>
        <p className="text-sm font-semibold text-emerald-300">
          <span className="mr-1.5">{t('readOnly.currentGoal')}</span>
          <span className="font-normal text-emerald-200">{t('trial.goal')}</span>
        </p>
        <h2 className="text-lg font-bold text-white">{t('trial.dayTitle')}</h2>
        <p className="text-sm text-slate-200">{t('trial.personalizedNote')}</p>
        <div className="flex items-start gap-3 border-t border-slate-700 pt-3">
          {completed ? (
            <FaCheckCircle className="mt-1 shrink-0 text-emerald-300" title={t('readOnly.completed')} />
          ) : (
            <FaGamepad className="mt-1 shrink-0 text-violet-300" title={t('trial.startDay')} />
          )}
          <p className="font-semibold text-white">{t('trial.dayTitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => setShowInput(true)}
          className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-500"
        >
          {completed ? t('trial.playAgain') : t('trial.startDay')}
        </button>
      </section>

      {completed ? (
        <section className="rounded-xl border border-slate-700 bg-slate-900/70 p-4 space-y-3">
          <p className="text-sm font-bold text-white">{t('trial.completedTitle')}</p>
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              {t('trial.nextExamples')}
            </p>
            <LockedExample title={t('trial.nextExample1')} lockedLabel={t('readOnly.locked')} />
            <LockedExample title={t('trial.nextExample2')} lockedLabel={t('readOnly.locked')} />
          </div>
          <p className="text-sm text-emerald-200">{t('trial.personalizedNote')}</p>
          {showFreeTrial ? (
            <p className="text-xs text-violet-200">{t('trial.freeTrialNote')}</p>
          ) : null}
          <button
            type="button"
            onClick={onInfo}
            className="w-full rounded-xl bg-violet-600 px-4 py-3 text-sm font-bold text-white hover:bg-violet-500"
          >
            {t('trial.subscribeCta')}
          </button>
        </section>
      ) : null}
    </div>
  );
};

const LockedExample: React.FC<{ title: string; lockedLabel: string }> = ({
  title,
  lockedLabel,
}) => (
  <div className="flex items-center gap-2 text-sm text-slate-400">
    <FaLock className="shrink-0" title={lockedLabel} />
    <span>{title}</span>
  </div>
);

export default CoachingTrialDayPanel;
