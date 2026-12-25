import { useTranslation } from '@/i18n/useTranslation';
import React, { useEffect, useState } from 'react';
import { FaCalendarAlt, FaHeart, FaChevronDown, FaEdit, FaTrash, FaSave, FaTimes, FaCrown, FaTrophy, FaGraduationCap, FaGem, FaStar, FaMedal, FaHatWizard, FaSkull } from 'react-icons/fa';
import DiaryFeed from './DiaryFeed';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import DiaryEditor from './DiaryEditor';
import { fetchUserDiaries } from '@/platform/supabaseDiary';
import { useDiaryStore } from '@/stores/diaryStore';
import { useToast } from '@/stores/toastStore';
import GameHeader from '@/components/ui/GameHeader';
import { DEFAULT_AVATAR_URL } from '@/utils/constants';
import { DEFAULT_TITLE, type Title, TITLES, MISSION_TITLES, LESSON_TITLES, WIZARD_TITLES, getTitleRequirement } from '@/utils/titleConstants';
import { fetchUserStats, UserStats } from '@/platform/supabaseUserStats';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { translateTitle, translateTitleRequirement } from '@/utils/titleTranslations';
import { getMembershipLabel } from '@/utils/membership';

interface UserDiary {
  id: string;
  content: string;
  practice_date: string;
  created_at: string;
  likes: number;
  comment_count: number;
  image_url?: string;
}

interface UserProfile {
  nickname: string;
  avatar_url?: string;
  level: number;
  rank: string;
  xp?: number;
  bio?: string | null;
  twitter_handle?: string | null;
  selected_title?: string | null;
}

/**
 * ユーザー個人の日記ページ
 * Hash: #diary-user?id=USER_ID で表示
 */
const DiaryPage: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [diaries, setDiaries] = useState<UserDiary[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [userStats, setUserStats] = useState<UserStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { user, profile: authProfile, optimisticAvatarUrl } = useAuthStore();
  const geoCountry = useGeoStore(s => s.country);
  const audienceLocale = resolveAudienceLocale({
    rank: authProfile?.rank,
    country: authProfile?.country ?? geoCountry,
    preferredLocale: authProfile?.preferred_locale,
  });
  const { t } = useTranslation(audienceLocale, 'community');
  // Load and subscribe to `common` so membership.* labels translate into all 8 locales.
  useTranslation(audienceLocale, 'common');
  const isStandardGlobal = authProfile?.rank === 'standard_global';
  const isEnglishCopy = shouldUseEnglishCopy({
    rank: authProfile?.rank,
    geoCountryHint: geoCountry,
    preferredLocale: authProfile?.preferred_locale,
  });
  const { fetchLikeUsers, likeUsers, comments, fetchComments, update, deleteDiary, like } = useDiaryStore();
  const { addComment, deleteComment, likeComment } = useDiaryStore();
  const [commentText, setCommentText] = useState<Record<string, string>>({});
  const [openSection, setOpenSection] = useState<Record<string, {likes:boolean;comments:boolean}>>({});
  const [editingId, setEditingId] = useState<string|null>(null);
  const [editText, setEditText] = useState<string>('');
  const toast = useToast();
  // タイトルのホバー/クリック状態（フックは常にトップレベルで宣言）
  const [hoveredTitle, setHoveredTitle] = useState<boolean>(false);
  const [clickedTitle, setClickedTitle] = useState<boolean>(false);

  useEffect(() => {
    const checkHash = () => {
      const hash = window.location.hash;
      if (hash.startsWith('#diary-user')) {
        const urlParams = new URLSearchParams(hash.split('?')[1] || '');
        const id = urlParams.get('id');
        setUserId(id);
        setOpen(!!id);
      } else if (hash === '#diary' || hash.startsWith('#diary?')) {
        setOpen(true);
        setUserId(null);
      } else {
        setOpen(false);
        setUserId(null);
      }
    };

    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  useEffect(() => {
    if (open && userId) {
      loadUserDiaries(userId);
    }
  }, [open, userId]);

  const loadUserDiaries = async (targetUserId: string) => {
    setLoading(true);
    setError(null);
    
    try {
      const [result, stats] = await Promise.all([
        fetchUserDiaries(targetUserId),
        fetchUserStats(targetUserId).catch(() => null),
      ]);
      setDiaries(result.diaries);
      setProfile(result.profile);
      setUserStats(stats);
    } catch (e: any) {
      setError(e.message || t('diary.dataLoadFailed'));
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    window.location.href = '/main#dashboard';
  };

  if (!open) return null;

  if (!userId) {
    // Standard(Global) とゲストユーザーはコミュニティにアクセス不可
    if (!user || isStandardGlobal) {
      return (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-gradient-game">
          <div className="bg-slate-900 p-6 rounded-lg text-white space-y-4 max-w-md border border-slate-700 shadow-2xl">
            <h4 className="text-lg font-bold text-center">{t('diary.loginRequiredTitle')}</h4>
            <p className="text-center text-gray-300">{t('diary.loginRequiredBody')}</p>
            <div className="flex flex-col gap-3">
              <button 
                className="btn btn-sm btn-primary w-full" 
                onClick={() => { window.location.hash = '#login'; }}
              >
                {t('shared.loginOrSignUp')}
              </button>
              <button 
                className="btn btn-sm btn-outline w-full" 
                onClick={() => { window.location.href = '/main#dashboard'; }}
              >
                {t('shared.backToDashboard')}
              </button>
            </div>
          </div>
        </div>
      );
    }

    // ログインユーザーの場合のコミュニティ画面
    return (
      <div className="w-full h-full flex flex-col bg-gradient-game text-white">
        <GameHeader />
        <div className="flex-1 overflow-y-auto p-4">
          <div className="fixed inset-0 z-40 flex flex-col bg-slate-900 text-white overflow-y-auto pt-20 sm:pt-24">
            <div className="p-4 flex-1 overflow-y-auto space-y-4">
              <DiaryEditor />
              <DiaryFeed />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 称号の種類を判定する関数
  const getTitleType = (title: string): 'level' | 'mission' | 'lesson' | 'wizard' => {
    // レベル称号の判定
    if (TITLES.includes(title as any)) {
      return 'level';
    }
    // ミッション称号の判定
    if (MISSION_TITLES.some(mt => mt.name === title)) {
      return 'mission';
    }
    // レッスン称号の判定
    if (LESSON_TITLES.some(lt => lt.name === title)) {
      return 'lesson';
    }
    // 魔法使い称号の判定
    if (WIZARD_TITLES.includes(title as any)) {
      return 'wizard';
    }
    // デフォルトはレベル称号
    return 'level';
  };

  // 称号タイプに応じたアイコンを取得する関数
  const getTitleIcon = (title: string) => {
    const titleType = getTitleType(title);
    switch (titleType) {
      case 'level':
        return <FaCrown className="text-xs flex-shrink-0 text-yellow-400" />;
      case 'mission':
        return <FaTrophy className="text-xs flex-shrink-0 text-purple-400" />;
      case 'lesson':
        return <FaGraduationCap className="text-xs flex-shrink-0 text-blue-400" />;
      case 'wizard':
        return <FaHatWizard className="text-xs flex-shrink-0 text-green-400" />;
      default:
        return <FaCrown className="text-xs flex-shrink-0 text-yellow-400" />;
    }
  };

  // ランクに応じたアイコンを取得する関数
  const getRankIcon = (rank: string) => {
    switch (rank.toLowerCase()) {
      case 'black':
        return <FaCrown className="text-slate-200 text-lg" />;
      case 'platinum':
        return <FaCrown className="text-purple-400 text-lg" />;
      case 'premium':
        return <FaGem className="text-yellow-400 text-lg" />;
      case 'standard':
      case 'standard_global':
        return <FaStar className="text-blue-400 text-sm" />;
      case 'free':
      default:
        return <FaMedal className="text-gray-400 text-sm" />;
    }
  };

  

  return (
    <div className="w-full h-full flex flex-col bg-gradient-game text-white">
      <GameHeader />
      <div className="flex-1 overflow-y-auto p-4">
        <div className="fixed inset-0 z-40 flex flex-col bg-slate-900 text-white pt-20 sm:pt-24">

          {/* コンテンツエリア - プロフィールと日記を一緒にスクロール */}
          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center h-full">
                <p className="text-gray-400">{t('diary.loading')}</p>
              </div>
            ) : error ? (
              <div className="flex items-center justify-center h-full">
                <p className="text-red-400">{error}</p>
              </div>
            ) : (
              <div className="pb-6">
                {/* 説明セクション */}
                <div className="px-4 sm:px-6 pt-4">
                  <div className="p-4 bg-slate-800 rounded-lg border border-slate-700">
                    <div className="flex items-center space-x-2 mb-1">
                      <FaCalendarAlt className="text-blue-400 text-sm" />
                      <h3 className="text-sm font-semibold">{t('diary.title')}</h3>
                    </div>
                    <p className="text-gray-300 text-xs sm:text-sm">
                      {t('diary.intro')}
                    </p>
                  </div>
                </div>

                {/* ユーザープロフィール */}
                {profile && (
                  <div className="p-4 sm:p-6 border-b border-slate-700">
                    <div className="flex items-center space-x-4">
                      <img
                        src={(userId === user?.id ? optimisticAvatarUrl : null) || profile.avatar_url || DEFAULT_AVATAR_URL}
                        alt="avatar"
                        className="w-16 h-16 rounded-full object-cover"
                      />
                      <div>
                        <h3 className="text-xl font-extrabold tracking-tight user-name">{profile.nickname}</h3>
                        {/* 称号表示（standard_globalユーザーは非表示、閲覧者がstd_globalの場合も非表示） */}
                        {!isStandardGlobal && profile.rank !== 'standard_global' && (
                        <div className="relative mb-2 mt-1">
                          <div
                            className="flex items-center space-x-2 cursor-help"
                            onMouseEnter={()=>setHoveredTitle(true)}
                            onMouseLeave={()=>setHoveredTitle(false)}
                            onClick={(e)=>{ e.stopPropagation(); setClickedTitle(v=>!v); }}
                          >
                            {getTitleIcon((profile.selected_title as Title) || DEFAULT_TITLE)}
                            <span className="text-yellow-400 font-medium text-sm truncate max-w-[240px]">
                              {translateTitle((profile.selected_title as Title) || DEFAULT_TITLE, isEnglishCopy)}
                            </span>
                          </div>
                          {(hoveredTitle || clickedTitle) && (
                            <div 
                              className="absolute z-50 bg-gray-900 text-white text-xs p-2 rounded shadow-lg whitespace-nowrap"
                              style={{ bottom: '100%', left: 0, marginBottom: '4px' }}
                            >
                              {translateTitleRequirement(getTitleRequirement((profile.selected_title as Title) || DEFAULT_TITLE), isEnglishCopy)}
                              <div className="absolute w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-900" style={{ bottom: '-4px', left: '12px' }} />
                            </div>
                          )}
                        </div>
                        )}
                        <div className="flex items-center space-x-3 text-sm text-gray-400 font-stat">
                          <span>Lv.{profile.level}</span>
                          <div className="flex items-center space-x-1">
                            {getRankIcon(profile.rank)}
                            <span>{getMembershipLabel(profile.rank, audienceLocale)}</span>
                          </div>
                          <span>{t('diary.totalXp')} {profile.xp?.toLocaleString() || '0'}</span>
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-3 text-sm" role="group" aria-label={t('diary.achievementsAria')}>
                          <div className="flex items-center space-x-2" aria-label={t('diary.missionsLabel')}>
                            <FaTrophy className="text-purple-400" aria-hidden="true" />
                            <span className="text-gray-400">{t('diary.missionsLabel')}</span>
                            <span className="font-semibold text-white font-stat">{userStats?.missionCompletedCount ?? 0}</span>
                          </div>
                          <div className="flex items-center space-x-2" aria-label={t('diary.questsLabel')}>
                            <FaGraduationCap className="text-blue-400" aria-hidden="true" />
                            <span className="text-gray-400">{t('diary.questsLabel')}</span>
                            <span className="font-semibold text-white font-stat">{userStats?.lessonCompletedCount ?? 0}</span>
                          </div>
                          {(userStats?.survivalBestTimeSeconds ?? 0) > 0 && (
                            <div className="flex items-center space-x-2" aria-label={t('diary.survivalLabel')}>
                              <FaSkull className="text-red-400" aria-hidden="true" />
                              <span className="text-gray-400">{t('diary.survivalLabel')}</span>
                              <span className="font-semibold text-white">{Math.floor((userStats?.survivalBestTimeSeconds ?? 0) / 60)}{t('diary.minutesUnit')}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {profile.bio && (
                      <p className="mt-3 text-sm text-gray-300 whitespace-pre-wrap">{profile.bio}</p>
                    )}
                  </div>
                )}

                {/* 日記一覧（英語版ユーザーには非表示） */}
                {isEnglishCopy ? (
                  <div className="p-4 sm:p-6 text-center text-gray-400 py-8">
                    <p className="mb-2">{t('diary.jpOnlyBody')}</p>
                    <p className="text-sm">{t('diary.jpOnlySub')}</p>
                    <button 
                      className="btn btn-sm btn-outline mt-4" 
                      onClick={() => { window.location.hash = '#dashboard'; }}
                    >
                      {t('diary.backToDashboard')}
                    </button>
                  </div>
                ) : (
                <div className="p-4 sm:p-6">
                  {diaries.length === 0 ? (
                    <p className="text-center text-gray-400 py-8">
                      {t('diary.noDiaryYet')}
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {diaries.map(diary => (
                        <div key={diary.id} className="bg-slate-800 rounded-lg p-4 relative">
                          <div className="flex items-center justify-between mb-3 text-sm text-gray-400">
                            <div className="flex items-center space-x-2">
                              <FaCalendarAlt className="w-4 h-4" />
                              <button className="hover:text-blue-400" onClick={()=>{window.location.href = `/main#diary-detail?id=${diary.id}`;}}>{diary.practice_date}</button>
                              <span className="ml-2">{new Date(diary.created_at).toLocaleTimeString('ja-JP', { hour:'2-digit', minute:'2-digit', timeZone:'Asia/Tokyo' })}</span>
                            </div>
                            <div className="flex items-center space-x-3">
                              <button
                                className="flex items-center space-x-1 hover:text-pink-400"
                                onClick={async ()=>{
                                  try{
                                    await like(diary.id);
                                    setDiaries(prev => prev.map(d => d.id===diary.id ? { ...d, likes: d.likes + 1 } : d));
                                  }catch(e:any){ toast.error(e.message||t('diary.likeFailed')); }
                                }}
                              >
                                <FaHeart className="w-4 h-4 text-pink-400" />
                                <span>{diary.likes}</span>
                              </button>
                              <button
                                className="flex items-center space-x-1 hover:text-blue-400"
                                onClick={async ()=>{
                                  if(!likeUsers[diary.id]) await fetchLikeUsers(diary.id);
                                  setOpenSection(s=>({ ...s, [diary.id]: {likes:!s[diary.id]?.likes, comments: s[diary.id]?.comments||false} }));
                                }}
                              >
                                {t('diary.likedBy')}
                                <FaChevronDown className="ml-1" />
                              </button>
                            </div>
                          </div>
                          {editingId===diary.id ? (
                            <>
                              <textarea className="w-full bg-slate-700 p-2 rounded text-sm" rows={4} value={editText} onChange={e=>setEditText(e.target.value)} />
                              <div className="flex space-x-2 text-xs mt-2">
                                <button className="btn btn-xs btn-primary flex items-center" onClick={async()=>{try{await update(diary.id, editText); setEditingId(null);}catch(e:any){toast.error(e.message);}}}><FaSave className="mr-1"/>{t('diary.save')}</button>
                                <button className="btn btn-xs btn-outline flex items-center" onClick={()=>setEditingId(null)}><FaTimes className="mr-1"/>{t('diary.cancel')}</button>
                              </div>
                            </>
                          ) : (
                            <>
                              <p className="text-gray-100 leading-relaxed whitespace-pre-wrap">{diary.content}</p>
                              {diary.image_url && (
                                <div className="mt-3">
                                  <img 
                                    src={diary.image_url} 
                                    alt={t('diary.imageAlt')} 
                                    className="rounded-lg max-w-full h-auto"
                                    style={{ maxHeight: '400px' }}
                                  />
                                </div>
                              )}
                            </>
                          )}

                          {/* Owner controls */}
                          {user?.id === userId && editingId!==diary.id && (
                            <div className="flex space-x-3 text-xs mt-2">
                              <button className="flex items-center text-blue-400 hover:text-blue-300" onClick={()=>{setEditingId(diary.id); setEditText(diary.content);}}><FaEdit className="mr-1"/>{t('diary.edit')}</button>
                              <button className="flex items-center text-red-400 hover:text-red-300" onClick={async()=>{if(!confirm(t('diary.deleteConfirm')))return; try{await deleteDiary(diary.id); setDiaries(prev=>prev.filter(d=>d.id!==diary.id));}catch(e:any){toast.error(e.message);} }}><FaTrash className="mr-1"/>{t('diary.delete')}</button>
                            </div>
                          )}

                          {/* Likes popup */}
                          {openSection[diary.id]?.likes && likeUsers[diary.id] && (
                            <div className="absolute right-4 top-12 bg-slate-700 rounded shadow-lg p-2 w-52 max-h-60 overflow-y-auto space-y-1 z-20 whitespace-nowrap">
                              {likeUsers[diary.id].map(u=>(
                                <div key={u.user_id} className="flex items-center space-x-2 text-xs text-gray-200">
                                  <button onClick={()=>{window.location.href=`/main#diary-user?id=${u.user_id}`;}}>
                                    <img src={u.avatar_url||DEFAULT_AVATAR_URL} className="w-6 h-6 rounded-full object-cover" />
                                  </button>
                                  <button className="truncate hover:text-blue-400" onClick={()=>{window.location.href=`/main#diary-user?id=${u.user_id}`;}}>{u.nickname}</button>
                                  <span className="text-yellow-400 font-stat">Lv.{u.level}</span>
                                  <div className="flex items-center space-x-1">
                                    {getRankIcon(u.rank)}
                                    <span className="text-xs text-green-400">
                                      {getMembershipLabel(u.rank, audienceLocale)}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Comments accordion */}
                          <button
                            className="text-xs text-gray-400 hover:text-gray-300 mt-3 flex items-center"
                            onClick={async ()=>{
                              if(!comments[diary.id]) await fetchComments(diary.id);
                              setOpenSection(s=>({ ...s, [diary.id]: {comments:!s[diary.id]?.comments, likes:s[diary.id]?.likes||false} }));
                            }}
                          >
                            {t('diary.replies')} {comments[diary.id]?.length ?? diary.comment_count} <FaChevronDown className="ml-1" />
                          </button>
                          {openSection[diary.id]?.comments && comments[diary.id] && (
                            <div className="mt-2 space-y-2">
                              {comments[diary.id].map(c=>(
                                <div key={c.id} className="text-xs text-gray-300 flex items-center space-x-2">
                                  <button onClick={()=>{window.location.href=`/main#diary-user?id=${c.user_id}`;}}>
                                    <img src={c.avatar_url||DEFAULT_AVATAR_URL} className="w-6 h-6 rounded-full object-cover" />
                                  </button>
                                  <button className="font-semibold hover:text-blue-400" onClick={()=>{window.location.href=`/main#diary-user?id=${c.user_id}`;}}>{c.nickname}</button>
                                  <p className="flex-1 break-words">{c.content}</p>
                                  <span className="text-[10px] text-gray-500 whitespace-nowrap">{new Date(c.created_at).toLocaleString('ja-JP', { year:'2-digit', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', timeZone:'Asia/Tokyo' })}</span>
                                  <button
                                    className="text-pink-400 hover:text-pink-300 disabled:opacity-50"
                                    onClick={async ()=>{ try{ await likeComment(c.id, diary.id); }catch(e:any){ toast.error(e.message||t('diary.likeFailed')); } }}
                                    title={c.user_id===user?.id ? t('diary.cannotLikeOwnComment') : t('diary.like')}
                                    disabled={c.user_id===user?.id}
                                  >
                                    <FaHeart className="inline mr-1" /> {c.likes ?? 0}
                                  </button>
                                </div>
                              ))}
                              <div className="flex space-x-2 mt-2">
                                <input
                                  className="flex-1 p-1 bg-slate-700 rounded"
                                  value={commentText[diary.id] || ''}
                                  onChange={e => setCommentText(prev => ({ ...prev, [diary.id]: e.target.value }))}
                                  placeholder={t('diary.addCommentPlaceholder')}
                                  disabled={!user}
                                />
                                <button
                                  className="btn btn-xs btn-primary"
                                  onClick={async ()=>{
                                    const text = (commentText[diary.id]||'').trim();
                                    if(!text) return;
                                    try {
                                      await addComment(diary.id, text);
                                      setCommentText(prev=>({ ...prev, [diary.id]: '' }));
                                      await fetchComments(diary.id);
                                    } catch(e:any){ toast.error(e.message||t('diary.commentAddFailed')); }
                                  }}
                                  disabled={!commentText[diary.id]?.trim()}
                                >{t('diary.send')}</button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DiaryPage;