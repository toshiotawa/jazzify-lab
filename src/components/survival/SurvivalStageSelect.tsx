/**
 * サバイバルモード ステージ選択画面
 * 11キャラクター × 5難易度 = 55ステージ
 * 難易度別グループでキャラクターカードを表示
 */

import React, { useState, useEffect, useCallback } from 'react';
import { cn } from '@/utils/cn';
import { SurvivalDifficulty, DifficultyConfig, SurvivalCharacter } from './SurvivalTypes';
import { useAuthStore } from '@/stores/authStore';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { useGeoStore } from '@/stores/geoStore';
import {
  DEFAULT_SURVIVAL_RANDOM_BGM_URL,
  fetchSurvivalDifficultySettings,
  fetchSurvivalBgmSettings,
  fetchUserSurvivalHighScores,
  fetchSurvivalCharacters,
  resolveSurvivalBgmUrl,
  SurvivalHighScore,
  SurvivalCharacterRow,
  toSurvivalBgmSettingsMap,
} from '@/platform/supabaseSurvival';
import { FaSkull, FaStar, FaFire, FaBolt } from 'react-icons/fa';
import { FantasySoundManager } from '@/utils/FantasySoundManager';

// 全17ルート（#♭含む）
const R17 = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'];
const allRoots = (suffix: string) => R17.map(r => suffix === '_note' ? `${r}_note` : `${r}${suffix}`);

// デフォルト難易度設定（DB取得前のフォールバック）
const DEFAULT_DIFFICULTY_CONFIGS: DifficultyConfig[] = [
  {
    difficulty: 'veryeasy',
    displayName: 'Very Easy',
    description: '入門向け。単音ノーツ（#♭含む全17音）。WAVE1~5ノルマ1体。経験値0.5倍。',
    descriptionEn: 'Beginner. All single notes incl. sharps/flats. WAVE 1-5: 1 kill quota. EXP x0.5.',
    allowedChords: allRoots('_note'),
    enemySpawnRate: 3,
    enemySpawnCount: 2,
    enemyStatMultiplier: 0.5,
    expMultiplier: 0.5,
    itemDropRate: 0.20,
    bgmUrl: DEFAULT_SURVIVAL_RANDOM_BGM_URL,
  },
  {
    difficulty: 'easy',
    displayName: 'Easy',
    description: '初心者向け。メジャー・マイナートライアド全ルート。WAVE1~5ノルマ1体。経験値1.0倍。',
    descriptionEn: 'Novice. Major/minor triads, all roots. WAVE 1-5: 1 kill quota. EXP x1.0.',
    allowedChords: [...allRoots(''), ...allRoots('m')],
    enemySpawnRate: 3,
    enemySpawnCount: 2,
    enemyStatMultiplier: 0.5,
    expMultiplier: 1.0,
    itemDropRate: 0.15,
    bgmUrl: DEFAULT_SURVIVAL_RANDOM_BGM_URL,
  },
  {
    difficulty: 'normal',
    displayName: 'Normal',
    description: '中級者向け。4和音全ルート（M7, m7, 7, m7b5, mM7, dim7, aug7, 6, m6）。WAVE1~5ノルマ1体。経験値1.5倍。',
    descriptionEn: 'Intermediate. All 4-note chords, all roots. WAVE 1-5: 1 kill quota. EXP x1.5.',
    allowedChords: [
      ...allRoots('M7'), ...allRoots('m7'), ...allRoots('7'),
      ...allRoots('m7b5'), ...allRoots('mM7'), ...allRoots('dim7'),
      ...allRoots('aug7'), ...allRoots('6'), ...allRoots('m6'),
    ],
    enemySpawnRate: 3,
    enemySpawnCount: 2,
    enemyStatMultiplier: 0.5,
    expMultiplier: 1.5,
    itemDropRate: 0.12,
    bgmUrl: DEFAULT_SURVIVAL_RANDOM_BGM_URL,
  },
  {
    difficulty: 'hard',
    displayName: 'Hard',
    description: '上級者向け。ジャズボイシング全ルート。WAVE1~5ノルマ1体。経験値2.0倍。',
    descriptionEn: 'Advanced. Jazz voicings, all roots. WAVE 1-5: 1 kill quota. EXP x2.0.',
    allowedChords: [
      ...allRoots('M7(9)'), ...allRoots('m7(9)'),
      ...allRoots('7(9.6th)'), ...allRoots('7(b9.b6th)'),
      ...allRoots('6(9)'), ...allRoots('m6(9)'),
    ],
    enemySpawnRate: 3,
    enemySpawnCount: 2,
    enemyStatMultiplier: 0.5,
    expMultiplier: 2.0,
    itemDropRate: 0.10,
    bgmUrl: DEFAULT_SURVIVAL_RANDOM_BGM_URL,
  },
  {
    difficulty: 'extreme',
    displayName: 'Extreme',
    description: 'エキスパート向け。全ジャズボイシング。WAVE1~5ノルマ1体。経験値3.0倍。',
    descriptionEn: 'Expert. All jazz voicings. WAVE 1-5: 1 kill quota. EXP x3.0.',
    allowedChords: [
      ...allRoots('M7(9)'), ...allRoots('m7(9)'),
      ...allRoots('7(9.6th)'), ...allRoots('7(b9.b6th)'),
      ...allRoots('6(9)'), ...allRoots('m6(9)'),
      ...allRoots('7(b9.6th)'), ...allRoots('7(#9.b6th)'),
      ...allRoots('m7(b5)(11)'), ...allRoots('dim(M7)'),
    ],
    enemySpawnRate: 3,
    enemySpawnCount: 2,
    enemyStatMultiplier: 0.5,
    expMultiplier: 3.0,
    itemDropRate: 0.08,
    bgmUrl: DEFAULT_SURVIVAL_RANDOM_BGM_URL,
  },
];

// 難易度別アイコン
const DIFFICULTY_ICONS: Record<SurvivalDifficulty, React.ReactNode> = {
  veryeasy: <FaStar className="text-emerald-300" />,
  easy: <FaStar className="text-green-400" />,
  normal: <FaStar className="text-blue-400" />,
  hard: <FaFire className="text-orange-400" />,
  extreme: <FaSkull className="text-red-400" />,
};

// 難易度別色設定
const DIFFICULTY_COLORS: Record<SurvivalDifficulty, { bg: string; border: string; badge: string; text: string }> = {
  veryeasy: {
    bg: 'bg-emerald-900/20',
    border: 'border-emerald-500/40',
    badge: 'bg-emerald-600',
    text: 'text-emerald-300',
  },
  easy: {
    bg: 'bg-green-900/20',
    border: 'border-green-500/40',
    badge: 'bg-green-600',
    text: 'text-green-300',
  },
  normal: {
    bg: 'bg-blue-900/20',
    border: 'border-blue-500/40',
    badge: 'bg-blue-600',
    text: 'text-blue-300',
  },
  hard: {
    bg: 'bg-orange-900/20',
    border: 'border-orange-500/40',
    badge: 'bg-orange-600',
    text: 'text-orange-300',
  },
  extreme: {
    bg: 'bg-red-900/20',
    border: 'border-red-500/40',
    badge: 'bg-red-600',
    text: 'text-red-300',
  },
};

// 難易度表示名
const DIFFICULTY_DISPLAY: Record<SurvivalDifficulty, string> = {
  veryeasy: 'Very Easy',
  easy: 'Easy',
  normal: 'Normal',
  hard: 'Hard',
  extreme: 'Extreme',
};

// 英語版難易度説明
const DIFFICULTY_DESCRIPTIONS_EN: Record<SurvivalDifficulty, string> = {
  veryeasy: 'Introduction. Single notes only.',
  easy: 'Beginner friendly. Basic major/minor chords only.',
  normal: 'Standard difficulty. Seventh chords added.',
  hard: 'Advanced. Complex chords and fast enemies.',
  extreme: 'Expert level. All chord types, ultra fast.',
};

// DBから取得したキャラクターをアプリ内型に変換
const convertToSurvivalCharacter = (row: SurvivalCharacterRow): SurvivalCharacter => ({
  id: row.id,
  name: row.name,
  nameEn: row.nameEn,
  avatarUrl: row.avatarUrl,
  sortOrder: row.sortOrder,
  initialStats: row.initialStats as SurvivalCharacter['initialStats'],
  initialSkills: row.initialSkills as SurvivalCharacter['initialSkills'],
  initialMagics: row.initialMagics as SurvivalCharacter['initialMagics'],
  level10Bonuses: row.level10Bonuses,
  excludedBonuses: row.excludedBonuses,
  permanentEffects: row.permanentEffects,
  noMagic: row.noMagic,
  abColumnMagic: row.abColumnMagic,
  bonusChoiceCount: row.bonusChoiceCount,
  hpRegenPerSecond: row.hpRegenPerSecond,
  autoCollectExp: row.autoCollectExp,
  description: row.description,
  descriptionEn: row.descriptionEn,
});

export interface DebugSkillSettings {
  aPenetration?: boolean;
  aBulletCount?: number;
  aBackBullet?: number;
  aRightBullet?: number;
  aLeftBullet?: number;
  bKnockbackBonus?: number;
  bRangeBonus?: number;
  multiHitLevel?: number;
  expBonusLevel?: number;
}

export interface DebugSettings {
  aAtk?: number;
  bAtk?: number;
  cAtk?: number;
  time?: number;
  luck?: number;
  skills?: DebugSkillSettings;
  tapSkillActivation?: boolean;
  initialLevel?: number;
  magics?: {
    thunder?: number;
    ice?: number;
    fire?: number;
    heal?: number;
    buffer?: number;
    hint?: number;
  };
}

interface SurvivalStageSelectProps {
  onStageSelect: (
    difficulty: SurvivalDifficulty,
    config: DifficultyConfig,
    debugSettings?: DebugSettings,
    character?: SurvivalCharacter,
  ) => void;
  onBackToMenu: () => void;
  embedded?: boolean;
}

const DIFFICULTIES: SurvivalDifficulty[] = ['veryeasy', 'easy', 'normal', 'hard', 'extreme'];
const DEFAULT_CHARACTER_SCORE_KEY = 'default';
const TWENTY_MINUTES_SECONDS = 20 * 60;
type CharacterScopedHighScores = Record<string, SurvivalHighScore>;

const isSurvivalDifficulty = (value: string): value is SurvivalDifficulty =>
  DIFFICULTIES.includes(value as SurvivalDifficulty);

const toCharacterScoreKey = (characterId: string | null | undefined): string =>
  characterId && characterId.length > 0 ? characterId : DEFAULT_CHARACTER_SCORE_KEY;

const buildCharacterHighScoreKey = (difficulty: SurvivalDifficulty, characterKey: string): string =>
  `${difficulty}:${characterKey}`;

const isFaiCharacter = (character: SurvivalCharacter): boolean => {
  const normalizedName = character.name.trim();
  const normalizedNameEn = (character.nameEn ?? '').trim().toLowerCase();
  const normalizedId = character.id.trim().toLowerCase();
  return normalizedName === 'ファイ' || normalizedNameEn === 'fai' || normalizedId === 'fai';
};

const SurvivalStageSelect: React.FC<SurvivalStageSelectProps> = ({
  onStageSelect,
  onBackToMenu,
  embedded,
}) => {
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore(state => state.country);
  const isEnglishCopy = shouldUseEnglishCopy({ rank: profile?.rank, country: profile?.country ?? geoCountry, preferredLocale: profile?.preferred_locale });
  const audienceLocale = resolveAudienceLocale({ rank: profile?.rank, country: profile?.country ?? geoCountry, preferredLocale: profile?.preferred_locale });
  const { t } = useTranslation(audienceLocale, 'game');
  const isDomesticStandard = profile?.rank === 'standard';

  // 状態管理
  const [difficultyConfigs, setDifficultyConfigs] = useState<DifficultyConfig[]>(DEFAULT_DIFFICULTY_CONFIGS);
  const [characters, setCharacters] = useState<SurvivalCharacter[]>([]);
  const [highScores, setHighScores] = useState<CharacterScopedHighScores>({});
  const [loading, setLoading] = useState(true);
  const [expandedDifficulty, setExpandedDifficulty] = useState<SurvivalDifficulty | null>('veryeasy');
  const [isPlanRestrictionModalOpen, setIsPlanRestrictionModalOpen] = useState(false);
  const isCharacterSelectable = useCallback((character: SurvivalCharacter): boolean => {
    if (!isDomesticStandard) {
      return true;
    }
    return isFaiCharacter(character);
  }, [isDomesticStandard]);

  // データ読み込み
  const loadData = useCallback(async () => {
    try {
      setLoading(true);

      // 難易度設定を取得
      try {
        const [settingsData, bgmRows] = await Promise.all([
          fetchSurvivalDifficultySettings(),
          fetchSurvivalBgmSettings().catch(() => []),
        ]);
        const bgmSettings = toSurvivalBgmSettingsMap(bgmRows);
        if (settingsData.length > 0) {
          const configs = settingsData.map((s): DifficultyConfig => ({
            difficulty: s.difficulty,
            displayName: s.displayName,
            description: s.description || '',
            descriptionEn: s.descriptionEn || '',
            allowedChords: s.allowedChords,
            enemySpawnRate: s.enemySpawnRate,
            enemySpawnCount: s.enemySpawnCount,
            enemyStatMultiplier: s.enemyStatMultiplier,
            expMultiplier: s.expMultiplier,
            itemDropRate: s.itemDropRate,
            bgmUrl: resolveSurvivalBgmUrl('random', bgmSettings),
          }));
          setDifficultyConfigs(configs);
        }
      } catch {
        // DB取得失敗時はデフォルト設定を使用
      }

      // キャラクターを取得
      try {
        const charRows = await fetchSurvivalCharacters();
        setCharacters(charRows.map(convertToSurvivalCharacter));
      } catch {
        // キャラクター取得失敗
      }

      // ハイスコアを取得（Supabaseのみ）
      if (profile) {
        try {
          const scores = await fetchUserSurvivalHighScores(profile.id);
          const scoreMap: CharacterScopedHighScores = {};
          scores.forEach((score) => {
            const characterKey = toCharacterScoreKey(score.characterId);
            const key = buildCharacterHighScoreKey(score.difficulty, characterKey);
            const existing = scoreMap[key];
            if (!existing || score.survivalTimeSeconds > existing.survivalTimeSeconds) {
              scoreMap[key] = score;
            }
          });
          setHighScores(scoreMap);
        } catch {
          setHighScores({});
        }
      } else {
        setHighScores({});
      }
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => { loadData(); }, [loadData]);

  // 難易度設定取得
  const getConfig = (difficulty: SurvivalDifficulty): DifficultyConfig => {
    return difficultyConfigs.find(c => c.difficulty === difficulty)
      || DEFAULT_DIFFICULTY_CONFIGS.find(c => c.difficulty === difficulty)!;
  };

  // 時間フォーマット
  const formatTime = (seconds: number): string => {
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    if (hours > 0) {
      return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // キャラクター選択時の処理
  const handleCharacterSelect = async (difficulty: SurvivalDifficulty, character: SurvivalCharacter) => {
    if (!isCharacterSelectable(character)) {
      setIsPlanRestrictionModalOpen(true);
      return;
    }

    try {
      await FantasySoundManager.unlock();
    } catch {
      // ignore
    }
    const config = getConfig(difficulty);
    onStageSelect(difficulty, config, undefined, character);
  };

  // 難易度セクション開閉
  const toggleDifficulty = (difficulty: SurvivalDifficulty) => {
    setExpandedDifficulty(prev => prev === difficulty ? null : difficulty);
  };

  if (loading) {
    return (
      <div className={cn(
        'flex items-center justify-center',
        embedded ? 'py-16' : 'min-h-screen bg-gradient-to-b from-gray-900 via-purple-900 to-black fantasy-game-screen'
      )}>
        <div className="text-white text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-white mx-auto mb-4" />
          <p className="text-lg">{t('survival.loading')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={cn(embedded ? '' : 'min-h-screen bg-gradient-to-b from-gray-900 via-purple-900 to-black overflow-y-auto fantasy-game-screen')}>
      {!embedded && (
        <div className="relative z-10 p-4 sm:p-6 text-white">
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-3xl sm:text-4xl font-bold mb-2 font-sans tracking-wider flex items-center gap-3">
                <FaBolt className="text-yellow-400" />
                <span>{t('survival.freePlayHeading')}</span>
              </h1>
              <p className="text-gray-400 text-sm sm:text-base font-sans">
                {t('survival.selectHeroTitle')}
              </p>
            </div>
            <button
              onClick={onBackToMenu}
              className="px-4 sm:px-6 py-2 sm:py-3 bg-gray-700 hover:bg-gray-600 rounded-lg font-medium transition-colors text-sm sm:text-base font-sans"
            >
              {t('controls.back')}
            </button>
          </div>
        </div>
      )}

      {/* 説明セクション */}
      <div className="px-4 sm:px-6">
        <div className="max-w-4xl mx-auto mb-4">
          <div className="bg-black/40 rounded-xl p-4 border border-yellow-500/30">
            <div className="flex items-center space-x-2 mb-1">
              <FaBolt className="text-yellow-400 text-sm" />
              <h3 className="text-sm font-semibold font-sans">
                {t('survival.selectHeroHeading')}
              </h3>
            </div>
            <p className="text-gray-400 text-xs sm:text-sm font-sans">
              {t('survival.selectHeroDesc')}
            </p>
          </div>
        </div>
      </div>

      {/* 難易度別セクション */}
      <div className="px-4 sm:px-6 pb-6">
        <div className="max-w-4xl mx-auto space-y-3">
          {DIFFICULTIES.map((difficulty) => {
            const config = getConfig(difficulty);
            const colors = DIFFICULTY_COLORS[difficulty];
            const icon = DIFFICULTY_ICONS[difficulty];
            const isExpanded = expandedDifficulty === difficulty;

            return (
              <div key={difficulty}>
                {/* 難易度ヘッダー */}
                <button
                  onClick={() => toggleDifficulty(difficulty)}
                  className={cn(
                    'w-full rounded-xl border-2 p-4 flex items-center gap-4 transition-all duration-200',
                    isExpanded ? 'rounded-b-none' : '',
                    colors.border,
                    colors.bg,
                    'hover:brightness-110'
                  )}
                >
                  <div className="flex-shrink-0 text-2xl">{icon}</div>
                  <div className="flex-1 text-left">
                    <div className="flex items-center gap-3">
                      <h2 className="text-xl sm:text-2xl font-bold font-sans text-white">
                        {DIFFICULTY_DISPLAY[difficulty]}
                      </h2>
                      <span className={cn('text-xs px-2 py-0.5 rounded-full font-sans', colors.badge, 'text-white')}>
                        {t('survival.charactersCount', { count: characters.length })}
                      </span>
                    </div>
                    <p className="text-gray-400 text-sm font-sans mt-1">
                      {difficulty === 'veryeasy'
                        ? t('survival.diffDescVeryEasy')
                        : difficulty === 'easy'
                          ? t('survival.diffDescEasy')
                          : difficulty === 'normal'
                            ? t('survival.diffDescNormal')
                            : difficulty === 'hard'
                              ? t('survival.diffDescHard')
                              : t('survival.diffDescExtreme')}
                    </p>
                  </div>
                  <div className={cn(
                    'flex-shrink-0 text-xl text-gray-400 transition-transform duration-200',
                    isExpanded ? 'rotate-90' : ''
                  )}>
                    ▶
                  </div>
                </button>

                {/* キャラクターカード一覧 */}
                {isExpanded && (
                  <div className={cn(
                    'border-2 border-t-0 rounded-b-xl p-4',
                    colors.border,
                    'bg-black/30'
                  )}>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {characters.map((character) => {
                        const score = highScores[buildCharacterHighScoreKey(difficulty, character.id)];
                        const hasTwentyMinuteClear = (score?.survivalTimeSeconds ?? 0) >= TWENTY_MINUTES_SECONDS;
                        return (
                          <button
                            key={`${difficulty}-${character.id}`}
                            onClick={() => handleCharacterSelect(difficulty, character)}
                            className={cn(
                              'relative rounded-xl overflow-hidden transition-all duration-200',
                              'hover:scale-105 hover:shadow-lg',
                              hasTwentyMinuteClear
                                ? 'border-2 border-yellow-400 shadow-[0_0_12px_2px_rgba(250,204,21,0.4)] hover:shadow-[0_0_18px_4px_rgba(250,204,21,0.5)] bg-gradient-to-b from-yellow-900/30 via-gray-800/80 to-gray-900/80 hover:border-yellow-300'
                                : 'border border-gray-600/50 hover:border-purple-400/60 hover:shadow-purple-500/20 bg-gradient-to-b from-gray-800/80 to-gray-900/80',
                              'p-3 flex flex-col items-center gap-2 text-center'
                            )}
                          >
                            {/* 20分クリアバッジ */}
                            {hasTwentyMinuteClear && (
                              <div className="absolute top-1 right-1 text-base leading-none" title={t('survival.twentyMinBadgeTitle')}>👑</div>
                            )}

                            {/* アバター画像 */}
                            <div className={cn(
                              'w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden flex-shrink-0 border-2',
                              hasTwentyMinuteClear
                                ? 'border-yellow-400/80 ring-2 ring-yellow-400/30'
                                : 'border-gray-600/50 bg-gray-700/50'
                            )}>
                              <img
                                src={character.avatarUrl}
                                alt={character.name}
                                className="w-full h-full object-cover"
                                loading="lazy"
                              />
                            </div>

                            {/* キャラ名 */}
                            <h3 className="text-sm sm:text-base font-bold text-white font-sans leading-tight">
                              {isEnglishCopy ? (character.nameEn || character.name) : character.name}
                            </h3>

                            {/* 能力説明 */}
                            <p className="text-[10px] sm:text-xs text-gray-400 font-sans leading-tight whitespace-pre-wrap break-words">
                              {isEnglishCopy ? (character.descriptionEn || character.description) : character.description}
                            </p>

                            {/* キャラ別ハイスコア */}
                            {score && score.survivalTimeSeconds > 0 && (
                              <div className="w-full rounded-md border border-yellow-400/20 bg-black/30 px-2 py-1 text-[10px] sm:text-xs">
                                <div className="font-semibold text-yellow-400">
                                  {t('survival.best')}: {formatTime(score.survivalTimeSeconds)}
                                </div>
                                <div className="text-gray-400 font-stat">
                                  Lv.{score.finalLevel} / {score.enemiesDefeated} {t('survival.killsUnit')}
                                </div>
                              </div>
                            )}

                            {/* 特殊タグ */}
                            <div className="flex flex-wrap gap-1 justify-center">
                              {character.noMagic && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-red-900/60 text-red-300 font-sans">
                                  {t('survival.noMagic')}
                                </span>
                              )}
                              {character.permanentEffects.length > 0 && character.permanentEffects.map((eff, i) => (
                                <span key={i} className="text-[9px] px-1.5 py-0.5 rounded-full bg-purple-900/60 text-purple-300 font-sans">
                                  {eff.type === 'hint' ? 'HINT' : eff.type === 'buffer' ? `Buffer Lv${eff.level}` : eff.type}
                                </span>
                              ))}
                              {character.abColumnMagic && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-indigo-900/60 text-indigo-300 font-sans">
                                  {t('survival.abMagic')}
                                </span>
                              )}
                              {character.bonusChoiceCount > 3 && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-yellow-900/60 text-yellow-300 font-sans">
                                  {t('survival.choicesCount', { count: character.bonusChoiceCount })}
                                </span>
                              )}
                              {character.initialSkills.autoSelect && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-cyan-900/60 text-cyan-300 font-sans">
                                  {t('survival.auto')}
                                </span>
                              )}
                              {character.hpRegenPerSecond > 0 && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-green-900/60 text-green-300 font-sans">
                                  {t('survival.hpRegenBadge')}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ゲーム攻略ガイド */}
      <div className="px-4 sm:px-6 pb-6">
        <div className="max-w-4xl mx-auto space-y-4">

          {/* セクションタイトル */}
          <h2 className="text-xl sm:text-2xl font-bold text-white font-sans text-center flex items-center justify-center gap-2">
            <span className="text-yellow-400">📖</span>
            {t('survival.guideTitle')}
          </h2>

          {/* 基本操作 */}
          <div className="bg-gradient-to-br from-gray-800/60 to-gray-900/60 rounded-xl p-4 border border-blue-500/30">
            <h3 className="text-base font-bold text-blue-400 mb-3 font-sans flex items-center gap-2">
              🎮 {t('survival.guideControls')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-gray-300 font-sans">
              <div className="flex items-center gap-2 bg-black/30 rounded-lg p-2">
                <span className="bg-gray-700 px-2 py-1 rounded font-mono text-xs">W A S D</span>
                <span>{t('survival.guideMove')}</span>
              </div>
              <div className="flex items-center gap-2 bg-black/30 rounded-lg p-2">
                <span className="text-xl">🎹</span>
                <span>{t('survival.guideAttack')}</span>
              </div>
            </div>
            <p className="mt-2 text-xs text-gray-400 font-sans">
              {t('survival.guideSlotNote')}
            </p>
          </div>

          {/* WAVEシステム */}
          <div className="bg-gradient-to-br from-gray-800/60 to-gray-900/60 rounded-xl p-4 border border-red-500/30">
            <h3 className="text-base font-bold text-red-400 mb-3 font-sans flex items-center gap-2">
              🌊 {t('survival.guideWave')}
            </h3>
            <div className="space-y-2 text-sm text-gray-300 font-sans">
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-black/30 rounded-lg p-2 text-center">
                  <div className="text-lg font-bold text-red-400">1:00</div>
                  <div className="text-xs text-gray-500">{t('survival.guideWaveTime')}</div>
                </div>
                <div className="bg-black/30 rounded-lg p-2 text-center">
                  <div className="text-lg font-bold text-red-400">1~50</div>
                  <div className="text-xs text-gray-500">{t('survival.guideWaveQuota')}</div>
                </div>
              </div>
              <p className="text-xs text-gray-400">
                {t('survival.guideWaveDesc')}
              </p>
            </div>
          </div>

          {/* 4スロットシステム */}
          <div className="bg-gradient-to-br from-gray-800/60 to-gray-900/60 rounded-xl p-4 border border-purple-500/30">
            <h3 className="text-base font-bold text-purple-400 mb-3 font-sans flex items-center gap-2">
              🎵 {t('survival.guideSlots')}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-sans">
              <div className="bg-blue-900/30 rounded-lg p-2 border border-blue-500/20">
                <div className="font-bold text-blue-400 mb-1">🔫 {t('survival.actionShot')}</div>
                <div className="text-gray-300">{t('survival.guideShot')}</div>
                <div className="text-gray-500 mt-1">{t('survival.guideShotSub')}</div>
              </div>
              <div className="bg-orange-900/30 rounded-lg p-2 border border-orange-500/20">
                <div className="font-bold text-orange-400 mb-1">👊 {t('survival.actionPunch')}</div>
                <div className="text-gray-300">{t('survival.guidePunch')}</div>
                <div className="text-gray-500 mt-1">{t('survival.guidePunchSub')}</div>
              </div>
              <div className="bg-purple-900/30 rounded-lg p-2 border border-purple-500/20">
                <div className="font-bold text-purple-400 mb-1">🪄 {t('survival.actionMagic')}</div>
                <div className="text-gray-300">{t('survival.guideMagicSlot')}</div>
                <div className="text-gray-500 mt-1">{t('survival.guideMagicSub')}</div>
              </div>
              <div className="bg-pink-900/30 rounded-lg p-2 border border-pink-500/20">
                <div className="font-bold text-pink-400 mb-1">✨ {t('survival.actionMagic')}</div>
                <div className="text-gray-300">{t('survival.guideMagicSlot')}</div>
                <div className="text-gray-500 mt-1">{t('survival.guideMagicSub')}</div>
              </div>
            </div>
            <p className="mt-2 text-xs text-gray-400 font-sans">
              {t('survival.guideMagicNote')}
            </p>
          </div>

          {/* 能力値の詳細 */}
          <div className="bg-gradient-to-br from-gray-800/60 to-gray-900/60 rounded-xl p-4 border border-green-500/30">
            <h3 className="text-base font-bold text-green-400 mb-3 font-sans flex items-center gap-2">
              📊 {t('survival.guideStats')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-sans">
              <div className="flex items-start gap-2 bg-black/30 rounded-lg p-2">
                <span className="text-blue-400 font-bold min-w-[80px]">{t('survival.statShotAtk')}</span>
                <span className="text-gray-300">{t('survival.guideStatShot')}</span>
              </div>
              <div className="flex items-start gap-2 bg-black/30 rounded-lg p-2">
                <span className="text-orange-400 font-bold min-w-[80px]">{t('survival.statPunchAtk')}</span>
                <span className="text-gray-300">{t('survival.guideStatPunch')}</span>
              </div>
              <div className="flex items-start gap-2 bg-black/30 rounded-lg p-2">
                <span className="text-purple-400 font-bold min-w-[80px]">{t('survival.statMagicAtk')}</span>
                <span className="text-gray-300">{t('survival.guideStatMagic')}</span>
              </div>
              <div className="flex items-start gap-2 bg-black/30 rounded-lg p-2">
                <span className="text-green-400 font-bold min-w-[80px]">{t('survival.statSpeed')}</span>
                <span className="text-gray-300">{t('survival.guideStatSpeed')}</span>
              </div>
              <div className="flex items-start gap-2 bg-black/30 rounded-lg p-2">
                <span className="text-gray-300 font-bold min-w-[80px]">{t('survival.statDef')}</span>
                <span className="text-gray-300">{t('survival.guideStatDef')}</span>
              </div>
              <div className="flex items-start gap-2 bg-black/30 rounded-lg p-2">
                <span className="text-cyan-400 font-bold min-w-[80px]">{t('survival.statTime')}</span>
                <span className="text-gray-300">{t('survival.guideStatTime')}</span>
              </div>
              <div className="flex items-start gap-2 bg-black/30 rounded-lg p-2">
                <span className="text-yellow-400 font-bold min-w-[80px]">{t('survival.statReload')}</span>
                <span className="text-gray-300">{t('survival.guideStatReload')}</span>
              </div>
              <div className="flex items-start gap-2 bg-black/30 rounded-lg p-2">
                <span className="text-emerald-400 font-bold min-w-[80px]">{t('survival.statLuck')}</span>
                <span className="text-gray-300">{t('survival.guideStatLuck')}</span>
              </div>
            </div>
          </div>

          {/* 運（LUCK）の詳細 */}
          <div className="bg-gradient-to-br from-gray-800/60 to-gray-900/60 rounded-xl p-4 border border-emerald-500/30">
            <h3 className="text-base font-bold text-emerald-400 mb-3 font-sans flex items-center gap-2">
              🍀 {t('survival.guideLuck')}
            </h3>
            <p className="text-xs text-gray-400 font-sans mb-2">
              {t('survival.guideLuckDesc')}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-sans">
              <div className="bg-emerald-900/20 rounded-lg p-2 text-center border border-emerald-500/20">
                <div className="text-emerald-400 font-bold">x1.7</div>
                <div className="text-gray-400">{t('survival.guideLuckDmg')}</div>
              </div>
              <div className="bg-emerald-900/20 rounded-lg p-2 text-center border border-emerald-500/20">
                <div className="text-emerald-400 font-bold">0</div>
                <div className="text-gray-400">{t('survival.guideLuckNoDmg')}</div>
              </div>
              <div className="bg-emerald-900/20 rounded-lg p-2 text-center border border-emerald-500/20">
                <div className="text-emerald-400 font-bold">x1/3</div>
                <div className="text-gray-400">{t('survival.guideLuckReload')}</div>
              </div>
              <div className="bg-emerald-900/20 rounded-lg p-2 text-center border border-emerald-500/20">
                <div className="text-emerald-400 font-bold">x2</div>
                <div className="text-gray-400">{t('survival.guideLuckTime')}</div>
              </div>
            </div>
          </div>

          {/* 魔法スキル */}
          <div className="bg-gradient-to-br from-gray-800/60 to-gray-900/60 rounded-xl p-4 border border-indigo-500/30">
            <h3 className="text-base font-bold text-indigo-400 mb-3 font-sans flex items-center gap-2">
              🪄 {t('survival.guideMagicList')}
            </h3>
            <p className="text-xs text-gray-400 font-sans mb-2">
              {t('survival.guideMagicIntro')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-sans">
              <div className="bg-yellow-900/20 rounded-lg p-2 border border-yellow-500/20">
                <div className="flex items-center gap-1 mb-1">
                  <span>⚡</span><span className="font-bold uppercase text-yellow-400">{t('survival.magicThunder')}</span>
                </div>
                <div className="text-gray-300">{t('survival.guideMagicThunder')}</div>
              </div>
              <div className="bg-cyan-900/20 rounded-lg p-2 border border-cyan-500/20">
                <div className="flex items-center gap-1 mb-1">
                  <span>❄️</span><span className="font-bold uppercase text-cyan-400">{t('survival.magicIce')}</span>
                </div>
                <div className="text-gray-300">{t('survival.guideMagicIce')}</div>
              </div>
              <div className="bg-red-900/20 rounded-lg p-2 border border-red-500/20">
                <div className="flex items-center gap-1 mb-1">
                  <span>🔥</span><span className="font-bold uppercase text-red-400">{t('survival.magicFire')}</span>
                </div>
                <div className="text-gray-300">{t('survival.guideMagicFire')}</div>
              </div>
              <div className="bg-green-900/20 rounded-lg p-2 border border-green-500/20">
                <div className="flex items-center gap-1 mb-1">
                  <span>💚</span><span className="font-bold uppercase text-green-400">{t('survival.magicHeal')}</span>
                </div>
                <div className="text-gray-300">{t('survival.guideMagicHeal')}</div>
              </div>
              <div className="bg-blue-900/20 rounded-lg p-2 border border-blue-500/20">
                <div className="flex items-center gap-1 mb-1">
                  <span>⬆️</span><span className="font-bold uppercase text-blue-400">{t('survival.magicBuffer')}</span>
                </div>
                <div className="text-gray-300">{t('survival.guideMagicBuffer')}</div>
              </div>
              <div className="bg-violet-900/20 rounded-lg p-2 border border-violet-500/20">
                <div className="flex items-center gap-1 mb-1">
                  <span>⬇️</span><span className="font-bold uppercase text-violet-400">{t('survival.magicDebuffer')}</span>
                </div>
                <div className="text-gray-300">{t('survival.guideMagicDebuffer')}</div>
              </div>
              <div className="bg-amber-900/20 rounded-lg p-2 border border-amber-500/20 sm:col-span-2">
                <div className="flex items-center gap-1 mb-1">
                  <span>💡</span><span className="font-bold uppercase text-amber-400">{t('survival.magicHint')}</span>
                </div>
                <div className="text-gray-300">{t('survival.guideMagicHint')}</div>
              </div>
            </div>
          </div>

          {/* 条件付きスキル */}
          <div className="bg-gradient-to-br from-gray-800/60 to-gray-900/60 rounded-xl p-4 border border-amber-500/30">
            <h3 className="text-base font-bold text-amber-400 mb-3 font-sans flex items-center gap-2">
              ⚔️ {t('survival.guideCondSkills')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-sans">
              <div className="bg-red-900/20 rounded-lg p-3 border border-red-500/20">
                <div className="flex items-center gap-1 mb-2">
                  <span>🩸</span><span className="font-bold text-red-400">{t('survival.skillLastStand')}</span>
                </div>
                <div className="text-gray-400 mb-1">{t('survival.condLastStandTrigger')}</div>
                <ul className="text-gray-300 space-y-0.5 list-disc list-inside">
                  <li>{t('survival.condLastStandAtk')}</li>
                  <li>{isEnglishCopy ? 'SPEED +6' : 'SPEED +6'}</li>
                  <li>{t('survival.condLastStandReload')}</li>
                  <li>{t('survival.condLastStandTime')}</li>
                  <li className="text-red-400">{t('survival.condLastStandDef')}</li>
                </ul>
              </div>
              <div className="bg-yellow-900/20 rounded-lg p-3 border border-yellow-500/20">
                <div className="flex items-center gap-1 mb-2">
                  <span>😊</span><span className="font-bold text-yellow-400">{t('survival.skillPeak')}</span>
                </div>
                <div className="text-gray-400 mb-1">{t('survival.condPeakTrigger')}</div>
                <ul className="text-gray-300 space-y-0.5 list-disc list-inside">
                  <li>{t('survival.condPeakAtk')}</li>
                  <li>{t('survival.condPeakTime')}</li>
                  <li>{t('survival.condPeakReload')}</li>
                </ul>
              </div>
            </div>
          </div>

          {/* レベルアップ */}
          <div className="bg-gradient-to-br from-gray-800/60 to-gray-900/60 rounded-xl p-4 border border-yellow-500/30">
            <h3 className="text-base font-bold text-yellow-400 mb-3 font-sans flex items-center gap-2">
              ⭐ {t('survival.guideLevelUp')}
            </h3>
            <div className="space-y-2 text-xs text-gray-300 font-sans">
              <p>
                {t('survival.guideLevelUpDesc1')}
              </p>
              <p>
                {t('survival.guideLevelUpDesc2')}
              </p>
            </div>
          </div>

        </div>
      </div>

      {/* プラン制限モーダル（国内スタンダードのみ） */}
      {isPlanRestrictionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
          <button
            type="button"
            aria-label={t('survival.closeModalAria')}
            className="absolute inset-0 bg-black/70"
            onClick={() => setIsPlanRestrictionModalOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="survival-plan-restriction-title"
            className="relative w-full max-w-sm rounded-xl border border-yellow-500/40 bg-gray-900 p-5 text-white shadow-xl"
          >
            <h3 id="survival-plan-restriction-title" className="text-lg font-bold text-yellow-300 font-sans">
              {t('survival.charLocked')}
            </h3>
            <p className="mt-3 text-sm text-gray-200 font-sans">
              {t('survival.charLockedDesc')}
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setIsPlanRestrictionModalOpen(false);
                  window.location.hash = '#account?tab=subscription';
                }}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
              >
                {t('survival.upgradePlan')}
              </button>
              <button
                type="button"
                onClick={() => setIsPlanRestrictionModalOpen(false)}
                className="rounded-lg bg-yellow-500 px-4 py-2 text-sm font-semibold text-black transition-colors hover:bg-yellow-400"
              >
                {t('controls.close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* フッター */}
      <div className="text-center text-white text-xs sm:text-sm opacity-50 pb-6 font-sans">
        {t('survival.tagline')}
      </div>
    </div>
  );
};

export default SurvivalStageSelect;
export { DEFAULT_DIFFICULTY_CONFIGS as DIFFICULTY_CONFIGS, DIFFICULTY_COLORS };
