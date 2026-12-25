import React from 'react';
import { useTranslation } from '@/i18n/useTranslation';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { FaChevronRight } from 'react-icons/fa';
import type { Lesson } from '@/types';
import type { QuestCompletionModalKind } from '@/utils/lessonNavigation';
import { getLessonBlockInfo } from '@/utils/lessonNavigation';

export interface QuestCompletionModalProps {
  kind: QuestCompletionModalKind;
  currentLesson: Lesson;
  nextLesson: Lesson | null;
  isEnglishCopy: boolean;
  onStay: () => void;
  onContinue?: () => void;
  onPremium?: () => void;
  onSoftLanding?: () => void;
}

export const QuestCompletionModal: React.FC<QuestCompletionModalProps> = ({
  kind,
  currentLesson,
  nextLesson,
  isEnglishCopy,
  onStay,
  onContinue,
  onPremium,
  onSoftLanding,
}) => {
  const profile = useAuthStore((state) => state.profile);
  const geoCountry = useGeoStore((state) => state.country);
  const audienceLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const { t } = useTranslation(audienceLocale, 'learning');
  const blockInfo = getLessonBlockInfo(currentLesson, { isEnglishCopy });
  const chapterLabel = t('courses.chapterLabel', { number: blockInfo.blockNumber });

  const premiumUpsellCopy = {
    label: t('quests.ch1Label'),
    heading: t('quests.ch1Heading'),
    body: t('quests.ch1Body'),
    nextChapterLabel: t('quests.ch1NextLabel'),
    nextChapterTitle: t('quests.ch1NextTitle'),
    nextChapterBody: t('quests.ch1NextBody'),
    softLandingLabel: t('quests.ch1SoftLanding'),
    trialLabel: t('quests.ch1Trial'),
    stayLabel: t('quests.ch1Stay'),
  };

  const heading = (() => {
    if (kind === 'chapterCompletePremiumUpsell') {
      return premiumUpsellCopy.heading;
    }
    switch (kind) {
      case 'chapterCompleteWithNext':
      case 'chapterCompleteOnly':
        return t('quests.chapterCompleteTitle', { chapter: chapterLabel });
      case 'nextQuest':
      default:
        return t('quests.completeTitle');
    }
  })();

  const body = (() => {
    if (kind === 'chapterCompletePremiumUpsell') {
      return premiumUpsellCopy.body;
    }
    switch (kind) {
      case 'chapterCompleteWithNext':
        return t('quests.completeBody');
      case 'chapterCompleteOnly':
        return t('quests.chapterCompleteBody');
      case 'nextQuest':
      default:
        return t('quests.goNextQuestion');
    }
  })();

  const stayLabel = (() => {
    if (kind === 'chapterCompletePremiumUpsell') {
      return premiumUpsellCopy.stayLabel;
    }
    return kind === 'chapterCompleteOnly'
      ? (isEnglishCopy ? 'OK' : 'OK')
      : (t('quests.stayHere'));
  })();

  const continueLabel = t('quests.nextAction');

  const showContinue = kind !== 'chapterCompleteOnly'
    && kind !== 'chapterCompletePremiumUpsell'
    && onContinue !== undefined;
  const showPremium = kind === 'chapterCompletePremiumUpsell' && onPremium !== undefined;
  const showSoftLanding = kind === 'chapterCompletePremiumUpsell' && onSoftLanding !== undefined;

  if (kind === 'chapterCompletePremiumUpsell') {
    return (
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60"
        role="presentation"
      >
        <button
          type="button"
          className="absolute inset-0 cursor-default"
          aria-label={t('quests.closeDialog')}
          onClick={onStay}
        />
        <div
          className="relative mx-4 max-w-md rounded-xl border border-slate-600 bg-slate-800 p-6 shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quest-completion-modal-title"
        >
          <div className="mb-5 text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300">
              {premiumUpsellCopy.label}
            </p>
            <div className="mb-3 mt-3 text-4xl" aria-hidden>
              🎉
            </div>
            <h3 id="quest-completion-modal-title" className="text-xl font-bold text-white">
              {heading}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-gray-300">{body}</p>
          </div>

          <div className="mb-5 rounded-lg border border-slate-600/80 bg-slate-900/70 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-300">
              {premiumUpsellCopy.nextChapterLabel}
            </p>
            <p className="mt-2 text-base font-semibold text-white">
              {premiumUpsellCopy.nextChapterTitle}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-gray-300">
              {premiumUpsellCopy.nextChapterBody}
            </p>
          </div>

          <div className="flex flex-col gap-3">
            {showSoftLanding ? (
              <button
                type="button"
                onClick={onSoftLanding}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-green-500"
              >
                {premiumUpsellCopy.softLandingLabel}
                <FaChevronRight className="h-3 w-3" aria-hidden />
              </button>
            ) : null}
            {showPremium ? (
              <button
                type="button"
                onClick={onPremium}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-500 bg-slate-700 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-slate-600"
              >
                {premiumUpsellCopy.trialLabel}
                <FaChevronRight className="h-3 w-3" aria-hidden />
              </button>
            ) : null}
            <button
              type="button"
              onClick={onStay}
              className="text-sm text-gray-400 transition-colors hover:text-gray-300"
            >
              {stayLabel}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60"
      role="presentation"
    >
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label={t('quests.closeDialog')}
        onClick={onStay}
      />
      <div
        className="relative mx-4 max-w-sm rounded-xl border border-slate-600 bg-slate-800 p-6 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="quest-completion-modal-title"
      >
        <div className="mb-4 text-center">
          <div className="mb-2 text-4xl" aria-hidden>
            🎉
          </div>
          <h3 id="quest-completion-modal-title" className="text-xl font-bold text-white">
            {heading}
          </h3>
          <p className="mt-2 text-sm text-gray-300">{body}</p>
          {nextLesson && showContinue ? (
            <p className="mt-1 text-sm font-medium text-blue-300">{nextLesson.title}</p>
          ) : null}
        </div>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onStay}
            className="flex-1 rounded-lg bg-slate-600 px-4 py-2 text-sm text-white transition-colors hover:bg-slate-500"
          >
            {stayLabel}
          </button>
          {showContinue ? (
            <button
              type="button"
              onClick={onContinue}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-green-500"
            >
              {continueLabel}
              <FaChevronRight className="h-3 w-3" aria-hidden />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default QuestCompletionModal;
