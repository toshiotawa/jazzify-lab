/**
 * サバイバルモード メインコンポーネント
 * モード選択 → フリープレイ or ステージモード → ゲーム画面
 * lessonMode: レッスン課題からの起動（URLパラメータからコード/コンテキスト読み取り）
 */

import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { SurvivalDifficulty, DifficultyConfig, SurvivalCharacter } from './SurvivalTypes';
import { DebugSettings, DIFFICULTY_CONFIGS } from './SurvivalStageSelect';
import SurvivalDescentMap from './descent/SurvivalDescentMap';
import OrientationLandscapePrompt from '@/components/ui/OrientationLandscapePrompt';
import SurvivalGameScreen from './SurvivalGameScreen';
import CodeRunGameScreen from './codeRun/CodeRunGameScreen';
import {
  StageDefinition,
  ALL_STAGES,
  fetchAllStages,
  findStageForLesson,
  getStagesByCategory,
  getTotalStagesByCategory,
  resolveLessonSurvivalMapCategory,
  getSurvivalStageBattleKind,
  isBlockLastStage,
  isCatalogCompositePhraseBossStage,
} from './SurvivalStageDefinitions';
import { fetchLessonSongById } from '@/platform/supabaseLessons';
import {
  buildLessonCompositeStageDefinition,
  buildSurvivalPhrasesFromLessonCompositeConfig,
  lessonSongHasInlineComposite,
  resolveSurvivalLessonRuntime,
  type ResolvedSurvivalLessonRuntime,
} from '@/utils/survivalLessonConfig';
import {
  applyLessonRandomChords,
  parseSurvivalLessonRandomChords,
} from '@/utils/survivalLessonRandomChords';
import type { ChordDefinition } from '@/components/fantasy/FantasyGameEngine';
import type { ProductionHintMode } from '@/types';
import type { SurvivalPhraseDefinition } from '@/utils/survivalPhraseDefinitions';
import { isFirstBlockBossStageDef } from './survivalFirstBlockStage';
import SurvivalRunPrepModal from './SurvivalRunPrepModal';
import { getFreeTierStageNumbers } from './descent/descentBlocks';
import { rebuildDescentBlocks } from './descent/descentBlocks';
import { rebuildDescentLayouts } from './descent/descentLayout';
import { useAuthStore } from '@/stores/authStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { resolveLocalizedRecordField } from '@/i18n/locales';
import { useGeoStore } from '@/stores/geoStore';
import {
  DEFAULT_SURVIVAL_BGM_SETTINGS,
  DEFAULT_SURVIVAL_RANDOM_BGM_URL,
  fetchSurvivalBgmSettings,
  fetchSurvivalCharacters,
  fetchSurvivalDifficultySettings,
  resolveSurvivalBgmUrl,
  resolveStageBgmUrl,
  SurvivalBgmSettingsMap,
  SurvivalCharacterRow,
  toSurvivalBgmSettingsMap,
} from '@/platform/supabaseSurvival';
import { updateLessonRequirementProgress } from '@/platform/supabaseLessonRequirements';
import { markAudioUserInteraction } from '@/utils/MidiController';
import { useSurvivalMidiSession } from '@/hooks/useSurvivalMidiSession';
import { isIOSWebView, getIOSParam, sendGameCallback } from '@/utils/iosbridge';
import { useBillingAwareMembership } from '@/utils/useBillingAwareMembership';
import { getAppRouteSearchParams } from '@/utils/appPaths';
import { buildReturnFromAssignmentHash } from '@/utils/lessonNavigation';
import {
  exitGameplayToCoachingOr,
  isCoachingGameplayContext,
  reportCoachingTaskAttemptIfNeeded,
  reportCoachingTaskClearIfNeeded,
} from '@/utils/coachingTaskClearBridge';
import { recordAssignmentStartFireAndForget } from '@/utils/analytics/assignmentStarts';
import GameHeader from '@/components/ui/GameHeader';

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

type Screen = 'select' | 'game' | 'lessonPrep';

interface SurvivalMainProps {
  lessonMode?: boolean;
  demoMode?: boolean;
}

interface LessonContext {
  lessonId: string;
  lessonSongId: string;
  stageNumber: number;
  clearConditions: Record<string, unknown>;
}

const isFaiCharacter = (character: SurvivalCharacter): boolean => {
  const normalizedName = character.name.trim();
  const normalizedNameEn = (character.nameEn ?? '').trim().toLowerCase();
  const normalizedId = character.id.trim().toLowerCase();
  return normalizedName === 'ファイ' || normalizedNameEn === 'fai' || normalizedId === 'fai';
};

async function fetchDbDifficultyConfigs(): Promise<DifficultyConfig[]> {
  try {
    const settingsData = await fetchSurvivalDifficultySettings();
    if (settingsData.length > 0) {
      return settingsData.map((s): DifficultyConfig => ({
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
        bgmUrl: null,
      }));
    }
  } catch { /* fallback */ }
  return [];
}

async function fetchDbBgmSettings(): Promise<SurvivalBgmSettingsMap> {
  try {
    return toSurvivalBgmSettingsMap(await fetchSurvivalBgmSettings());
  } catch {
    return DEFAULT_SURVIVAL_BGM_SETTINGS;
  }
}

const DEMO_CDE_NOTES = ['C_note', 'D_note', 'E_note'];
const DEMO_BGM_URL = DEFAULT_SURVIVAL_RANDOM_BGM_URL;

const hasIOSParams = (): boolean => {
  if (!isIOSWebView()) return false;
  return !!(getIOSParam('stageNumber') || getIOSParam('difficulty') || getIOSParam('characterId'));
};

const SurvivalMain: React.FC<SurvivalMainProps> = ({ lessonMode, demoMode }) => {
  const { profile, loading: authLoading } = useAuthStore();
  const geoCountry = useGeoStore(state => state.country);
  const audienceLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const isEnglishCopy = audienceLocale !== 'ja';
  const { t } = useTranslation(audienceLocale, 'game');
  const { isPremiumMember } = useBillingAwareMembership(isEnglishCopy ? 'en' : 'ja');

  const [isIOSSurvival] = useState(() => !lessonMode && !demoMode && hasIOSParams());
  const [screen, setScreen] = useState<Screen>(() => {
    if (demoMode || isIOSSurvival) return 'game';
    if (lessonMode) return 'lessonPrep';
    return 'select';
  });
  const [selectedDifficulty, setSelectedDifficulty] = useState<SurvivalDifficulty | null>(null);
  const [selectedConfig, setSelectedConfig] = useState<DifficultyConfig | null>(null);
  const [debugSettings, setDebugSettings] = useState<DebugSettings | undefined>(undefined);
  const [selectedCharacter, setSelectedCharacter] = useState<SurvivalCharacter | undefined>(undefined);
  const [activeStageDefinition, setActiveStageDefinition] = useState<StageDefinition | null>(null);
  const [activeHintMode, setActiveHintMode] = useState(false);
  const [activeAutoRun, setActiveAutoRun] = useState(false);
  const [lessonContext, setLessonContext] = useState<LessonContext | null>(null);
  const [lessonInitialized, setLessonInitialized] = useState(false);
  const [survivalSessionNonce, setSurvivalSessionNonce] = useState(0);
  const lessonClearedThisSessionRef = useRef(false);
  const assignmentStartRecordedForNonceRef = useRef<number | null>(null);
  const [lessonInlineCompositePhrases, setLessonInlineCompositePhrases] = useState<
    readonly SurvivalPhraseDefinition[] | null
  >(null);
  const [lessonRuntime, setLessonRuntime] = useState<ResolvedSurvivalLessonRuntime | null>(null);
  const [lessonRandomChordOverrides, setLessonRandomChordOverrides] = useState<
    ReadonlyMap<string, ChordDefinition> | undefined
  >(undefined);
  const [lessonProductionHintOverrides, setLessonProductionHintOverrides] = useState<{
    staff?: ProductionHintMode | null;
    keyboard?: ProductionHintMode | null;
  } | undefined>(undefined);
  const [survivalBgmSettings, setSurvivalBgmSettings] = useState<SurvivalBgmSettingsMap>(DEFAULT_SURVIVAL_BGM_SETTINGS);

  const [iosInitialized, setIosInitialized] = useState(false);
  const [iosInitError, setIosInitError] = useState(false);
  const [demoInitialized, setDemoInitialized] = useState(false);

  const survivalFreeTierOnly = !isPremiumMember && !lessonMode && !demoMode && !isIOSSurvival;
  const survivalMidi = useSurvivalMidiSession();

  useEffect(() => {
    let cancelled = false;
    const loadBgmSettings = async (): Promise<void> => {
      const bgmSettings = await fetchDbBgmSettings();
      if (!cancelled) {
        setSurvivalBgmSettings(bgmSettings);
      }
    };
    void loadBgmSettings();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!demoMode || demoInitialized) return;
    let cancelled = false;
    const init = async (): Promise<void> => {
      try {
        await fetchAllStages();
        rebuildDescentBlocks();
        rebuildDescentLayouts();
      } catch { /* ignore */ }
      if (cancelled) return;
      const stage1 = ALL_STAGES[0];
      if (!stage1) return;
      const resolvedStage1Name = resolveLocalizedRecordField(
        { name: stage1.name, name_en: stage1.nameEn, i18n: stage1.i18n },
        'name',
        audienceLocale,
      );
      const demoConfig: DifficultyConfig = {
        difficulty: stage1.difficulty,
        displayName: resolvedStage1Name,
        description: stage1.name,
        descriptionEn: audienceLocale === 'ja' ? stage1.nameEn : resolvedStage1Name,
        allowedChords: DEMO_CDE_NOTES,
        enemySpawnRate: 1,
        enemySpawnCount: 1,
        enemyStatMultiplier: 1,
        expMultiplier: 1,
        itemDropRate: 1,
        bgmUrl: DEMO_BGM_URL,
      };
      setSelectedDifficulty(stage1.difficulty);
      setSelectedConfig(demoConfig);
      setActiveStageDefinition(stage1);
      setActiveHintMode(true);
      setScreen('game');
      setDemoInitialized(true);
    };
    void init();
    return () => { cancelled = true; };
  }, [demoMode, demoInitialized, audienceLocale]);

  useEffect(() => {
    if (demoMode || lessonMode || iosInitialized) return;
    if (!isIOSWebView()) return;
    if (authLoading) return;

    const iosCharId = getIOSParam('characterId');
    const iosStageNumber = getIOSParam('stageNumber');
    const iosDifficulty = getIOSParam('difficulty');

    if (!iosStageNumber && !iosDifficulty && !iosCharId) return;

    const initIOS = async () => {
      try {
        try {
          await fetchAllStages();
          rebuildDescentBlocks();
          rebuildDescentLayouts();
        } catch { /* ignore */ }
        if (ALL_STAGES.length === 0) {
          setIosInitError(true);
          return;
        }
        let targetStage: StageDefinition;
        if (iosStageNumber) {
          const stageNum = parseInt(iosStageNumber, 10);
          targetStage = ALL_STAGES.find(s => s.stageNumber === stageNum) ?? ALL_STAGES[0];
        } else {
          targetStage = ALL_STAGES.find(s => s.difficulty === iosDifficulty) ?? ALL_STAGES[0];
        }

        let targetChar: SurvivalCharacter | undefined;
        try {
          const rows = await fetchSurvivalCharacters();
          const chars = rows.map(convertToSurvivalCharacter);
          if (iosCharId) {
            const normalizedCharId = iosCharId.toLowerCase();
            targetChar = chars.find(c => c.id === normalizedCharId || c.id.toLowerCase() === normalizedCharId) ?? chars[0];
          } else {
            targetChar = chars.find(c => c.name === 'ファイ' || c.id.toLowerCase() === 'fai') ?? chars[0];
          }
        } catch { /* ignore */ }

        let dbConfigs: DifficultyConfig[] = [];
        let bgmSettings = DEFAULT_SURVIVAL_BGM_SETTINGS;
        try {
          [dbConfigs, bgmSettings] = await Promise.all([
            fetchDbDifficultyConfigs(),
            fetchDbBgmSettings(),
          ]);
        } catch { /* ignore */ }
        setSurvivalBgmSettings(bgmSettings);

        const baseConfig = dbConfigs.find(c => c.difficulty === targetStage.difficulty)
          ?? DIFFICULTY_CONFIGS.find(c => c.difficulty === targetStage.difficulty)
          ?? DIFFICULTY_CONFIGS.find(c => c.difficulty === 'easy')!;

        const config: DifficultyConfig = {
          ...baseConfig,
          allowedChords: targetStage.allowedChords,
          bgmUrl: resolveStageBgmUrl(targetStage, bgmSettings),
        };

        const iosHintMode = getIOSParam('hintMode') === 'true';

        setSelectedDifficulty(targetStage.difficulty);
        setSelectedConfig(config);
        if (targetChar) setSelectedCharacter(targetChar);
        setActiveStageDefinition(targetStage);
        setActiveHintMode(iosHintMode);
        setIosInitError(false);
        setScreen('game');
        setIosInitialized(true);
      } catch {
        setIosInitError(true);
      }
    };

    initIOS();
  }, [demoMode, lessonMode, iosInitialized, authLoading]);

  const lessonParams = useMemo(() => {
    if (!lessonMode) return null;
    const params = getAppRouteSearchParams(window.location);
    if ([...params.keys()].length === 0) return null;
    return params;
  }, [lessonMode]);


  useEffect(() => {
    if (!lessonMode || !lessonParams || lessonInitialized) return;

    if (!isPremiumMember && !demoMode && !isIOSSurvival) {
      window.location.hash = '#survival';
      return;
    }

    const isCoaching = isCoachingGameplayContext();
    const lessonId = lessonParams.get('lessonId') || (isCoaching ? 'coaching' : '');
    const lessonSongId = lessonParams.get('lessonSongId') || (isCoaching ? 'coaching' : '');
    const stageNumber = parseInt(lessonParams.get('stageNumber') || '0', 10);
    let clearConditions: Record<string, unknown> = {};

    try {
      clearConditions = JSON.parse(lessonParams.get('clearConditions') || '{}') as Record<string, unknown>;
    } catch { /* ignore */ }

    if (!lessonId || !lessonSongId) {
      exitGameplayToCoachingOr(() => {
        window.location.hash = buildReturnFromAssignmentHash({ lessonId: lessonId || null, searchParams: lessonParams });
      });
      return;
    }

    const survivalMapCategory = resolveLessonSurvivalMapCategory(lessonParams.get('mapCategory'));

    setLessonContext({ lessonId, lessonSongId, stageNumber, clearConditions });

    const initLesson = async () => {
      try {
        await fetchAllStages();
        rebuildDescentBlocks();
        rebuildDescentLayouts();
      } catch { /* ignore */ }

      let lessonSong: Awaited<ReturnType<typeof fetchLessonSongById>> | null = null;
      if (!isCoaching || (lessonParams.get('lessonSongId') ?? '').trim().length > 0) {
        try {
          lessonSong = await fetchLessonSongById(lessonSongId);
        } catch {
          if (!isCoaching) {
            window.location.hash = buildReturnFromAssignmentHash({ lessonId: lessonId || null, searchParams: lessonParams });
            return;
          }
        }
      }

      let stageDef: StageDefinition | undefined;
      let inlinePhrases: readonly SurvivalPhraseDefinition[] | null = null;

      if (lessonSong && lessonSongHasInlineComposite(lessonSong.survival_composite_config)) {
        const compositeConfig = lessonSong.survival_composite_config;
        if (!compositeConfig) {
          exitGameplayToCoachingOr(() => {
            window.location.hash = buildReturnFromAssignmentHash({ lessonId: lessonId || null, searchParams: lessonParams });
          });
          return;
        }
        try {
          inlinePhrases = buildSurvivalPhrasesFromLessonCompositeConfig(compositeConfig, lessonSongId);
        } catch {
          exitGameplayToCoachingOr(() => {
            window.location.hash = buildReturnFromAssignmentHash({ lessonId: lessonId || null, searchParams: lessonParams });
          });
          return;
        }
        stageDef = buildLessonCompositeStageDefinition(
          lessonSong.title ?? t('survival.compositeTaskFallback'),
          lessonSong.title_en ?? 'Composite phrase lesson',
          compositeConfig,
        );
      } else {
        if (!stageNumber) {
          exitGameplayToCoachingOr(() => {
            window.location.hash = buildReturnFromAssignmentHash({ lessonId: lessonId || null, searchParams: lessonParams });
          });
          return;
        }
        stageDef = findStageForLesson(stageNumber, survivalMapCategory);
        if (!stageDef) {
          exitGameplayToCoachingOr(() => {
            window.location.hash = buildReturnFromAssignmentHash({ lessonId: lessonId || null, searchParams: lessonParams });
          });
          return;
        }
      }

      markAudioUserInteraction();

      let faiChar: SurvivalCharacter | undefined;
      try {
        const charRows = await fetchSurvivalCharacters();
        const chars = charRows.map(convertToSurvivalCharacter);
        faiChar = chars.find(isFaiCharacter);
      } catch { /* ignore */ }

      const [dbConfigs, bgmSettings] = await Promise.all([
        fetchDbDifficultyConfigs(),
        fetchDbBgmSettings(),
      ]);
      setSurvivalBgmSettings(bgmSettings);
      const baseConfig = dbConfigs.find(c => c.difficulty === stageDef.difficulty)
        ?? DIFFICULTY_CONFIGS.find(c => c.difficulty === stageDef.difficulty)
        ?? DIFFICULTY_CONFIGS.find(c => c.difficulty === 'easy')!;
      const isInlineComposite = inlinePhrases !== null && inlinePhrases.length >= 2;
      const isCatalogComposite = isCatalogCompositePhraseBossStage(stageDef);
      const isBossStage = isInlineComposite
        || isCatalogComposite
        || getSurvivalStageBattleKind(
          stageDef.stageType,
          isBlockLastStage(stageDef.stageNumber, stageDef.mapCategory),
        ) === 'boss';
      const isPhraseMode = stageDef.mapCategory === 'phrases';
      const runtime = resolveSurvivalLessonRuntime(lessonSong?.survival_lesson_overrides ?? null, {
        stageDefinition: stageDef,
        baseConfig,
        isBossStage,
        isPhraseMode,
        isCompositeBoss: isInlineComposite || isCatalogComposite,
        isFirstBlockBoss: isFirstBlockBossStageDef(stageDef),
      });
      const defaultBgm = resolveStageBgmUrl(stageDef, bgmSettings);
      const randomChordEntries = parseSurvivalLessonRandomChords(lessonSong?.survival_random_chords ?? null);
      const appliedRandom = applyLessonRandomChords(
        stageDef.allowedChords,
        randomChordEntries,
        stageDef.stageType,
      );
      const lessonConfig: DifficultyConfig = {
        ...baseConfig,
        difficulty: stageDef.difficulty,
        allowedChords: appliedRandom.allowedChordIds,
        enemyStatMultiplier: runtime.enemyStatMultiplier,
        bgmUrl: runtime.bgmUrl ?? defaultBgm,
      };

      setSelectedDifficulty(stageDef.difficulty);
      setSelectedConfig(lessonConfig);
      setSelectedCharacter(faiChar);
      setActiveStageDefinition(
        appliedRandom.allowedChordIds.length > 0
          ? { ...stageDef, allowedChords: appliedRandom.allowedChordIds }
          : stageDef,
      );
      setLessonInlineCompositePhrases(inlinePhrases);
      setLessonRuntime(runtime);
      setLessonRandomChordOverrides(
        appliedRandom.overrides.size > 0 ? appliedRandom.overrides : undefined,
      );
      setLessonProductionHintOverrides({
        staff: lessonSong?.override_production_staff_hint_mode ?? null,
        keyboard: lessonSong?.override_production_keyboard_hint_mode ?? null,
      });
      setActiveHintMode(false);
      setScreen('lessonPrep');
      setLessonInitialized(true);
    };

    initLesson();
  }, [lessonMode, lessonParams, lessonInitialized, isPremiumMember, demoMode, isIOSSurvival]);

  useEffect(() => {
    if (!lessonMode || !lessonContext || !profile?.id || screen !== 'game' || !lessonInitialized || isCoachingGameplayContext()) {
      return;
    }
    if (!selectedConfig || !activeStageDefinition) {
      return;
    }
    if (assignmentStartRecordedForNonceRef.current === survivalSessionNonce) {
      return;
    }
    assignmentStartRecordedForNonceRef.current = survivalSessionNonce;
    recordAssignmentStartFireAndForget(profile.id, {
      lessonId: lessonContext.lessonId,
      lessonSongId: lessonContext.lessonSongId,
      isPractice: false,
    });
  }, [
    lessonMode,
    lessonContext,
    profile?.id,
    screen,
    lessonInitialized,
    selectedConfig,
    activeStageDefinition,
    survivalSessionNonce,
  ]);

  const handleLessonStageClear = useCallback(async () => {
    if (!profile) return;
    try {
      const coachingCleared = await reportCoachingTaskClearIfNeeded('S');
      if (coachingCleared) {
        lessonClearedThisSessionRef.current = true;
        return;
      }
      if (!lessonContext) return;
      const completed = await updateLessonRequirementProgress(
        lessonContext.lessonId,
        lessonContext.lessonSongId,
        'S',
        lessonContext.clearConditions,
        { sourceType: 'survival', lessonSongId: lessonContext.lessonSongId }
      );
      if (completed) {
        lessonClearedThisSessionRef.current = true;
      }
    } catch { /* ignore */ }
  }, [lessonContext, profile]);

  const handleLessonStageFail = useCallback(
    (detail: {
      readonly elapsedSec: number;
      readonly enemiesDefeated?: number;
      readonly playerHp: number;
      readonly status?: string;
    }) => {
      if (!profile) return;
      void reportCoachingTaskAttemptIfNeeded({
        outcome: 'game_over',
        taskType: 'survival',
        score: detail.enemiesDefeated ?? null,
        metrics: {
          elapsed_sec: detail.elapsedSec,
          enemies_defeated: detail.enemiesDefeated ?? 0,
          player_hp: detail.playerHp,
          play_mode: activeStageDefinition?.playMode ?? 'survival',
          ...(detail.status ? { status: detail.status } : {}),
        },
      });
    },
    [activeStageDefinition?.playMode, profile],
  );

  const navigateBackToLessonDetail = useCallback(() => {
    exitGameplayToCoachingOr(() => {
      if (!lessonContext) return;
      window.location.hash = buildReturnFromAssignmentHash({
        lessonId: lessonContext.lessonId,
        justClearedLessonSongId: lessonClearedThisSessionRef.current
          ? lessonContext.lessonSongId
          : undefined,
        searchParams: lessonParams ?? undefined,
      });
    });
  }, [lessonContext, lessonParams]);

  const handleSurvivalRunModeRestart = useCallback((nextHintMode: boolean) => {
    setActiveHintMode(nextHintMode);
    setSurvivalSessionNonce(n => n + 1);
  }, []);

  const handleStageSelect = useCallback((
    difficulty: SurvivalDifficulty,
    config: DifficultyConfig,
    stageDefinition: StageDefinition,
    character?: SurvivalCharacter,
    hintMode?: boolean,
    autoRun?: boolean,
  ) => {
    markAudioUserInteraction();
    setSelectedDifficulty(difficulty);
    setSelectedConfig(config);
    if (config.bgmUrl) {
      setSurvivalBgmSettings(prev => ({
        ...prev,
        [stageDefinition.stageType]: config.bgmUrl,
      }));
    }
    setDebugSettings(undefined);
    setSelectedCharacter(character);
    setActiveStageDefinition(stageDefinition);
    setActiveHintMode(hintMode ?? false);
    setActiveAutoRun(autoRun ?? false);
    setScreen('game');
  }, []);

  const handleRetryWithHint = useCallback(() => {
    setActiveHintMode(true);
    setScreen('select');
    setTimeout(() => setScreen('game'), 0);
  }, []);

  const handleRetryWithoutHint = useCallback(() => {
    setActiveHintMode(false);
    setScreen('select');
    setTimeout(() => setScreen('game'), 0);
  }, []);

  const handleNextStage = useCallback(() => {
    if (!activeStageDefinition || !selectedConfig) return;
    const nextStageNumber = activeStageDefinition.stageNumber + 1;
    if (survivalFreeTierOnly) {
      const allowed = getFreeTierStageNumbers(activeStageDefinition.mapCategory);
      if (!allowed.includes(nextStageNumber)) return;
    }
    const stagesInCategory = getStagesByCategory(activeStageDefinition.mapCategory);
    const nextStage = stagesInCategory.find((s: StageDefinition) => s.stageNumber === nextStageNumber);
    if (!nextStage) return;

    const resolvedNextName = resolveLocalizedRecordField(
      { name: nextStage.name, name_en: nextStage.nameEn, i18n: nextStage.i18n },
      'name',
      audienceLocale,
    );
    const nextConfig: DifficultyConfig = {
      ...selectedConfig,
      difficulty: nextStage.difficulty,
      displayName: resolvedNextName,
      description: nextStage.name,
      descriptionEn: audienceLocale === 'ja' ? nextStage.nameEn : resolvedNextName,
      allowedChords: nextStage.allowedChords,
      bgmUrl: resolveStageBgmUrl(nextStage, survivalBgmSettings),
    };
    setActiveStageDefinition(nextStage);
    setSelectedConfig(nextConfig);
    setSelectedDifficulty(nextStage.difficulty);
    setActiveHintMode(false);
    setScreen('select');
    setTimeout(() => setScreen('game'), 0);
  }, [activeStageDefinition, selectedConfig, survivalBgmSettings, survivalFreeTierOnly, audienceLocale]);

  const survivalOnNextStage = useMemo((): (() => void) | undefined => {
    if (lessonMode || !activeStageDefinition) return undefined;
    const max = getTotalStagesByCategory(activeStageDefinition.mapCategory);
    if (activeStageDefinition.stageNumber >= max) return undefined;
    const nextNum = activeStageDefinition.stageNumber + 1;
    if (survivalFreeTierOnly) {
      const allowed = getFreeTierStageNumbers(activeStageDefinition.mapCategory);
      if (!allowed.includes(nextNum)) return undefined;
    }
    return handleNextStage;
  }, [lessonMode, activeStageDefinition, survivalFreeTierOnly, handleNextStage]);

  const handleBackToSelect = useCallback(() => {
    // iOS から直接ステージ起動 (レッスン連動 or タブ経由の stageNumber 指定) の場合のみ WebView を閉じる。
    // iOS タブのマップ画面 (#survival) 経由でゲームに入った場合は、WebView を閉じずにマップへ戻す。
    if (isIOSWebView() && isIOSSurvival) {
      sendGameCallback('gameEnd');
      return;
    }
    if (lessonMode && lessonContext) {
      navigateBackToLessonDetail();
      return;
    }
    setScreen('select');
    setSelectedDifficulty(null);
    setSelectedConfig(null);
    setDebugSettings(undefined);
    setSelectedCharacter(undefined);
    setActiveStageDefinition(null);
    setActiveHintMode(false);
    setActiveAutoRun(false);
  }, [isIOSSurvival, lessonMode, lessonContext, navigateBackToLessonDetail]);

  const handleBackToMenu = useCallback(() => {
    if (isIOSWebView()) {
      sendGameCallback('gameEnd');
      return;
    }
    if (lessonMode && lessonContext) {
      navigateBackToLessonDetail();
      return;
    }
    window.location.hash = '#dashboard';
  }, [lessonMode, lessonContext, navigateBackToLessonDetail]);

  if (isIOSSurvival && !iosInitialized) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-gray-900 via-purple-900 to-black flex items-center justify-center fantasy-game-screen">
        <div className="text-white text-center">
          {iosInitError ? (
            <>
              <p className="text-lg mb-4">{t('survival.loadFailed')}</p>
              <button
                onClick={() => { setIosInitError(false); setIosInitialized(false); }}
                className="px-6 py-3 bg-purple-600 hover:bg-purple-500 rounded-lg font-medium transition-colors font-sans"
              >
                {t('survival.retrySimple')}
              </button>
            </>
          ) : (
            <>
              <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-white mx-auto mb-4" />
              <p className="text-lg">{t('survival.loading')}</p>
            </>
          )}
        </div>
      </div>
    );
  }

  if (lessonMode && !lessonInitialized) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-gray-900 via-purple-900 to-black flex items-center justify-center fantasy-game-screen">
        <div className="text-white text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-white mx-auto mb-4" />
          <p className="text-lg">{t('survival.loading')}</p>
        </div>
      </div>
    );
  }

  if (
    lessonMode &&
    lessonInitialized &&
    screen === 'lessonPrep' &&
    lessonContext &&
    activeStageDefinition &&
    selectedDifficulty &&
    selectedConfig
  ) {
    return (
      <>
        <GameHeader />
        <div
          className="relative flex min-h-screen items-center justify-center overflow-hidden fantasy-game-screen"
          style={{
            background:
              'radial-gradient(ellipse at top, #1b1228 0%, #0d0818 45%, #050309 100%)',
          }}
        >
          <SurvivalRunPrepModal
            isOpen
            variant="lesson"
            stage={activeStageDefinition}
            lessonRuntime={lessonRuntime ?? undefined}
            isEnglishCopy={isEnglishCopy}
            initialHintMode={activeHintMode}
            onCancel={() => {
              navigateBackToLessonDetail();
            }}
            onConfirm={(hint, autoRun) => {
              setActiveHintMode(hint);
              setActiveAutoRun(autoRun ?? false);
              setSurvivalSessionNonce(n => n + 1);
              setScreen('game');
            }}
          />
        </div>
        <OrientationLandscapePrompt isEnglishCopy={isEnglishCopy} />
      </>
    );
  }

  if (screen === 'select') {
    return (
      <>
        <GameHeader />
        <div
          className="min-h-screen overflow-y-auto fantasy-game-screen"
          style={{
            background:
              'radial-gradient(ellipse at top, #1b1228 0%, #0d0818 45%, #050309 100%)',
          }}
        >
          <SurvivalDescentMap
            embedded
            freeTierAccessOnly={survivalFreeTierOnly}
            onStageSelect={handleStageSelect}
            onBackToMenu={handleBackToMenu}
          />
        </div>
        <OrientationLandscapePrompt isEnglishCopy={isEnglishCopy} />
      </>
    );
  }

  if (screen === 'game' && selectedDifficulty && selectedConfig) {
    if (activeStageDefinition?.playMode === 'code_run') {
      return (
        <CodeRunGameScreen
          key={`cr-${activeStageDefinition.mapCategory}-${activeStageDefinition.stageNumber}-${activeHintMode}-${activeAutoRun}-${survivalSessionNonce}`}
          difficulty={selectedDifficulty}
          config={selectedConfig}
          onBackToSelect={handleBackToSelect}
          onBackToMenu={handleBackToMenu}
          character={selectedCharacter}
          stageDefinition={activeStageDefinition}
          lessonRuntime={lessonRuntime ?? undefined}
          lessonRandomChordOverrides={lessonRandomChordOverrides}
          lessonProductionHintOverrides={lessonProductionHintOverrides}
          onLessonStageClear={lessonMode ? handleLessonStageClear : undefined}
          onLessonStageFail={lessonMode ? handleLessonStageFail : undefined}
          isLessonMode={!!lessonMode}
          hintMode={activeHintMode}
          autoRun={activeAutoRun}
          onRetryWithHint={handleRetryWithHint}
          onRetryWithoutHint={handleRetryWithoutHint}
          onNextStage={survivalOnNextStage}
          onSurvivalRunModeRestart={handleSurvivalRunModeRestart}
          survivalMidi={survivalMidi}
        />
      );
    }
    return (
      <SurvivalGameScreen
        key={`sv-${activeStageDefinition?.mapCategory ?? 'x'}-${activeStageDefinition?.stageNumber ?? 0}-${activeHintMode}-${survivalSessionNonce}`}
        difficulty={selectedDifficulty}
        config={selectedConfig}
        onBackToSelect={handleBackToSelect}
        onBackToMenu={handleBackToMenu}
        debugSettings={debugSettings}
        character={selectedCharacter}
        stageDefinition={activeStageDefinition ?? undefined}
        lessonInlineCompositePhrases={lessonInlineCompositePhrases ?? undefined}
        lessonRuntime={lessonRuntime ?? undefined}
        lessonRandomChordOverrides={lessonRandomChordOverrides}
        lessonProductionHintOverrides={lessonProductionHintOverrides}
        onLessonStageClear={lessonMode ? handleLessonStageClear : undefined}
        onLessonStageFail={lessonMode ? handleLessonStageFail : undefined}
        isLessonMode={!!lessonMode}
        hintMode={activeHintMode}
        onRetryWithHint={activeStageDefinition ? handleRetryWithHint : undefined}
        onRetryWithoutHint={activeStageDefinition ? handleRetryWithoutHint : undefined}
        onNextStage={survivalOnNextStage}
        onSurvivalRunModeRestart={
          activeStageDefinition ? handleSurvivalRunModeRestart : undefined
        }
        survivalMidi={survivalMidi}
      />
    );
  }

  return (
    <>
      <GameHeader />
      <div
        className="min-h-screen overflow-y-auto fantasy-game-screen"
        style={{
          background:
            'radial-gradient(ellipse at top, #1b1228 0%, #0d0818 45%, #050309 100%)',
        }}
      >
        <SurvivalDescentMap
          embedded
          freeTierAccessOnly={survivalFreeTierOnly}
          onStageSelect={handleStageSelect}
          onBackToMenu={handleBackToMenu}
        />
      </div>
      <OrientationLandscapePrompt isEnglishCopy={isEnglishCopy} />
    </>
  );
};

export default SurvivalMain;
