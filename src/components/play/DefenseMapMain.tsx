import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import GameHeader from '@/components/ui/GameHeader';
import DefenseDescentMap from '@/components/play/defenseDescent/DefenseDescentMap';
import {
  buildPlayDescentLayout,
  extractDescentStageNodes,
} from '@/components/play/defenseDescent/playDescentLayout';
import { DefenseEndlessRanking } from '@/components/defense/DefenseEndlessRanking';
import { DefenseGameScreen } from '@/components/defense/DefenseGameScreen';
import { DefenseNextStageLaunchModal } from '@/components/defense/DefenseNextStageLaunchModal';
import { DefenseNextStepModal } from '@/components/defense/DefenseNextStepModal';
import { DefenseBlockCompleteModal } from '@/components/defense/DefenseBlockCompleteModal';
import { DefenseTutorial } from '@/components/defense/tutorial/DefenseTutorial';
import SoftLandingOfferModal from '@/components/lesson/SoftLandingOfferModal';
import WebPaywallModal from '@/components/ui/WebPaywallModal';
import LoadingScreen from '@/components/ui/LoadingScreen';
import type { PlayMapNode } from '@/platform/supabasePlayMap';
import {
  fetchPlayMapBlocks,
  fetchPlayMapNodeClears,
  fetchPlayMapNodes,
  recordPlayMapNodeClear,
} from '@/platform/supabasePlayMap';
import { fetchDefenseStageDetail } from '@/platform/supabaseDefense';
import type { DefenseDifficulty, DefenseStage } from '@/game/defense/defenseTypes';
import { resolveDefenseCallResponseGuardedDifficulty } from '@/game/defense/defenseCallResponseCombat';
import { clampDefenseCallResponseTierLevel } from '@/game/defense/defenseCallResponseTier';
import { resolvePlayMapDefenseDifficultyLevel } from '@/game/defense/playMapDefenseDifficulty';
import { awardPlayerXp } from '@/platform/supabasePlayerXp';
import { grantAndToastUserBadges } from '@/utils/badgeToasts';
import { showPlayerXpToasts } from '@/utils/playerXpToast';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { resolveLocalizedRecordField } from '@/i18n/locales';
import { useBillingAwareMembership } from '@/utils/useBillingAwareMembership';
import { buildLessonDetailHash } from '@/utils/lessonNavigation';
import { useAppHashNavigate } from '@/hooks/useAppHashNavigate';
import {
  defenseResultNextStepLabel,
  resolveDefenseTrainingGuidance,
  resolveDefenseTrainingGuidanceAfterTutorial,
  TRAINING_ROUTE_HASH,
  type DefenseTrainingGuidance,
} from '@/utils/defenseTrainingGuidance';
import { loadTodayTrainingStreakUpdated } from '@/utils/todayTrainingStreak';
import { unlockDefensePlaybackAudio } from '@/game/defense/defensePlaybackAudio';
import { markAudioUserInteraction } from '@/utils/MidiController';
import { useToast } from '@/stores/toastStore';
import { useSoftLandingOffer } from '@/hooks/useSoftLandingOffer';
import { isSoftLandingPaywallSource } from '@/utils/analytics/softLandingOffer';
import {
  getFirstBlock1LessonId,
  getNextIncompleteBlock1LessonId,
} from '@/utils/softLanding';
import { markSoftLandingSessionDismissed } from '@/utils/softLandingResume';

type Screen = 'map' | 'game' | 'tutorial' | 'endlessRanking';

interface LoadedStage {
  stage: DefenseStage;
  difficulty: DefenseDifficulty;
  useCallResponseTier: boolean;
}

interface ActiveSession {
  readonly practiceMode: boolean;
}

type ActionableDefenseGuidance = Exclude<DefenseTrainingGuidance, { kind: 'none' }>;

const DefenseMapMain: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((s) => s.country);
  const audienceLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const isEnglishCopy = audienceLocale !== 'ja';
  const { isPremiumMember } = useBillingAwareMembership(audienceLocale);
  const goHash = useAppHashNavigate();

  const [screen, setScreen] = useState<Screen>('map');
  const [activeNode, setActiveNode] = useState<PlayMapNode | null>(null);
  const [loaded, setLoaded] = useState<LoadedStage | null>(null);
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [nextStepGuidance, setNextStepGuidance] = useState<ActionableDefenseGuidance | null>(null);
  const [todayStreakUpdated, setTodayStreakUpdated] = useState(false);
  const [resultNextStepLabel, setResultNextStepLabel] = useState<string | null>(null);
  const [showBlockCompleteModal, setShowBlockCompleteModal] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const [showSoftLandingOffer, setShowSoftLandingOffer] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [pendingSelectNodeId, setPendingSelectNodeId] = useState<string | null>(null);
  const [nextStageLaunchNode, setNextStageLaunchNode] = useState<PlayMapNode | null>(null);
  const [rankingNodeId, setRankingNodeId] = useState<string | null>(null);
  const [defenseStageNodes, setDefenseStageNodes] = useState<PlayMapNode[]>([]);
  const skipSoftLandingOnPaywallCloseRef = useRef(false);
  const launchingRef = useRef(false);
  const mapRunTokenRef = useRef(0);

  const {
    nextCourse: nextSoftLandingCourse,
    reload: reloadSoftLandingOffer,
    trackOfferViewed,
    trackOfferAccepted,
    trackOfferDismissed,
  } = useSoftLandingOffer({
    userId: profile?.id,
    enabled: !isPremiumMember,
    entry: 'chapter_complete',
  });

  const loadGuidance = useCallback(async (): Promise<{
    guidance: DefenseTrainingGuidance;
    streakUpdated: boolean;
    blocks: Awaited<ReturnType<typeof fetchPlayMapBlocks>>;
    nodes: Awaited<ReturnType<typeof fetchPlayMapNodes>>;
    clears: Awaited<ReturnType<typeof fetchPlayMapNodeClears>>;
  }> => {
    const [blocks, nodes, clears, streakUpdated] = await Promise.all([
      fetchPlayMapBlocks('defense'),
      fetchPlayMapNodes('defense'),
      fetchPlayMapNodeClears('defense'),
      loadTodayTrainingStreakUpdated(profile),
    ]);
    setTodayStreakUpdated(streakUpdated);
    const clearedNodeIds = new Set(clears.map((entry) => entry.nodeId));
    return {
      guidance: resolveDefenseTrainingGuidance({
        isPremiumMember,
        blocks,
        nodes,
        clearedNodeIds,
        isEnglishCopy,
        locale: audienceLocale,
      }),
      streakUpdated,
      blocks,
      nodes,
      clears,
    };
  }, [isEnglishCopy, isPremiumMember, profile]);

  const maybeShowBlockCompleteModal = useCallback(async () => {
    if (isPremiumMember) {
      return;
    }
    try {
      const { guidance } = await loadGuidance();
      if (guidance.kind === 'defenseBlockComplete') {
        setShowBlockCompleteModal(true);
      }
    } catch {
      /* ignore */
    }
  }, [isPremiumMember, loadGuidance]);

  const startSession = useCallback((practiceMode: boolean) => {
    markAudioUserInteraction();
    unlockDefensePlaybackAudio();
    mapRunTokenRef.current += 1;
    setResultNextStepLabel(null);
    setSession({ practiceMode });
    setScreen('game');
  }, []);

  const startFromNode = useCallback(async (node: PlayMapNode, practiceMode: boolean) => {
    markAudioUserInteraction();
    unlockDefensePlaybackAudio();
    if (node.nodeKind === 'tutorial') {
      setActiveNode(node);
      setLoaded(null);
      setSession(null);
      setScreen('tutorial');
      return;
    }
    if (node.nodeKind === 'quest' && node.lessonId) {
      goHash(buildLessonDetailHash(node.lessonId, {
        playMapNodeId: node.id,
        playMapMode: 'defense',
      }));
      return;
    }
    if (!node.defenseStageId) return;
    if (launchingRef.current) return;

    launchingRef.current = true;
    setIsStarting(true);
    try {
      const detail = await fetchDefenseStageDetail(node.defenseStageId);
      if (!detail || detail.phrases.length === 0) return;
      const difficultyLevel = resolvePlayMapDefenseDifficultyLevel(
        node.difficultyLevel,
        detail.difficultyLevel,
      );
      const tierLevel = clampDefenseCallResponseTierLevel(difficultyLevel ?? detail.difficultyLevel);
      const useCallResponseTier = true;
      const difficulty = resolveDefenseCallResponseGuardedDifficulty(detail, detail.phrases, {
        tierLevel,
        bpm: detail.bpm,
        beatsPerBar: detail.beatsPerBar,
        phraseBars: detail.phraseBars,
        attackTrigger: detail.attackTrigger,
        phrases: detail.phrases,
      });
      setActiveNode(node);
      setLoaded({
        stage: { ...detail, difficultyLevel: tierLevel },
        difficulty,
        useCallResponseTier,
      });
      startSession(practiceMode);
    } finally {
      launchingRef.current = false;
      setIsStarting(false);
    }
  }, [startSession]);

  const handlePendingSelectConsumed = useCallback(() => {
    setPendingSelectNodeId(null);
  }, []);

  const selectNodeOnMap = useCallback(async (nodeId: string) => {
    const nodes = await fetchPlayMapNodes('defense');
    const node = nodes.find((entry) => entry.id === nodeId);
    if (!node) return;
    setPendingSelectNodeId(nodeId);
  }, []);

  const navigateToGuidance = useCallback(async (guidance: ActionableDefenseGuidance) => {
    setNextStepGuidance(null);
    if (guidance.kind === 'defenseBlockComplete') {
      setShowBlockCompleteModal(true);
      return;
    }
    if (guidance.kind === 'openTraining') {
      goHash(TRAINING_ROUTE_HASH);
      return;
    }
    if (guidance.kind === 'openDefense') {
      await selectNodeOnMap(guidance.nodeId);
    }
  }, [selectNodeOnMap]);

  const openSoftLandingLesson = useCallback((autoTrackAccept: boolean) => {
    const target = nextSoftLandingCourse;
    if (!target) {
      return;
    }
    if (autoTrackAccept) {
      trackOfferAccepted(target.course);
    } else {
      trackOfferViewed(target.course);
    }
    setShowSoftLandingOffer(false);
    const nextLessonId = getNextIncompleteBlock1LessonId(
      target.course.lessons ?? [],
      target.block1ProgressMap ?? {},
    ) ?? getFirstBlock1LessonId(target.course.lessons ?? []);
    if (nextLessonId) {
      goHash(buildLessonDetailHash(nextLessonId, { autoStart: true }));
    }
  }, [nextSoftLandingCourse, trackOfferAccepted, trackOfferViewed]);

  const openSoftLandingOfferAfterPaywall = useCallback(async () => {
    const next = await reloadSoftLandingOffer({ forceRefresh: true });
    if (next) {
      trackOfferViewed(next.course);
      setShowSoftLandingOffer(true);
    }
  }, [reloadSoftLandingOffer, trackOfferViewed]);

  const handlePaywallClose = useCallback(() => {
    setShowPaywall(false);
    if (skipSoftLandingOnPaywallCloseRef.current) {
      skipSoftLandingOnPaywallCloseRef.current = false;
      return;
    }
    if (!isPremiumMember && isSoftLandingPaywallSource('phrase_defense')) {
      void openSoftLandingOfferAfterPaywall();
    }
  }, [isPremiumMember, openSoftLandingOfferAfterPaywall]);

  const handlePaywallContinueFree = useCallback(() => {
    skipSoftLandingOnPaywallCloseRef.current = true;
    setShowPaywall(false);
    void reloadSoftLandingOffer({ forceRefresh: true }).then((next) => {
      if (!next) {
        return;
      }
      trackOfferViewed(next.course);
      trackOfferAccepted(next.course);
      const nextLessonId = getNextIncompleteBlock1LessonId(
        next.course.lessons ?? [],
        next.block1ProgressMap ?? {},
      ) ?? getFirstBlock1LessonId(next.course.lessons ?? []);
      if (nextLessonId) {
        goHash(buildLessonDetailHash(nextLessonId, { autoStart: true }));
      }
    });
  }, [reloadSoftLandingOffer, trackOfferAccepted, trackOfferViewed]);

  const openTrainingFromBlockComplete = useCallback(() => {
    setShowBlockCompleteModal(false);
    window.location.hash = TRAINING_ROUTE_HASH;
  }, []);

  useEffect(() => {
    const nodeId = searchParams.get('nodeId');
    if (!nodeId) return;
    let cancelled = false;
    void selectNodeOnMap(nodeId).then(() => {
      if (cancelled) return;
      setSearchParams({});
    });
    return () => { cancelled = true; };
  }, [searchParams, selectNodeOnMap, setSearchParams]);

  const handleClear = useCallback(async (detail?: { readonly isFirstClear?: boolean }) => {
    if (!activeNode || !loaded || session?.practiceMode) return;
    const runToken = mapRunTokenRef.current;
    if (loaded.useCallResponseTier) {
      if (detail?.isFirstClear) {
        const xp = await awardPlayerXp('defense_node_first_clear', activeNode.id, 80);
        showPlayerXpToasts(toast, xp, isEnglishCopy);
        await grantAndToastUserBadges(
          { event: 'play_map_node_clear', mode: 'defense' },
          toast,
          isEnglishCopy,
        );
      }
    } else {
    const result = await recordPlayMapNodeClear(activeNode.id, {
      surviveSec: loaded.stage.surviveSeconds,
    });
    if (result.isFirstClear) {
      const xp = await awardPlayerXp('defense_node_first_clear', activeNode.id, 80);
      showPlayerXpToasts(toast, xp, isEnglishCopy);
      await grantAndToastUserBadges(
        { event: 'play_map_node_clear', mode: 'defense' },
        toast,
        isEnglishCopy,
      );
    }
    }
    try {
      const { guidance } = await loadGuidance();
      if (mapRunTokenRef.current !== runToken) return;
      setResultNextStepLabel(defenseResultNextStepLabel(guidance, isEnglishCopy));
    } catch {
      if (mapRunTokenRef.current !== runToken) return;
      setResultNextStepLabel(null);
    }
  }, [activeNode, isEnglishCopy, loadGuidance, loaded, session?.practiceMode, toast]);

  const openEndlessRanking = useCallback((nodeId: string, stageNodes?: readonly PlayMapNode[]) => {
    if (stageNodes && stageNodes.length > 0) {
      setDefenseStageNodes([...stageNodes]);
      setRankingNodeId(nodeId);
      setScreen('endlessRanking');
      return;
    }
    void loadGuidance().then(({ blocks, nodes }) => {
      const descentLayout = buildPlayDescentLayout(blocks, nodes, 'advanced');
      setDefenseStageNodes(extractDescentStageNodes(descentLayout));
      setRankingNodeId(nodeId);
      setScreen('endlessRanking');
    });
  }, [loadGuidance]);

  const backToMap = useCallback((options?: { checkBlockComplete?: boolean }) => {
    setScreen('map');
    setActiveNode(null);
    setLoaded(null);
    setSession(null);
    setResultNextStepLabel(null);
    setSearchParams({});
    if (options?.checkBlockComplete) {
      void maybeShowBlockCompleteModal();
    }
  }, [maybeShowBlockCompleteModal, setSearchParams]);

  const handleTutorialExit = useCallback((cleared: boolean) => {
    void (async () => {
      backToMap();
      if (!cleared) {
        return;
      }
      try {
        const { blocks, nodes, clears } = await loadGuidance();
        const clearedNodeIds = new Set(clears.map((clear) => clear.nodeId));
        const guidance = resolveDefenseTrainingGuidanceAfterTutorial({
          isPremiumMember,
          blocks,
          nodes,
          clearedNodeIds,
          isEnglishCopy,
        });
        if (guidance.kind === 'defenseBlockComplete') {
          setShowBlockCompleteModal(true);
          return;
        }
        if (guidance.kind !== 'none') {
          setNextStepGuidance(guidance);
        }
      } catch {
        /* ignore */
      }
    })();
  }, [backToMap, isEnglishCopy, isPremiumMember, loadGuidance]);

  const handleResultNextStep = useCallback(() => {
    void (async () => {
      try {
        const { guidance, nodes } = await loadGuidance();
        if (guidance.kind === 'openDefense' && guidance.reason === 'nextStage') {
          const nextNode = nodes.find((entry) => entry.id === guidance.nodeId) ?? null;
          backToMap();
          setNextStageLaunchNode(nextNode);
          return;
        }
        backToMap({ checkBlockComplete: true });
      } catch {
        backToMap();
      }
    })();
  }, [backToMap, loadGuidance]);

  const launchNextStage = useCallback((practiceMode: boolean) => {
    const node = nextStageLaunchNode;
    setNextStageLaunchNode(null);
    if (node) {
      void startFromNode(node, practiceMode);
    }
  }, [nextStageLaunchNode, startFromNode]);

  const handleRetry = useCallback(() => {
    mapRunTokenRef.current += 1;
    setResultNextStepLabel(null);
  }, []);

  const handleSoftLandingOfferAccept = useCallback(() => {
    openSoftLandingLesson(true);
  }, [openSoftLandingLesson]);

  const handleSoftLandingOfferDismiss = useCallback(() => {
    if (nextSoftLandingCourse) {
      trackOfferDismissed(nextSoftLandingCourse.course);
    }
    markSoftLandingSessionDismissed();
    setShowSoftLandingOffer(false);
  }, [nextSoftLandingCourse, trackOfferDismissed]);

  if (screen === 'tutorial' && activeNode) {
    return (
      <DefenseTutorial
        playMapNodeId={activeNode.id}
        onExit={handleTutorialExit}
      />
    );
  }

  if (screen === 'game' && loaded && session) {
    return (
      <>
        <DefenseGameScreen
          stage={loaded.stage}
          difficulty={loaded.difficulty}
          practiceMode={session.practiceMode}
          playMapNodeId={activeNode?.id}
          useCallResponseTierRecording={loaded.useCallResponseTier}
          onExit={() => backToMap()}
          onResultBack={() => backToMap({ checkBlockComplete: true })}
          onRetry={handleRetry}
          onApplyPracticeModeAndRestart={startSession}
          onClear={(detail) => { void handleClear(detail); }}
          resultNextStepLabel={resultNextStepLabel ?? undefined}
          onResultNextStep={resultNextStepLabel ? handleResultNextStep : undefined}
        />
        {showBlockCompleteModal ? (
          <DefenseBlockCompleteModal
            isEnglishCopy={isEnglishCopy}
            onPremium={() => {
              setShowBlockCompleteModal(false);
              window.location.hash = '#coaching-info';
            }}
            onTraining={openTrainingFromBlockComplete}
            onDismiss={() => setShowBlockCompleteModal(false)}
          />
        ) : null}
        <WebPaywallModal
          open={showPaywall}
          onClose={handlePaywallClose}
          isEnglishCopy={isEnglishCopy}
          source="phrase_defense"
          onContinueFree={!isPremiumMember ? handlePaywallContinueFree : undefined}
        />
        <SoftLandingOfferModal
          open={showSoftLandingOffer}
          course={nextSoftLandingCourse?.course ?? null}
          isEnglishCopy={isEnglishCopy}
          entry="chapter_complete"
          onAccept={handleSoftLandingOfferAccept}
          onDismiss={handleSoftLandingOfferDismiss}
        />
      </>
    );
  }

  if (screen === 'endlessRanking' && rankingNodeId) {
    return (
      <div className="relative min-h-[100dvh] bg-[#09070f]">
        <GameHeader />
        <DefenseEndlessRanking
          stageNodes={defenseStageNodes}
          initialNodeId={rankingNodeId}
          isEnglish={isEnglishCopy}
          audienceLocale={audienceLocale}
          onBack={() => {
            setRankingNodeId(null);
            setScreen('map');
          }}
        />
      </div>
    );
  }

  return (
    <div className="relative min-h-[100dvh] bg-[#09070f]">
      <GameHeader />
      <DefenseDescentMap
        isEnglishCopy={isEnglishCopy}
        locale={audienceLocale}
        isPremiumMember={isPremiumMember}
        onSelectNode={(node, practiceMode) => { void startFromNode(node, practiceMode); }}
        onSelectQuestNode={(node) => { void startFromNode(node, false); }}
        onOpenEndlessRanking={openEndlessRanking}
        pendingSelectNodeId={pendingSelectNodeId}
        onPendingSelectNodeConsumed={handlePendingSelectConsumed}
      />
      {isStarting ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#09070f]/85">
          <LoadingScreen compact />
        </div>
      ) : null}
      {nextStageLaunchNode ? (
        <DefenseNextStageLaunchModal
          stageTitle={resolveLocalizedRecordField(
            {
              title: nextStageLaunchNode.title,
              title_en: nextStageLaunchNode.titleEn,
              i18n: nextStageLaunchNode.i18n,
            },
            'title',
            audienceLocale,
          )}
          isEnglishCopy={isEnglishCopy}
          locale={audienceLocale}
          onStartPerformance={() => launchNextStage(false)}
          onStartPractice={() => launchNextStage(true)}
          onClose={() => setNextStageLaunchNode(null)}
        />
      ) : null}
      {nextStepGuidance ? (
        <DefenseNextStepModal
          guidance={nextStepGuidance}
          isEnglishCopy={isEnglishCopy}
          audienceLocale={audienceLocale}
          todayStreakUpdated={todayStreakUpdated}
          onContinue={() => { void navigateToGuidance(nextStepGuidance); }}
          onDismiss={() => setNextStepGuidance(null)}
        />
      ) : null}
      {showBlockCompleteModal ? (
        <DefenseBlockCompleteModal
          isEnglishCopy={isEnglishCopy}
          onPremium={() => {
            setShowBlockCompleteModal(false);
            window.location.hash = '#coaching-info';
          }}
          onTraining={openTrainingFromBlockComplete}
          onDismiss={() => setShowBlockCompleteModal(false)}
        />
      ) : null}
      <WebPaywallModal
        open={showPaywall}
        onClose={handlePaywallClose}
        isEnglishCopy={isEnglishCopy}
        source="phrase_defense"
        onContinueFree={!isPremiumMember ? handlePaywallContinueFree : undefined}
      />
      <SoftLandingOfferModal
        open={showSoftLandingOffer}
        course={nextSoftLandingCourse?.course ?? null}
        isEnglishCopy={isEnglishCopy}
        entry="chapter_complete"
        onAccept={handleSoftLandingOfferAccept}
        onDismiss={handleSoftLandingOfferDismiss}
      />
    </div>
  );
};

export default DefenseMapMain;
