import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { vi } from 'vitest';

import { TrainingResult } from '@/components/training/TrainingResult';
import type { TrainingGoalSet, TrainingScoreSummary } from '@/game/training/trainingTypes';

/**
 * 再検証レポート（2026-12-12）優先1:
 * スコア保存後、成績一覧の取得が保留中に結果画面を閉じても、
 * コーチング目標セットの達成（クリア）/未達（condition_failed）が 1 プレイにつき 1 回だけ記録されること。
 * 実際の TrainingResult と実際の coachingTaskClearBridge を使い、Supabase 呼び出しだけを模擬する。
 */

const mockUpsertTrainingScore = vi.fn();
const mockFetchMyTrainingSummary = vi.fn();
const mockRecordCoachingDayTaskClear = vi.fn();
const mockRecordCoachingSlideEmbeddedTaskClear = vi.fn();
const mockRecordCoachingTaskAttempt = vi.fn();
const mockAdvanceCoachingReviewItem = vi.fn();
const mockRecordCoachingGoalSetLessonClear = vi.fn();

vi.mock('@/platform/supabaseTraining', () => ({
  upsertTrainingScore: (...args: unknown[]) => mockUpsertTrainingScore(...args),
  fetchMyTrainingSummary: (...args: unknown[]) => mockFetchMyTrainingSummary(...args),
}));

vi.mock('@/platform/supabaseCoachingHub', () => ({
  advanceCoachingReviewItem: (...args: unknown[]) => mockAdvanceCoachingReviewItem(...args),
  recordCoachingDayTaskClear: (...args: unknown[]) => mockRecordCoachingDayTaskClear(...args),
  recordCoachingSlideEmbeddedTaskClear: (...args: unknown[]) => mockRecordCoachingSlideEmbeddedTaskClear(...args),
  recordCoachingTaskAttempt: (...args: unknown[]) => mockRecordCoachingTaskAttempt(...args),
}));

vi.mock('@/platform/supabaseLessonRequirements', () => ({
  recordCoachingGoalSetLessonClear: (...args: unknown[]) => mockRecordCoachingGoalSetLessonClear(...args),
}));

vi.mock('@/stores/authStore', () => ({
  useAuthStore: (selector: (state: { profile: { nickname: string } | null }) => unknown) => (
    selector({ profile: { nickname: 'QA Player' } })
  ),
}));

const GOAL_SET: TrainingGoalSet = {
  id: 'goal-set-1',
  slug: 'goal-set-1',
  titleJa: '目標1',
  titleEn: 'Goal 1',
  descriptionJa: '',
  descriptionEn: '',
  targetInstrument: 'all',
  targetLevel: 'beginner',
  sortOrder: 1,
  isActive: true,
  items: [
    { trainingId: 'training-1', targetRank: 'B', sortOrder: 1 },
    { trainingId: 'training-2', targetRank: 'B', sortOrder: 2 },
  ],
};

const SUMMARY_GOAL_MET: TrainingScoreSummary[] = [
  { trainingId: 'training-1', bestScore: 30, bestRank: 'S', rankPosition: 1 },
  { trainingId: 'training-2', bestScore: 30, bestRank: 'A', rankPosition: 2 },
];

const SUMMARY_GOAL_NOT_MET: TrainingScoreSummary[] = [
  { trainingId: 'training-1', bestScore: 30, bestRank: 'S', rankPosition: 1 },
  { trainingId: 'training-2', bestScore: 1, bestRank: 'F', rankPosition: 9 },
];

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
}

const createDeferred = <T,>(): Deferred<T> => {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

type CloseAction = 'wait' | 'retry' | 'exit' | 'weakReview';

/** 結果画面の親。ボタンで結果画面をアンマウントし、終了時は実アプリ同様に hash をコーチングへ戻す。 */
const ResultHost = ({ onClosed }: { readonly onClosed: (action: CloseAction) => void }) => {
  const [open, setOpen] = useState(true);
  if (!open) {
    return <p>closed</p>;
  }
  return (
    <TrainingResult
      trainingTitle="テストトレーニング"
      trainingId="training-1"
      trainingKind="chord"
      score={30}
      practiceMode={false}
      coachingGoalSet={GOAL_SET}
      weakItems={[
        { id: 'q1', label: 'GM7', durationMs: 5400, timedOut: true, unitIndex: null, questions: [] },
      ]}
      onStartWeakReview={() => {
        setOpen(false);
        onClosed('weakReview');
      }}
      onRetry={() => {
        setOpen(false);
        onClosed('retry');
      }}
      onRanking={vi.fn()}
      onExit={() => {
        window.location.hash = '#coaching';
        setOpen(false);
        onClosed('exit');
      }}
    />
  );
};

const flushAsync = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
};

const runScenario = async (goalMet: boolean, action: CloseAction, hash: string): Promise<void> => {
  window.location.hash = hash;
  const summaryDeferred = createDeferred<TrainingScoreSummary[]>();
  mockUpsertTrainingScore.mockResolvedValue({ bestScore: 30, bestRank: 'S', isNewBest: true });
  mockFetchMyTrainingSummary.mockReturnValue(summaryDeferred.promise);
  mockRecordCoachingDayTaskClear.mockResolvedValue({ ok: true });
  mockRecordCoachingTaskAttempt.mockResolvedValue({ ok: true });
  mockAdvanceCoachingReviewItem.mockResolvedValue({ ok: true, upgradedStepNumbers: [], state: null });

  const closed = vi.fn();
  render(<ResultHost onClosed={closed} />);

  await waitFor(() => {
    expect(screen.getByText('スコアを保存しました')).toBeInTheDocument();
  });
  await waitFor(() => {
    expect(mockFetchMyTrainingSummary).toHaveBeenCalledTimes(1);
  });

  if (action === 'retry') {
    fireEvent.click(screen.getByRole('button', { name: '再挑戦' }));
  } else if (action === 'exit') {
    fireEvent.click(screen.getByRole('button', { name: '終了' }));
  } else if (action === 'weakReview') {
    fireEvent.click(screen.getByRole('button', { name: '苦手な問題だけ再プレイ（1件）' }));
  }
  if (action !== 'wait') {
    expect(closed).toHaveBeenCalledWith(action);
    expect(screen.getByText('closed')).toBeInTheDocument();
  }

  await act(async () => {
    summaryDeferred.resolve(goalMet ? SUMMARY_GOAL_MET : SUMMARY_GOAL_NOT_MET);
  });
  await flushAsync();
};

describe('TrainingResult coaching goal-set recording survives result dismissal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.location.hash = '';
  });

  afterEach(() => {
    window.location.hash = '';
  });

  const actions: readonly CloseAction[] = ['wait', 'retry', 'exit', 'weakReview'];

  for (const goalMet of [true, false]) {
    for (const action of actions) {
      it(`${goalMet ? 'goal met → clear' : 'goal not met → condition_failed'} is recorded exactly once (${action})`, async () => {
        await runScenario(goalMet, action, '#training?coachingTaskId=task-1&returnTo=coaching');

        expect(mockUpsertTrainingScore).toHaveBeenCalledTimes(1);
        await waitFor(() => {
          if (goalMet) {
            expect(mockRecordCoachingDayTaskClear).toHaveBeenCalledTimes(1);
          } else {
            expect(mockRecordCoachingTaskAttempt).toHaveBeenCalledTimes(1);
          }
        });
        if (goalMet) {
          expect(mockRecordCoachingDayTaskClear).toHaveBeenCalledWith('task-1', 'S');
          expect(mockRecordCoachingTaskAttempt).not.toHaveBeenCalled();
        } else {
          expect(mockRecordCoachingDayTaskClear).not.toHaveBeenCalled();
          expect(mockRecordCoachingTaskAttempt).toHaveBeenCalledWith(expect.objectContaining({
            scope: 'day_task',
            coachingTaskId: 'task-1',
            outcome: 'condition_failed',
            taskType: 'training_goal_set',
          }));
        }
        expect(mockAdvanceCoachingReviewItem).not.toHaveBeenCalled();
      });
    }
  }

  it('review item: exiting before the summary returns still advances once with a per-play id', async () => {
    await runScenario(true, 'exit', '#training?coachingReviewCycleId=cycle-1&coachingReviewItemKey=key-1');

    await waitFor(() => {
      expect(mockAdvanceCoachingReviewItem).toHaveBeenCalledTimes(1);
    });
    const call = mockAdvanceCoachingReviewItem.mock.calls[0] ?? [];
    expect(call.slice(0, 4)).toEqual(['cycle-1', 'key-1', 'clear', 'S']);
    expect(typeof call[4]).toBe('string');
    expect(String(call[4])).toMatch(/^[0-9a-f-]{20,}$/i);
    expect(mockRecordCoachingDayTaskClear).not.toHaveBeenCalled();
  });

  it('re-rendering the same play does not record twice', async () => {
    window.location.hash = '#training?coachingTaskId=task-1';
    mockUpsertTrainingScore.mockResolvedValue({ bestScore: 30, bestRank: 'S', isNewBest: true });
    mockFetchMyTrainingSummary.mockResolvedValue(SUMMARY_GOAL_MET);
    mockRecordCoachingDayTaskClear.mockResolvedValue({ ok: true });

    const props = {
      trainingTitle: 'テストトレーニング',
      trainingId: 'training-1',
      trainingKind: 'chord' as const,
      score: 30,
      practiceMode: false,
      onRetry: vi.fn(),
      onRanking: vi.fn(),
      onExit: vi.fn(),
    };
    const { rerender } = render(<TrainingResult {...props} coachingGoalSet={GOAL_SET} />);
    await waitFor(() => {
      expect(mockRecordCoachingDayTaskClear).toHaveBeenCalledTimes(1);
    });
    // 新しいオブジェクト参照の goalSet で再レンダーしても同一プレイとして扱う
    rerender(<TrainingResult {...props} coachingGoalSet={{ ...GOAL_SET }} />);
    await flushAsync();
    expect(mockUpsertTrainingScore).toHaveBeenCalledTimes(1);
    expect(mockRecordCoachingDayTaskClear).toHaveBeenCalledTimes(1);
  });
});
