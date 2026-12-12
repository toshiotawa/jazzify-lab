import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import type { User } from '@supabase/supabase-js';

import {
  DefenseGameScreen,
  type DefenseQaHookHandle,
} from '@/components/defense/DefenseGameScreen';
import {
  TrainingGameScreen,
  type TrainingQaHookHandle,
} from '@/components/training/TrainingGameScreen';
import { TrainingResult } from '@/components/training/TrainingResult';
import {
  QA_DEFENSE_DIFFICULTY,
  QA_DEFENSE_MULTI_PHRASE_STAGE,
  QA_DEFENSE_SHARED_PROGRESSION_STAGE,
  QA_DEFENSE_SIMPLE_STAGE,
  QA_HARNESS_BUNDLE_MARKER,
  QA_TRAINING_CHORD_ROW,
  QA_TRAINING_PROGRESSION_ROW,
} from '@/qa/qaFixtures';
import { useAuthStore } from '@/stores/authStore';
import { useGameStore } from '@/stores/gameStore';

type QaScenario =
  | 'defense-simple'
  | 'defense-weak'
  | 'defense-tier'
  | 'defense-shared-progression'
  | 'training-basic'
  | 'training-progression';

type QaScreen = 'game' | 'ranking' | 'home';

interface QaRecordCounts {
  recordDefenseClearV2: number;
  recordDefenseStageClearV2: number;
  defenseStageClearUpsert: number;
  recordDefensePhraseLoopLogs: number;
  onClear: number;
  finalizeDefenseEndless: number;
  upsertTrainingScore: number;
}

interface QaStateSnapshot {
  readonly screen: QaScreen;
  readonly mountId: string | null;
  readonly mountCount: number;
  readonly phase: string;
  readonly runGeneration: number;
  readonly practiceMode: boolean;
  readonly audioContextState: AudioContextState | 'none';
  readonly isPlaying: boolean;
  readonly isPaused: boolean;
  readonly audioLoadCount: number;
  readonly audioFetchCount: number;
  readonly audioDecodeCount: number;
  readonly speedRatio: number;
  readonly preparedRatio: number;
  readonly score: number;
  readonly elapsedSec: number;
  readonly playerHp: number;
  readonly playerMaxHp: number;
  readonly isWeakReview: boolean;
  readonly weakReviewRemaining: number | null;
  readonly weakReviewTotal: number | null;
  readonly weakReviewCompleted: boolean;
  readonly weakItemCount: number;
  readonly judgePhraseIndex: number | null;
  readonly backingSwitchPending: boolean;
  readonly lastTrainingAnswerLogsCount: number | null;
  readonly lastDefensePhraseLoopLogsCount: number | null;
  readonly recordCounts: QaRecordCounts & { readonly totalClearRecords: number };
}

interface QaWindowApi {
  readonly forceClear: () => void;
  readonly forceGameOver: () => void;
  readonly forceEndlessPrompt: () => void;
  readonly answerCurrentQuestion: () => boolean;
  readonly seedWeakAnswers: () => void;
  readonly seedWeakPhraseLoops: () => void;
  readonly completeCurrentPhrase: () => boolean;
  readonly pressNote: (midiNote: number) => boolean;
  readonly completeWeakReview: () => void;
  readonly simulateEnemyHit: () => void;
  readonly getState: () => QaStateSnapshot;
}

declare global {
  interface Window {
    __QA__?: QaWindowApi;
    __QA_ALLOW_LOOPBACK_ROUTES__?: boolean;
  }
}

const QA_USER: User = {
  id: 'qa-user-1',
  app_metadata: {},
  user_metadata: {},
  aud: 'authenticated',
  created_at: '2026-01-01T00:00:00.000Z',
};

const createEmptyRecordCounts = (): QaRecordCounts => ({
  recordDefenseClearV2: 0,
  recordDefenseStageClearV2: 0,
  defenseStageClearUpsert: 0,
  recordDefensePhraseLoopLogs: 0,
  onClear: 0,
  finalizeDefenseEndless: 0,
  upsertTrainingScore: 0,
});

const parseScenario = (pathname: string): QaScenario => {
  const slug = pathname.replace(/^\/__qa\/?/, '').split('/')[0] ?? '';
  if (
    slug === 'defense-weak'
    || slug === 'defense-tier'
    || slug === 'defense-shared-progression'
    || slug === 'training-basic'
    || slug === 'training-progression'
  ) {
    return slug;
  }
  return 'defense-simple';
};

const extractArrayFieldCountFromBody = (
  body: BodyInit | null | undefined,
  fieldName: string,
): number | null => {
  if (typeof body !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(body);
    if (!parsed || typeof parsed !== 'object') return null;
    const logs: unknown = Reflect.get(parsed, fieldName);
    return Array.isArray(logs) ? logs.length : null;
  } catch {
    return null;
  }
};

const resolveRequestUrl = (input: RequestInfo | URL): string => {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
};

const resolveRequestMethod = (input: RequestInfo | URL, init?: RequestInit): string => {
  const raw = init?.method ?? (input instanceof Request ? input.method : 'GET');
  return raw.toUpperCase();
};

/**
 * 伴奏（QA 用 WAV）の取得だけを数える。効果音（/sounds/*.mp3 など）は対象外。
 * 再検証レポート: 以前は効果音 9 件も数えていたため、伴奏の再取得が無いことを正しく検証できなかった。
 */
const isQaBackingAudioUrl = (url: string): boolean => url.includes('/__qa-audio/');

/** デコード数は WAV（RIFF/WAVE ヘッダ）のみ数える。効果音 mp3 のデコードは対象外。 */
const isWavArrayBuffer = (audioData: ArrayBuffer): boolean => {
  if (!(audioData instanceof ArrayBuffer) || audioData.byteLength < 12) return false;
  const bytes = new Uint8Array(audioData, 0, 12);
  const tag = (offset: number): string => String.fromCharCode(
    bytes[offset] ?? 0,
    bytes[offset + 1] ?? 0,
    bytes[offset + 2] ?? 0,
    bytes[offset + 3] ?? 0,
  );
  return tag(0) === 'RIFF' && tag(8) === 'WAVE';
};

const isSupabaseEndpoint = (url: string): boolean => (
  url.includes('.supabase.co')
  || url.includes('/rest/v1/')
  || url.includes('/auth/v1/')
  || url.includes('/functions/v1/')
  || url.includes('/storage/v1/')
);

const jsonResponse = (body: unknown, status = 200): Response => (
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
);

const buildMockSupabaseResponse = (
  url: string,
  method: string,
  counts: QaRecordCounts,
): Response => {
  if (url.includes('/rest/v1/rpc/rpc_record_defense_clear_v2')) {
    return jsonResponse({
      is_first_clear: counts.recordDefenseClearV2 === 1,
      record_id: `qa-clear-rec-${counts.recordDefenseClearV2}`,
      node_id: 'qa-node-1',
    });
  }
  if (url.includes('/rest/v1/rpc/rpc_record_defense_stage_clear_v2')) {
    return jsonResponse({
      is_first_clear: counts.recordDefenseStageClearV2 === 1,
      record_id: `qa-stage-rec-${counts.recordDefenseStageClearV2}`,
      stage_id: 'qa-stage-simple-1',
    });
  }
  if (url.includes('/rest/v1/rpc/rpc_finalize_defense_endless_record')) {
    return jsonResponse({
      record_id: 'qa-clear-rec-1',
      node_id: 'qa-node-1',
      stage_id: 'qa-stage-simple-1',
      improved_endless_best: true,
      enemies_defeated: 5,
    });
  }
  if (url.includes('/rest/v1/rpc/rpc_record_defense_phrase_loop_logs')) {
    return jsonResponse('00000000-0000-4000-8000-00000000e999');
  }
  if (url.includes('/rest/v1/rpc/rpc_upsert_training_score')) {
    return jsonResponse([
      {
        best_score: 5,
        best_rank: 'A',
        is_new_best: counts.upsertTrainingScore === 1,
      },
    ]);
  }
  if (url.includes('/rest/v1/rpc/rpc_get_my_training_summary')) {
    return jsonResponse([
      {
        training_id: 'qa-training-chord-1',
        best_score: 5,
        best_rank: 'A',
        rank_position: 1,
      },
    ]);
  }
  if (url.includes('/rest/v1/defense_stage_clears')) {
    return method === 'POST' ? jsonResponse([], 201) : jsonResponse(null);
  }
  if (url.includes('/auth/v1/')) {
    return jsonResponse({ user: null });
  }
  if (url.includes('/functions/v1/')) {
    return jsonResponse({});
  }
  return jsonResponse([]);
};

const QaHarness: React.FC = () => {
  const location = useLocation();
  const scenario = useMemo(() => parseScenario(location.pathname), [location.pathname]);
  const initialPracticeMode = useMemo(() => {
    const params = new URLSearchParams(location.search);
    const raw = params.get('practice');
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
    return scenario === 'defense-shared-progression';
  }, [location.search, scenario]);

  const [practiceMode, setPracticeMode] = useState(initialPracticeMode);
  const practiceModeRef = useRef(practiceMode);
  practiceModeRef.current = practiceMode;
  const [screen, setScreen] = useState<QaScreen>('game');
  const screenRef = useRef<QaScreen>(screen);
  screenRef.current = screen;
  const [ready, setReady] = useState(false);

  const defenseHookRef = useRef<DefenseQaHookHandle | null>(null);
  const trainingHookRef = useRef<TrainingQaHookHandle | null>(null);
  const mountIdRef = useRef<string | null>(null);
  const mountCountRef = useRef(0);
  const audioFetchCountRef = useRef(0);
  const audioDecodeCountRef = useRef(0);
  const recordCountsRef = useRef<QaRecordCounts>(createEmptyRecordCounts());
  const lastTrainingAnswerLogsCountRef = useRef<number | null>(null);
  const lastDefensePhraseLoopLogsCountRef = useRef<number | null>(null);

  useEffect(() => {
    setPracticeMode(initialPracticeMode);
  }, [initialPracticeMode]);

  useEffect(() => {
    setScreen('game');
    mountIdRef.current = null;
    mountCountRef.current = 0;
    audioFetchCountRef.current = 0;
    audioDecodeCountRef.current = 0;
    recordCountsRef.current = createEmptyRecordCounts();
    lastTrainingAnswerLogsCountRef.current = null;
    lastDefensePhraseLoopLogsCountRef.current = null;

    useAuthStore.setState({
      user: QA_USER,
      session: null,
      loading: false,
      error: null,
      isGuest: false,
      guestId: null,
      hasProfile: true,
      profile: {
        id: QA_USER.id,
        nickname: 'QA Player',
        rank: 'premium',
        level: 1,
        xp: 0,
        isAdmin: false,
        preferred_locale: 'ja',
        notation_instrument: 'piano',
      },
    });
    useGameStore.getState().updateSettings({
      notationInstrumentId: 'piano',
      notationOctaveShift: 0,
      inputMethod: 'midi',
    });

    const origFetch = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = resolveRequestUrl(input);
      if (isQaBackingAudioUrl(url)) {
        audioFetchCountRef.current += 1;
        return origFetch(input, init);
      }
      if (isSupabaseEndpoint(url)) {
        const method = resolveRequestMethod(input, init);
        const counts = recordCountsRef.current;
        if (url.includes('/rest/v1/')) {
          if (url.includes('rpc_record_defense_clear_v2')) {
            counts.recordDefenseClearV2 += 1;
          } else if (url.includes('rpc_record_defense_stage_clear_v2')) {
            counts.recordDefenseStageClearV2 += 1;
          } else if (url.includes('rpc_finalize_defense_endless_record')) {
            counts.finalizeDefenseEndless += 1;
          } else if (url.includes('rpc_record_defense_phrase_loop_logs')) {
            counts.recordDefensePhraseLoopLogs += 1;
            const logsCount = extractArrayFieldCountFromBody(init?.body, 'p_phrase_logs');
            if (logsCount !== null) {
              lastDefensePhraseLoopLogsCountRef.current = logsCount;
            }
          } else if (url.includes('rpc_upsert_training_score')) {
            counts.upsertTrainingScore += 1;
            const logsCount = extractArrayFieldCountFromBody(init?.body, 'p_answer_logs');
            if (logsCount !== null) {
              lastTrainingAnswerLogsCountRef.current = logsCount;
            }
          } else if (url.includes('/rest/v1/defense_stage_clears') && method === 'POST') {
            counts.defenseStageClearUpsert += 1;
          }
        }
        const allowLoopbackRoute = Boolean(window.__QA_ALLOW_LOOPBACK_ROUTES__)
          && url.startsWith('http://127.0.0.1:54321/')
          && (url.includes('/rest/v1/') || url.includes('/auth/v1/'));
        if (allowLoopbackRoute) {
          return origFetch(input, init);
        }
        return Promise.resolve(buildMockSupabaseResponse(url, method, counts));
      }
      return origFetch(input, init);
    };

    const AudioCtxProto = window.AudioContext?.prototype;
    const origDecodeAudioData = AudioCtxProto?.decodeAudioData;
    if (AudioCtxProto && origDecodeAudioData) {
      AudioCtxProto.decodeAudioData = function decodeAudioDataSpy(
        audioData: ArrayBuffer,
        successCallback?: DecodeSuccessCallback,
        errorCallback?: DecodeErrorCallback,
      ): Promise<AudioBuffer> {
        if (isWavArrayBuffer(audioData)) {
          audioDecodeCountRef.current += 1;
        }
        return origDecodeAudioData.call(this, audioData, successCallback, errorCallback);
      };
    }

    window.__QA__ = {
      forceClear: () => {
        defenseHookRef.current?.forceClear();
        trainingHookRef.current?.forceClear();
      },
      forceGameOver: () => {
        defenseHookRef.current?.forceGameOver();
        trainingHookRef.current?.forceGameOver();
      },
      forceEndlessPrompt: () => {
        defenseHookRef.current?.forceEndlessPrompt();
      },
      answerCurrentQuestion: () => trainingHookRef.current?.answerCurrentQuestion() ?? false,
      seedWeakAnswers: () => {
        trainingHookRef.current?.seedWeakAnswers();
      },
      seedWeakPhraseLoops: () => {
        defenseHookRef.current?.seedWeakPhraseLoops();
      },
      completeCurrentPhrase: () => defenseHookRef.current?.completeCurrentPhrase() ?? false,
      pressNote: (midiNote: number) => defenseHookRef.current?.pressNote(midiNote) ?? false,
      completeWeakReview: () => {
        defenseHookRef.current?.completeWeakReview();
      },
      simulateEnemyHit: () => {
        defenseHookRef.current?.simulateEnemyHit();
      },
      getState: (): QaStateSnapshot => {
        const counts = recordCountsRef.current;
        const isTrainingScenario = scenario === 'training-basic' || scenario === 'training-progression';
        const trainingSnapshot = isTrainingScenario ? trainingHookRef.current?.getSnapshot() : undefined;
        const defenseSnapshot = !isTrainingScenario ? defenseHookRef.current?.getSnapshot() : undefined;
        const totalClearRecords = counts.recordDefenseClearV2
          + counts.recordDefenseStageClearV2
          + counts.defenseStageClearUpsert
          + counts.onClear;
        return {
          screen: screenRef.current,
          mountId: mountIdRef.current,
          mountCount: mountCountRef.current,
          phase: trainingSnapshot?.phase ?? defenseSnapshot?.phase ?? 'unmounted',
          runGeneration: trainingSnapshot?.runGeneration ?? defenseSnapshot?.runGeneration ?? 0,
          practiceMode: trainingSnapshot?.practiceMode ?? defenseSnapshot?.practiceMode ?? practiceModeRef.current,
          audioContextState: trainingSnapshot?.audioContextState ?? defenseSnapshot?.audioContextState ?? 'none',
          isPlaying: trainingSnapshot?.isPlaying ?? defenseSnapshot?.isPlaying ?? false,
          isPaused: trainingSnapshot?.isPaused ?? defenseSnapshot?.isPaused ?? false,
          audioLoadCount: audioDecodeCountRef.current,
          audioFetchCount: audioFetchCountRef.current,
          audioDecodeCount: audioDecodeCountRef.current,
          speedRatio: trainingSnapshot?.speedRatio ?? defenseSnapshot?.speedRatio ?? 1,
          preparedRatio: trainingSnapshot?.preparedRatio ?? defenseSnapshot?.preparedRatio ?? 1,
          score: trainingSnapshot?.score ?? defenseSnapshot?.score ?? 0,
          elapsedSec: trainingSnapshot?.elapsedSec ?? defenseSnapshot?.elapsedSec ?? 0,
          playerHp: defenseSnapshot?.playerHp ?? 0,
          playerMaxHp: defenseSnapshot?.playerMaxHp ?? 0,
          isWeakReview: trainingSnapshot?.isWeakReview ?? defenseSnapshot?.isWeakReview ?? false,
          weakReviewRemaining: trainingSnapshot?.weakReviewRemaining ?? defenseSnapshot?.weakReviewRemaining ?? null,
          weakReviewTotal: trainingSnapshot?.weakReviewTotal ?? defenseSnapshot?.weakReviewTotal ?? null,
          weakReviewCompleted: trainingSnapshot?.weakReviewCompleted ?? defenseSnapshot?.weakReviewCompleted ?? false,
          weakItemCount: trainingSnapshot?.weakItemCount ?? defenseSnapshot?.weakPhraseCount ?? 0,
          judgePhraseIndex: defenseSnapshot?.judgePhraseIndex ?? null,
          backingSwitchPending: defenseSnapshot?.backingSwitchPending ?? false,
          lastTrainingAnswerLogsCount: lastTrainingAnswerLogsCountRef.current,
          lastDefensePhraseLoopLogsCount: lastDefensePhraseLoopLogsCountRef.current,
          recordCounts: {
            ...counts,
            totalClearRecords,
          },
        };
      },
    };

    setReady(true);

    return () => {
      setReady(false);
      window.fetch = origFetch;
      if (AudioCtxProto && origDecodeAudioData) {
        AudioCtxProto.decodeAudioData = origDecodeAudioData;
      }
      delete window.__QA__;
    };
  }, [scenario]);

  const handleQaMount = useCallback((mountId: string) => {
    mountIdRef.current = mountId;
    mountCountRef.current += 1;
  }, []);

  const handleDefenseClear = useCallback(() => {
    recordCountsRef.current.onClear += 1;
  }, []);

  const handleDefenseRetry = useCallback(() => {
    /* in-place restart handled inside DefenseGameScreen */
  }, []);

  const handleApplyPracticeMode = useCallback((nextPracticeMode: boolean) => {
    setPracticeMode(nextPracticeMode);
  }, []);

  const handleOpenRanking = useCallback(() => {
    setScreen('ranking');
  }, []);

  const handleExitToHome = useCallback(() => {
    setScreen('home');
  }, []);

  const handleRelaunch = useCallback(() => {
    setScreen('game');
  }, []);

  const handleTrainingFinished = useCallback((_score: number) => {
    /* TrainingResult handles score persistence; no catalog reload needed in QA harness */
  }, []);

  if (!ready) {
    return (
      <div
        data-qa-marker={QA_HARNESS_BUNDLE_MARKER}
        className="flex h-[100dvh] items-center justify-center bg-slate-950 text-white"
      >
        Loading QA Harness...
      </div>
    );
  }

  if (screen !== 'game') {
    return (
      <div
        data-qa-marker={QA_HARNESS_BUNDLE_MARKER}
        data-qa-scenario={scenario}
        data-qa-screen={screen}
        className="flex h-[100dvh] flex-col items-center justify-center gap-4 bg-slate-950 text-white"
      >
        <p data-testid="qa-harness-home" className="text-lg font-semibold">
          {`qa.harnessHome screen=${screen}`}
        </p>
        <button
          type="button"
          data-testid={
            scenario === 'training-basic' || scenario === 'training-progression'
              ? 'qa-relaunch-training'
              : 'qa-relaunch-defense'
          }
          onClick={handleRelaunch}
          className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          {scenario === 'training-basic' || scenario === 'training-progression'
            ? 'トレーニング開始'
            : 'ディフェンス開始'}
        </button>
      </div>
    );
  }

  const isTrainingScenario = scenario === 'training-basic' || scenario === 'training-progression';
  const trainingRow = scenario === 'training-progression'
    ? QA_TRAINING_PROGRESSION_ROW
    : QA_TRAINING_CHORD_ROW;

  return (
    <div data-qa-marker={QA_HARNESS_BUNDLE_MARKER} data-qa-scenario={scenario} data-qa-screen={screen}>
      {isTrainingScenario ? (
        <TrainingGameScreen
          training={trainingRow}
          practiceMode={practiceMode}
          onFinished={handleTrainingFinished}
          onApplyPracticeModeAndRestart={handleApplyPracticeMode}
          onExit={handleExitToHome}
          qaHookRef={trainingHookRef}
          onQaMount={handleQaMount}
          renderResult={({
            score,
            practiceMode: resultPracticeMode,
            weakItems,
            answerLogsPayload,
            onRetry,
            onStartWeakReview,
          }) => (
            <TrainingResult
              trainingTitle={trainingRow.titleJa}
              trainingId={trainingRow.id}
              trainingKind={trainingRow.kind}
              score={score}
              practiceMode={resultPracticeMode}
              weakItems={weakItems}
              answerLogsPayload={answerLogsPayload}
              onStartWeakReview={onStartWeakReview}
              onRetry={onRetry}
              onRanking={handleOpenRanking}
              onExit={handleExitToHome}
            />
          )}
        />
      ) : (
        <DefenseGameScreen
          stage={
            scenario === 'defense-shared-progression'
              ? QA_DEFENSE_SHARED_PROGRESSION_STAGE
              : scenario === 'defense-weak'
                ? QA_DEFENSE_MULTI_PHRASE_STAGE
                : QA_DEFENSE_SIMPLE_STAGE
          }
          difficulty={QA_DEFENSE_DIFFICULTY}
          practiceMode={practiceMode}
          onExit={handleExitToHome}
          onRetry={handleDefenseRetry}
          onApplyPracticeModeAndRestart={handleApplyPracticeMode}
          onClear={handleDefenseClear}
          playMapNodeId={scenario === 'defense-tier' ? 'qa-node-1' : undefined}
          useCallResponseTierRecording={scenario === 'defense-tier'}
          qaHookRef={defenseHookRef}
          onQaMount={handleQaMount}
        />
      )}
    </div>
  );
};

export default QaHarness;
