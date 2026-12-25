import React from 'react';
import { useTranslation } from '@/i18n/useTranslation';
import { FaCheck, FaLock, FaPlay } from 'react-icons/fa';
import { cn } from '@/utils/cn';
import type { PlayMapNode } from '@/platform/supabasePlayMap';
import type { PlayBlockLayout } from '@/components/play/defenseDescent/playDescentLayout';
import { resolveLocalizedRecordField, type AppLocale } from '@/i18n/locales';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale, resolveFallbackAppLocale } from '@/utils/globalAudience';

interface DefenseDescentSidePanelProps {
  isEnglishCopy: boolean;
  totalClearedCount: number;
  totalStageNodes: number;
  activeBlock: PlayBlockLayout | null;
  blockClearedCount: number;
  selectedNode: PlayMapNode | null;
  selectedNodeCleared: boolean;
  selectedNodeUnlocked: boolean;
  bestSurviveSec: number | null;
  bestStarRank: 1 | 2 | 3 | null;
  bestEndlessEnemiesDefeated: number | null;
  onOpenEndlessRanking: () => void;
  onStart: () => void;
  onStartPractice: () => void;
  onStartPerformance: () => void;
  onRequestUpgrade: () => void;
  startLocked: boolean;
}

export const DefenseDescentSidePanel: React.FC<DefenseDescentSidePanelProps> = ({
  isEnglishCopy,
  totalClearedCount,
  totalStageNodes,
  activeBlock,
  blockClearedCount,
  selectedNode,
  selectedNodeCleared,
  selectedNodeUnlocked,
  bestSurviveSec,
  bestStarRank,
  bestEndlessEnemiesDefeated,
  onOpenEndlessRanking,
  onStart,
  onStartPractice,
  onStartPerformance,
  onRequestUpgrade,
  startLocked,
}) => {
  const profile = useAuthStore((state) => state.profile);
  const geoCountry = useGeoStore((state) => state.country);
  const resolvedLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const audienceLocale: AppLocale = isEnglishCopy
    ? (resolvedLocale === 'ja' ? 'en' : resolvedLocale)
    : 'ja';
  const { t } = useTranslation(audienceLocale, 'game');
  const totalProgressPct = Math.round((totalClearedCount / Math.max(1, totalStageNodes)) * 100);
  const blockStageCount = activeBlock
    ? activeBlock.nodes.filter((n) => n.node.nodeKind === 'stage').length
    : 0;
  const blockProgressPct = blockStageCount > 0
    ? Math.round((blockClearedCount / blockStageCount) * 100)
    : 0;
  const showStageLaunchButtons = selectedNode?.nodeKind === 'stage';

  return (
    <aside
      className="flex h-full w-full flex-col gap-4 overflow-y-auto border border-amber-500/15 bg-gradient-to-b from-[#140c1f]/90 to-[#060410]/95 p-5 text-white font-sans shadow-[inset_0_0_60px_rgba(0,0,0,0.6)] rounded-xl md:rounded-l-none md:rounded-r-xl md:border-l-0"
      aria-label={t('play.defensePanelAria')}
    >
      <div className="rounded-lg border border-white/5 bg-black/30 p-3">
        <p className="text-[10px] font-bold tracking-[0.2em] text-amber-200/70">
          {t('play.phraseDefenseTitle')}
        </p>
        <h2 className="mt-1 text-lg font-extrabold text-amber-100">
          {t('play.castleDescent')}
        </h2>
        <p className="mt-2 text-xs text-slate-300">
          {t('play.totalProgress')}: {totalClearedCount}/{totalStageNodes} ({totalProgressPct}%)
        </p>
      </div>

      {activeBlock && (
        <div className="rounded-lg border border-white/5 bg-black/30 p-3">
          <p className="text-xs font-bold text-amber-200/80">
            {resolveLocalizedRecordField(
              { label: activeBlock.label, label_en: activeBlock.labelEn, i18n: activeBlock.i18n },
              'label',
              audienceLocale,
            )}
          </p>
          <p className="mt-1 text-xs text-slate-300">
            {t('play.blockProgress')}: {blockClearedCount}/{blockStageCount} ({blockProgressPct}%)
          </p>
        </div>
      )}

      {selectedNode ? (
        <div className="rounded-lg border border-amber-500/20 bg-black/35 p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-base font-bold text-white">
              {resolveLocalizedRecordField(
                { title: selectedNode.title, title_en: selectedNode.titleEn, i18n: selectedNode.i18n },
                'title',
                audienceLocale,
              )}
            </h3>
            {selectedNode.nodeKind === 'stage' && (() => {
              const earnedStars = selectedNodeCleared && bestStarRank != null ? bestStarRank : 0;
              return (
                <span
                  className="shrink-0 text-base leading-none tracking-widest"
                  aria-label={t('defense.starsAria', { count: earnedStars })}
                >
                  {[1, 2, 3].map((index) => (
                    <span
                      key={index}
                      className={index <= earnedStars ? 'text-amber-300' : 'text-slate-500'}
                    >
                      {index <= earnedStars ? '★' : '☆'}
                    </span>
                  ))}
                </span>
              );
            })()}
          </div>
          {selectedNode.difficultyLevel != null && (
            <p className="mt-1 text-xs text-amber-200/80">
              Lv.{selectedNode.difficultyLevel}
            </p>
          )}
          <p className="mt-2 flex items-center gap-2 text-xs text-slate-300">
            {selectedNodeCleared ? (
              <>
                <FaCheck className="text-emerald-400" aria-hidden />
                {t('defenseTut.cleared')}
              </>
            ) : selectedNodeUnlocked ? (
              t('play.readyToPlay')
            ) : (
              <>
                <FaLock className="text-slate-500" aria-hidden />
                {t('play.clearPrevFirst')}
              </>
            )}
          </p>
          {bestSurviveSec != null && (
            <p className="mt-1 text-xs text-emerald-300">
              {t('play.bestSurvive', { sec: bestSurviveSec })}
            </p>
          )}
          {selectedNode.nodeKind === 'stage' && (
            <div className="mt-3 rounded-lg border border-slate-600/60 bg-black/25 p-3 text-left">
              <p className="text-[10px] font-bold tracking-wider text-slate-400">
                {t('defense.starRank')}
              </p>
              <p className="mt-1 text-xs text-slate-300">
                {t('play.starLegend')}
              </p>
              <p className="mt-3 text-[10px] font-bold tracking-wider text-slate-400">
                {t('defense.endlessMode')}
              </p>
              <p className="mt-1 text-xs text-amber-100">
                {t('defense.yourBestKo')}
                <span className="font-bold tabular-nums">
                  {bestEndlessEnemiesDefeated ?? '—'}
                </span>
              </p>
              <button
                type="button"
                className="mt-2 w-full rounded-md border border-indigo-400/40 bg-indigo-950/40 py-2 text-xs font-semibold text-indigo-100 hover:bg-indigo-900/50"
                onClick={onOpenEndlessRanking}
              >
                {t('training.viewRanking')}
              </button>
            </div>
          )}
          {startLocked ? (
            <button
              type="button"
              className="mt-4 w-full rounded-lg bg-amber-600 py-2.5 text-sm font-bold text-white hover:bg-amber-500"
              onClick={onRequestUpgrade}
            >
              {t('play.upgradeToUnlock')}
            </button>
          ) : showStageLaunchButtons ? (
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                className={cn(
                  'flex-1 rounded-lg py-2.5 text-sm font-bold text-white',
                  selectedNodeUnlocked
                    ? 'bg-emerald-700 hover:bg-emerald-600'
                    : 'cursor-not-allowed bg-slate-700 text-slate-400',
                )}
                onClick={onStartPractice}
                disabled={!selectedNodeUnlocked}
              >
                {t('controls.practice')}
              </button>
              <button
                type="button"
                className={cn(
                  'flex-1 rounded-lg py-2.5 text-sm font-bold text-white',
                  selectedNodeUnlocked
                    ? 'bg-indigo-600 hover:bg-indigo-500'
                    : 'cursor-not-allowed bg-slate-700 text-slate-400',
                )}
                onClick={onStartPerformance}
                disabled={!selectedNodeUnlocked}
              >
                {t('controls.performance')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={cn(
                'mt-4 flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-bold text-white',
                selectedNodeUnlocked
                  ? 'bg-indigo-600 hover:bg-indigo-500'
                  : 'cursor-not-allowed bg-slate-700 text-slate-400',
              )}
              onClick={onStart}
              disabled={!selectedNodeUnlocked}
            >
              <FaPlay aria-hidden />
              {t('play.start')}
            </button>
          )}
        </div>
      ) : (
        <p className="text-center text-xs text-slate-400">
          {t('play.tapNodeHint')}
        </p>
      )}
    </aside>
  );
};

export default DefenseDescentSidePanel;
