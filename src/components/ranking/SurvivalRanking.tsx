import React, { useEffect, useState, useCallback } from 'react';
import { useTranslation } from '@/i18n/useTranslation';
import {
  SurvivalRankingEntry,
  fetchSurvivalRanking,
  fetchUserSurvivalRank,
} from '@/platform/supabaseRanking';
import {
  fetchSurvivalCharacters,
  SurvivalCharacterRow,
} from '@/platform/supabaseSurvival';
import { useAuthStore } from '@/stores/authStore';
import GameHeader from '@/components/ui/GameHeader';
import { DEFAULT_AVATAR_URL } from '@/utils/constants';
import { FaSearch, FaPlus, FaArrowLeft } from 'react-icons/fa';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { useGeoStore } from '@/stores/geoStore';

type Difficulty = 'veryeasy' | 'easy' | 'normal' | 'hard' | 'extreme';

const DIFFICULTIES: { key: Difficulty; label: string; labelEn: string; color: string }[] = [
  { key: 'veryeasy', label: 'V.Easy', labelEn: 'V.Easy', color: 'bg-gray-600' },
  { key: 'easy', label: 'Easy', labelEn: 'Easy', color: 'bg-green-700' },
  { key: 'normal', label: 'Normal', labelEn: 'Normal', color: 'bg-blue-700' },
  { key: 'hard', label: 'Hard', labelEn: 'Hard', color: 'bg-orange-700' },
  { key: 'extreme', label: 'Extreme', labelEn: 'Extreme', color: 'bg-red-800' },
];

const PAGE_SIZE = 50;

const SurvivalRanking: React.FC = () => {
  const [open, setOpen] = useState(window.location.hash === '#survival-ranking');
  const [entries, setEntries] = useState<SurvivalRankingEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [pageOffset, setPageOffset] = useState(0);

  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);
  const [characters, setCharacters] = useState<SurvivalCharacterRow[]>([]);

  const { user, profile } = useAuthStore();
  const geoCountry = useGeoStore(state => state.country);
  const isEnglishCopy = shouldUseEnglishCopy({ rank: profile?.rank, country: profile?.country ?? geoCountry, preferredLocale: profile?.preferred_locale });
  const audienceLocale = resolveAudienceLocale({ rank: profile?.rank, country: profile?.country ?? geoCountry, preferredLocale: profile?.preferred_locale });
  const { t } = useTranslation(audienceLocale, 'community');

  useEffect(() => {
    const handler = () => setOpen(window.location.hash === '#survival-ranking');
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  }, []);

  useEffect(() => {
    fetchSurvivalCharacters()
      .then(setCharacters)
      .catch(() => {});
  }, []);

  const loadData = useCallback(async (diff: Difficulty, charId: string | null, offset: number, append: boolean) => {
    if (!append) setLoading(true);
    else setLoadingMore(true);
    try {
      const data = await fetchSurvivalRanking(diff, charId, PAGE_SIZE, offset);
      setEntries(prev => {
        if (!append) return data;
        const existIds = new Set(prev.map(e => `${e.user_id}_${e.character_id ?? ''}`));
        return [...prev, ...data.filter(e => !existIds.has(`${e.user_id}_${e.character_id ?? ''}`))];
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
      loadData(difficulty, selectedCharacterId, 0, false);
    }
  }, [open, user, difficulty, selectedCharacterId, loadData]);

  const handleLoadMore = () => {
    if (loadingMore || !hasMore) return;
    loadData(difficulty, selectedCharacterId, pageOffset, true);
  };

  const handleChangeDifficulty = (d: Difficulty) => {
    setDifficulty(d);
  };

  const handleChangeCharacter = (charId: string | null) => {
    setSelectedCharacterId(charId);
  };

  const formatSurvivalTime = (seconds: number): string => {
    if (seconds <= 0) return '-';
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    if (hours > 0) {
      return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const scrollToMyRow = async () => {
    if (!user) return;
    try {
      const rank = await fetchUserSurvivalRank(difficulty, selectedCharacterId, user.id);
      if (!rank || rank <= 0) {
        alert(t('ranking.noRecordCombination'));
        return;
      }
      const targetOffset = Math.floor((rank - 1) / PAGE_SIZE) * PAGE_SIZE;
      const page = await fetchSurvivalRanking(difficulty, selectedCharacterId, PAGE_SIZE, targetOffset);
      setEntries(prev => {
        const map = new Map(prev.map(e => [`${e.user_id}_${e.character_id ?? ''}`, e] as const));
        page.forEach(e => map.set(`${e.user_id}_${e.character_id ?? ''}`, e));
        return Array.from(map.values()).sort((a, b) => {
          if (a.survival_time_seconds !== b.survival_time_seconds) return b.survival_time_seconds - a.survival_time_seconds;
          return b.final_level - a.final_level;
        });
      });
      setTimeout(() => {
        const el = document.querySelector(`[data-survival-user-id="${user.id}"]`);
        if (el && 'scrollIntoView' in el) {
          (el as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 0);
    } catch {
      alert(t('ranking.fetchFailed'));
    }
  };

  if (!open) return null;

  const handleClose = () => {
    window.location.hash = '#ranking';
  };

  if (!user) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-gradient-game">
        <div className="bg-slate-900 p-6 rounded-lg text-white space-y-4 max-w-md border border-slate-700 shadow-2xl">
          <h4 className="text-lg font-bold text-center">
            {t('ranking.loginRequired')}
          </h4>
          <div className="flex flex-col gap-3">
            <button
              className="btn btn-sm btn-primary w-full"
              onClick={() => { window.location.hash = '#login'; }}
            >
              {t('shared.loginOrSignUp')}
            </button>
            <button
              className="btn btn-sm btn-outline w-full"
              onClick={handleClose}
            >
              {t('ranking.back')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const findMeText = t('ranking.findMe');
  const loadMoreText = t('ranking.loadMore50');
  const allCharText = t('ranking.allCharacters');

  return (
    <div className="w-full h-full flex flex-col bg-gradient-game text-white">
      <GameHeader />
      <div className="flex-1 overflow-y-auto p-4">
        {/* 戻るボタン + タイトル */}
        <div className="flex items-center gap-3 mb-4">
          <button
            onClick={handleClose}
            className="p-2 rounded-lg bg-slate-700 hover:bg-slate-600 transition-colors"
            aria-label={t('ranking.backToRankingAria')}
          >
            <FaArrowLeft className="text-sm" />
          </button>
          <h2 className="text-lg font-bold">
            {t('ranking.freePlayTitle')}
          </h2>
        </div>

        {/* 難易度タブ */}
        <div className="flex flex-wrap gap-2 mb-3">
          {DIFFICULTIES.map(d => (
            <button
              key={d.key}
              onClick={() => handleChangeDifficulty(d.key)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                difficulty === d.key
                  ? `${d.color} text-white ring-2 ring-white/30`
                  : 'bg-slate-700 text-gray-300 hover:bg-slate-600'
              }`}
            >
              {isEnglishCopy ? d.labelEn : d.label}
            </button>
          ))}
        </div>

        {/* キャラクターフィルター */}
        <div className="flex flex-wrap gap-2 mb-4">
          <button
            onClick={() => handleChangeCharacter(null)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              selectedCharacterId === null
                ? 'bg-primary-600 text-white ring-2 ring-white/30'
                : 'bg-slate-700 text-gray-300 hover:bg-slate-600'
            }`}
          >
            {allCharText}
          </button>
          {characters.map(c => (
            <button
              key={c.id}
              onClick={() => handleChangeCharacter(c.id)}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium transition-colors ${
                selectedCharacterId === c.id
                  ? 'bg-primary-600 text-white ring-2 ring-white/30'
                  : 'bg-slate-700 text-gray-300 hover:bg-slate-600'
              }`}
              title={isEnglishCopy ? (c.nameEn ?? c.name) : c.name}
            >
              <img
                src={c.avatarUrl}
                alt={c.name}
                className="w-6 h-6 rounded-full object-cover"
              />
              <span className="hidden sm:inline truncate max-w-[4rem]">
                {isEnglishCopy ? (c.nameEn ?? c.name) : c.name}
              </span>
            </button>
          ))}
        </div>

        {/* アクションバー */}
        <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
          <button
            onClick={scrollToMyRow}
            className="px-3 py-2 rounded-lg text-sm font-medium transition-colors bg-slate-700 text-gray-200 hover:bg-slate-600 inline-flex items-center gap-2"
          >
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
            <table className="w-full text-sm border-collapse min-w-[700px] sm:min-w-full">
              <thead>
                <tr className="border-b border-slate-700 text-left">
                  <th className="py-3 px-2 min-w-[2.5rem]">#</th>
                  <th className="py-3 px-2 min-w-[10rem]">{t('ranking.colUser')}</th>
                  <th className="py-3 px-2 min-w-[5rem]">{t('ranking.colCharacter')}</th>
                  <th className="py-3 px-2 min-w-[4rem]">{t('ranking.colTime')}</th>
                  <th className="py-3 px-2 min-w-[2.5rem]">Lv</th>
                  <th className="py-3 px-2 min-w-[3rem]">{t('ranking.colKills')}</th>
                  <th className="py-3 px-2 min-w-[4rem]">{t('ranking.colRank')}</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e, idx) => {
                  const isCurrentUser = user?.id === e.user_id;
                  return (
                    <tr
                      key={`${e.user_id}_${e.character_id ?? ''}`}
                      data-survival-user-id={e.user_id}
                      className={`border-b border-slate-800 hover:bg-slate-800/50 ${
                        isCurrentUser ? 'bg-primary-900/20 border-primary-500/30' : ''
                      }`}
                    >
                      <td className="py-3 px-2">
                        {idx < 3 ? (
                          <span className={`font-bold ${idx === 0 ? 'text-yellow-400' : idx === 1 ? 'text-gray-300' : 'text-amber-600'}`}>
                            {idx + 1}
                          </span>
                        ) : (
                          idx + 1
                        )}
                      </td>
                      <td className="py-3 px-2">
                        <button
                          onClick={() => {}}
                          className={`flex items-center gap-2 text-blue-400 hover:text-blue-300 hover:underline transition-colors w-full ${
                            isCurrentUser ? 'font-bold' : ''
                          }`}
                        >
                          <img
                            src={e.avatar_url || DEFAULT_AVATAR_URL}
                            alt="avatar"
                            className="w-8 h-8 rounded-full object-cover flex-shrink-0"
                          />
                          <span className="truncate min-w-0 flex-1 underline">{e.nickname}</span>
                        </button>
                      </td>
                      <td className="py-3 px-2">
                        {e.character_avatar_url ? (
                          <div className="flex items-center gap-1.5">
                            <img
                              src={e.character_avatar_url}
                              alt={e.character_name ?? ''}
                              className="w-6 h-6 rounded-full object-cover"
                            />
                            <span className="text-xs text-gray-300 truncate max-w-[4rem]">
                              {isEnglishCopy ? (e.character_name ?? '-') : (e.character_name ?? '-')}
                            </span>
                          </div>
                        ) : (
                          <span className="text-gray-500">-</span>
                        )}
                      </td>
                      <td className="py-3 px-2 text-red-300 font-mono font-bold">
                        {formatSurvivalTime(e.survival_time_seconds)}
                      </td>
                      <td className="py-3 px-2">{e.final_level}</td>
                      <td className="py-3 px-2">{e.enemies_defeated}</td>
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

export default SurvivalRanking;
