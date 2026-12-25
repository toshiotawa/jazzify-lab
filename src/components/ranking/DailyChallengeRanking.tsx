import React, { useEffect, useState, useCallback } from 'react';
import { useTranslation } from '@/i18n/useTranslation';
import {
  DailyChallengeRankingEntry,
  fetchDailyChallengeRanking,
  fetchUserDailyChallengeRank,
} from '@/platform/supabaseRanking';
import { useAuthStore } from '@/stores/authStore';
import GameHeader from '@/components/ui/GameHeader';
import { DEFAULT_AVATAR_URL } from '@/utils/constants';
import { FaSearch, FaPlus, FaArrowLeft } from 'react-icons/fa';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { useGeoStore } from '@/stores/geoStore';
import type { DailyChallengeDifficulty } from '@/types';

const DIFFICULTIES: { key: DailyChallengeDifficulty; label: string; labelEn: string; color: string }[] = [
  { key: 'super_beginner', label: '超初級', labelEn: 'S.Beginner', color: 'bg-gray-600' },
  { key: 'beginner', label: '初級', labelEn: 'Beginner', color: 'bg-green-700' },
  { key: 'intermediate', label: '中級', labelEn: 'Intermediate', color: 'bg-blue-700' },
  { key: 'advanced', label: '上級', labelEn: 'Advanced', color: 'bg-orange-700' },
  { key: 'super_advanced', label: '超上級', labelEn: 'S.Advanced', color: 'bg-red-800' },
];

const PAGE_SIZE = 50;

const DailyChallengeRanking: React.FC = () => {
  const [open, setOpen] = useState(window.location.hash === '#daily-challenge-ranking');
  const [entries, setEntries] = useState<DailyChallengeRankingEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [pageOffset, setPageOffset] = useState(0);

  const [difficulty, setDifficulty] = useState<DailyChallengeDifficulty>('super_beginner');

  const { user, profile } = useAuthStore();
  const geoCountry = useGeoStore(state => state.country);
  const isEnglishCopy = shouldUseEnglishCopy({ rank: profile?.rank, country: profile?.country ?? geoCountry, preferredLocale: profile?.preferred_locale });
  const audienceLocale = resolveAudienceLocale({ rank: profile?.rank, country: profile?.country ?? geoCountry, preferredLocale: profile?.preferred_locale });
  const { t } = useTranslation(audienceLocale, 'community');

  useEffect(() => {
    const handler = () => setOpen(window.location.hash === '#daily-challenge-ranking');
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  }, []);

  const loadData = useCallback(async (diff: DailyChallengeDifficulty, offset: number, append: boolean) => {
    if (!append) setLoading(true);
    else setLoadingMore(true);
    try {
      const data = await fetchDailyChallengeRanking(diff, PAGE_SIZE, offset);
      setEntries(prev => {
        if (!append) return data;
        const existIds = new Set(prev.map(e => e.user_id));
        return [...prev, ...data.filter(e => !existIds.has(e.user_id))];
      });
      setPageOffset(offset + PAGE_SIZE);
      setHasMore(data.length >= PAGE_SIZE);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    if (open && user) {
      setEntries([]);
      setPageOffset(0);
      setHasMore(true);
      loadData(difficulty, 0, false);
    }
  }, [open, user, difficulty, loadData]);

  const handleLoadMore = () => {
    if (loadingMore || !hasMore) return;
    loadData(difficulty, pageOffset, true);
  };

  const scrollToMyRow = async () => {
    if (!user) return;
    try {
      const rank = await fetchUserDailyChallengeRank(difficulty, user.id);
      if (!rank || rank <= 0) {
        alert(t('ranking.noRecordDifficulty'));
        return;
      }
      const targetOffset = Math.floor((rank - 1) / PAGE_SIZE) * PAGE_SIZE;
      const page = await fetchDailyChallengeRanking(difficulty, PAGE_SIZE, targetOffset);
      setEntries(prev => {
        const map = new Map(prev.map(e => [e.user_id, e] as const));
        page.forEach(e => map.set(e.user_id, e));
        return Array.from(map.values()).sort((a, b) => b.best_score - a.best_score);
      });
      setTimeout(() => {
        const el = document.querySelector(`[data-dc-user-id="${user.id}"]`);
        if (el && 'scrollIntoView' in el) {
          (el as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 0);
    } catch {
      alert(t('ranking.fetchFailed'));
    }
  };

  if (!open) return null;

  const handleClose = () => { window.location.hash = '#ranking'; };

  if (!user) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-gradient-game">
        <div className="bg-slate-900 p-6 rounded-lg text-white space-y-4 max-w-md border border-slate-700 shadow-2xl">
          <h4 className="text-lg font-bold text-center">
            {t('ranking.loginRequired')}
          </h4>
          <div className="flex flex-col gap-3">
            <button className="btn btn-sm btn-primary w-full" onClick={() => { window.location.hash = '#login'; }}>
              {t('shared.loginOrSignUp')}
            </button>
            <button className="btn btn-sm btn-outline w-full" onClick={handleClose}>
              {t('ranking.back')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const findMeText = t('ranking.findMe');
  const loadMoreText = t('ranking.loadMore50');

  return (
    <div className="w-full h-full flex flex-col bg-gradient-game text-white">
      <GameHeader />
      <div className="flex-1 overflow-y-auto p-4">
        <div className="flex items-center gap-3 mb-4">
          <button onClick={handleClose} className="p-2 rounded-lg bg-slate-700 hover:bg-slate-600 transition-colors" aria-label={t('ranking.back')}>
            <FaArrowLeft className="text-sm" />
          </button>
          <h2 className="text-lg font-bold">
            {t('ranking.dailyChallengeTitle')}
          </h2>
        </div>

        {/* 難易度タブ */}
        <div className="flex flex-wrap gap-2 mb-4">
          {DIFFICULTIES.map(d => (
            <button
              key={d.key}
              onClick={() => setDifficulty(d.key)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                difficulty === d.key
                  ? `${d.color} text-white ring-2 ring-white/30`
                  : 'bg-slate-700 text-gray-300 hover:bg-slate-600'
              }`}
            >
              {t(d.key === 'super_beginner' ? 'ranking.diffSuperBeginner' : d.key === 'beginner' ? 'ranking.diffBeginner' : d.key === 'intermediate' ? 'ranking.diffIntermediate' : d.key === 'advanced' ? 'ranking.diffAdvanced' : 'ranking.diffSuperAdvanced')}
            </button>
          ))}
        </div>

        {/* アクションバー */}
        <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
          <button onClick={scrollToMyRow} className="px-3 py-2 rounded-lg text-sm font-medium bg-slate-700 text-gray-200 hover:bg-slate-600 inline-flex items-center gap-2">
            <FaSearch /> {findMeText}
          </button>
          <button
            onClick={handleLoadMore}
            disabled={!hasMore || loadingMore}
            className={`px-3 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 ${
              !hasMore ? 'bg-slate-800 text-gray-500' : 'bg-primary-600 text-white hover:bg-primary-500'
            } ${loadingMore ? 'opacity-70' : ''}`}
          >
            <FaPlus /> {loadMoreText}
          </button>
        </div>

        {loading ? (
          <p className="text-center text-gray-400">{t('diary.loading')}</p>
        ) : entries.length === 0 ? (
          <p className="text-center text-gray-400">
            {t('ranking.noRecords')}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[560px] sm:min-w-full">
              <thead>
                <tr className="border-b border-slate-700 text-left">
                  <th className="py-3 px-2 min-w-[2.5rem]">#</th>
                  <th className="py-3 px-2 min-w-[10rem]">{t('ranking.colUser')}</th>
                  <th className="py-3 px-2 min-w-[4rem]">{t('ranking.colBestScore')}</th>
                  <th className="py-3 px-2 min-w-[3rem]">{t('ranking.colPlays')}</th>
                  <th className="py-3 px-2 min-w-[4rem]">{t('ranking.colRank')}</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e, idx) => {
                  const isCurrentUser = user?.id === e.user_id;
                  return (
                    <tr
                      key={e.user_id}
                      data-dc-user-id={e.user_id}
                      className={`border-b border-slate-800 hover:bg-slate-800/50 ${
                        isCurrentUser ? 'bg-primary-900/20 border-primary-500/30' : ''
                      }`}
                    >
                      <td className="py-3 px-2">
                        {idx < 3 ? (
                          <span className={`font-bold ${idx === 0 ? 'text-yellow-400' : idx === 1 ? 'text-gray-300' : 'text-amber-600'}`}>
                            {idx + 1}
                          </span>
                        ) : (idx + 1)}
                      </td>
                      <td className="py-3 px-2">
                        <button
                          onClick={() => {}}
                          className={`flex items-center gap-2 text-blue-400 hover:text-blue-300 hover:underline transition-colors w-full ${isCurrentUser ? 'font-bold' : ''}`}
                        >
                          <img src={e.avatar_url || DEFAULT_AVATAR_URL} alt="avatar" className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
                          <span className="truncate min-w-0 flex-1 underline">{e.nickname}</span>
                        </button>
                      </td>
                      <td className="py-3 px-2 text-yellow-300 font-mono font-bold">{e.best_score}</td>
                      <td className="py-3 px-2 text-gray-300">{e.play_count}</td>
                      <td className="py-3 px-2">
                        <span className="capitalize text-xs">{e.rank}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default DailyChallengeRanking;
