import React from 'react';
import { FaCheck, FaLock, FaPlay } from 'react-icons/fa';
import { cn } from '@/utils/cn';
import type { PlayMapNode } from '@/platform/supabasePlayMap';
import type { PlayBlockLayout } from '@/components/play/defenseDescent/playDescentLayout';
import { resolveLocalizedRecordField, type AppLocale } from '@/i18n/locales';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';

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
      aria-label={isEnglishCopy ? 'Phrase Defense info panel' : 'フレーズディフェンス情報パネル'}
    >
      <div className="rounded-lg border border-white/5 bg-black/30 p-3">
        <p className="text-[10px] font-bold tracking-[0.2em] text-amber-200/70">
          {isEnglishCopy ? 'PHRASE DEFENSE' : 'フレーズディフェンス'}
        </p>
        <h2 className="mt-1 text-lg font-extrabold text-amber-100">
          {isEnglishCopy ? 'Castle Descent' : '魔王城降下'}
        </h2>
        <p className="mt-2 text-xs text-slate-300">
          {isEnglishCopy ? 'Total progress' : '全体進捗'}: {totalClearedCount}/{totalStageNodes} ({totalProgressPct}%)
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
            {isEnglishCopy ? 'Block progress' : 'ブロック進捗'}: {blockClearedCount}/{blockStageCount} ({blockProgressPct}%)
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
                  aria-label={isEnglishCopy ? `${earnedStars} of 3 stars` : `星${earnedStars}/3`}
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
                {isEnglishCopy ? 'Cleared' : 'クリア済み'}
              </>
            ) : selectedNodeUnlocked ? (
              isEnglishCopy ? 'Ready to play' : 'プレイ可能'
            ) : (
              <>
                <FaLock className="text-slate-500" aria-hidden />
                {isEnglishCopy
                  ? 'Clear the previous stage or quest first'
                  : '前のステージ／クエストをクリアしてください'}
              </>
            )}
          </p>
          {bestSurviveSec != null && (
            <p className="mt-1 text-xs text-emerald-300">
              {isEnglishCopy ? `Best survive: ${bestSurviveSec}s` : `ベスト生存: ${bestSurviveSec}秒`}
            </p>
          )}
          {selectedNode.nodeKind === 'stage' && (
            <div className="mt-3 rounded-lg border border-slate-600/60 bg-black/25 p-3 text-left">
              <p className="text-[10px] font-bold tracking-wider text-slate-400">
                {isEnglishCopy ? 'STAR RANK' : 'クリアランク'}
              </p>
              <p className="mt-1 text-xs text-slate-300">
                {isEnglishCopy
                  ? '★★★ MAX HP · ★★☆ 50–99% · ★☆☆ 1–49%'
                  : '★★★ 体力MAX · ★★☆ 50〜99% · ★☆☆ 1〜49%'}
              </p>
              <p className="mt-3 text-[10px] font-bold tracking-wider text-slate-400">
                {isEnglishCopy ? 'ENDLESS' : 'エンドレスモード'}
              </p>
              <p className="mt-1 text-xs text-amber-100">
                {isEnglishCopy ? 'Your best: ' : '自己ベスト撃破数: '}
                <span className="font-bold tabular-nums">
                  {bestEndlessEnemiesDefeated ?? '—'}
                </span>
              </p>
              <button
                type="button"
                className="mt-2 w-full rounded-md border border-indigo-400/40 bg-indigo-950/40 py-2 text-xs font-semibold text-indigo-100 hover:bg-indigo-900/50"
                onClick={onOpenEndlessRanking}
              >
                {isEnglishCopy ? 'View ranking' : 'ランキングを見る'}
              </button>
            </div>
          )}
          {startLocked ? (
            <button
              type="button"
              className="mt-4 w-full rounded-lg bg-amber-600 py-2.5 text-sm font-bold text-white hover:bg-amber-500"
              onClick={onRequestUpgrade}
            >
              {isEnglishCopy ? 'Upgrade to unlock' : 'アップグレードして解放'}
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
                {isEnglishCopy ? 'Practice' : '練習'}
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
                {isEnglishCopy ? 'Performance' : '本番'}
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
              {isEnglishCopy ? 'Start' : '開始'}
            </button>
          )}
        </div>
      ) : (
        <p className="text-center text-xs text-slate-400">
          {isEnglishCopy
            ? 'Tap a node on the map to view details.'
            : 'マップのノードをタップすると詳細が表示されます。'}
        </p>
      )}
    </aside>
  );
};

export default DefenseDescentSidePanel;
