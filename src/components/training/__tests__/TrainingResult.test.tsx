import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

import { TrainingResult } from '@/components/training/TrainingResult';
import type {
  TrainingAnswerLogPayload,
  TrainingWeakSummaryItem,
} from '@/game/training/trainingWeakItems';

const mockUpsertTrainingScore = vi.fn();
const mockFetchMyTrainingSummary = vi.fn();
const mockIsCoachingGameplayContext = vi.fn(() => false);
const mockReportCoachingTaskClearIfNeeded = vi.fn();
const mockReportCoachingTaskAttemptIfNeeded = vi.fn();

vi.mock('@/platform/supabaseTraining', () => ({
  upsertTrainingScore: (...args: unknown[]) => mockUpsertTrainingScore(...args),
  fetchMyTrainingSummary: (...args: unknown[]) => mockFetchMyTrainingSummary(...args),
}));

vi.mock('@/utils/coachingTaskClearBridge', () => ({
  isCoachingGameplayContextAt: () => mockIsCoachingGameplayContext(),
  reportCoachingTaskClearForLocation: (_location: unknown, ...args: unknown[]) => (
    mockReportCoachingTaskClearIfNeeded(...args)
  ),
  reportCoachingTaskAttemptForLocation: (_location: unknown, ...args: unknown[]) => (
    mockReportCoachingTaskAttemptIfNeeded(...args)
  ),
}));

vi.mock('@/stores/authStore', () => ({
  useAuthStore: (selector: (state: { profile: { nickname: string } | null }) => unknown) => (
    selector({ profile: { nickname: 'QA Player' } })
  ),
}));

describe('TrainingResult', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps saved state when post-save summary fetch fails', async () => {
    mockUpsertTrainingScore.mockResolvedValue({
      bestScore: 5,
      bestRank: 'A',
      isNewBest: true,
    });
    mockFetchMyTrainingSummary.mockRejectedValue(new Error('network error'));

    const { rerender } = render(
      <TrainingResult
        trainingTitle="テストトレーニング"
        trainingId="training-1"
        trainingKind="chord"
        score={5}
        practiceMode={false}
        onRetry={vi.fn()}
        onRanking={vi.fn()}
        onExit={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('スコアを保存しました')).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(mockFetchMyTrainingSummary).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByText('スコアを保存しました')).toBeInTheDocument();
    expect(mockUpsertTrainingScore).toHaveBeenCalledTimes(1);

    rerender(
      <TrainingResult
        trainingTitle="テストトレーニング"
        trainingId="training-1"
        trainingKind="chord"
        score={5}
        practiceMode={false}
        onRetry={vi.fn()}
        onRanking={vi.fn()}
        onExit={vi.fn()}
      />,
    );

    expect(mockUpsertTrainingScore).toHaveBeenCalledTimes(1);
  });

  it('resets saved state when upsertTrainingScore itself fails', async () => {
    mockUpsertTrainingScore.mockRejectedValueOnce(new Error('save failed'));

    render(
      <TrainingResult
        trainingTitle="テストトレーニング"
        trainingId="training-1"
        trainingKind="chord"
        score={5}
        practiceMode={false}
        onRetry={vi.fn()}
        onRanking={vi.fn()}
        onExit={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(mockUpsertTrainingScore).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByText('保存中…')).toBeInTheDocument();
    expect(screen.queryByText('スコアを保存しました')).not.toBeInTheDocument();
  });

  it('reports condition_failed once without calling clear when coaching goal set is incomplete', async () => {
    mockIsCoachingGameplayContext.mockReturnValue(true);
    mockUpsertTrainingScore.mockResolvedValue({
      bestScore: 5,
      bestRank: 'B',
      isNewBest: true,
    });
    mockFetchMyTrainingSummary.mockResolvedValue([
      { trainingId: 'training-1', bestScore: 5, bestRank: 'B', rankPosition: 1 },
      { trainingId: 'training-2', bestScore: 1, bestRank: 'D', rankPosition: 10 },
    ]);
    mockReportCoachingTaskAttemptIfNeeded.mockResolvedValue(true);

    render(
      <TrainingResult
        trainingTitle="テストトレーニング"
        trainingId="training-1"
        trainingKind="chord"
        score={5}
        practiceMode={false}
        coachingGoalSet={{
          id: 'goal-set-1',
          titleJa: '目標1',
          titleEn: 'Goal 1',
          orderIndex: 1,
          items: [
            { id: 'item-1', trainingId: 'training-1', targetRank: 'B', orderIndex: 1 },
            { id: 'item-2', trainingId: 'training-2', targetRank: 'A', orderIndex: 2 },
          ],
        }}
        onRetry={vi.fn()}
        onRanking={vi.fn()}
        onExit={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(mockReportCoachingTaskAttemptIfNeeded).toHaveBeenCalledTimes(1);
    });
    expect(mockReportCoachingTaskAttemptIfNeeded).toHaveBeenCalledWith({
      outcome: 'condition_failed',
      taskType: 'training_goal_set',
      achievedRank: 'F',
      score: 5,
      metrics: {
        goal_set_id: 'goal-set-1',
        training_id: 'training-1',
        score: 5,
        rank: 'F',
        cleared_count: 1,
        total_count: 2,
      },
    });
    expect(mockReportCoachingTaskClearIfNeeded).not.toHaveBeenCalled();
  });

  it('calls only clear RPC and not attempt RPC when coaching goal set is complete', async () => {
    mockIsCoachingGameplayContext.mockReturnValue(true);
    mockUpsertTrainingScore.mockResolvedValue({
      bestScore: 5,
      bestRank: 'S',
      isNewBest: true,
    });
    mockFetchMyTrainingSummary.mockResolvedValue([
      { trainingId: 'training-1', bestScore: 5, bestRank: 'S', rankPosition: 1 },
    ]);
    mockReportCoachingTaskClearIfNeeded.mockResolvedValue(true);

    render(
      <TrainingResult
        trainingTitle="テストトレーニング"
        trainingId="training-1"
        trainingKind="chord"
        score={5}
        practiceMode={false}
        coachingGoalSet={{
          id: 'goal-set-1',
          titleJa: '目標1',
          titleEn: 'Goal 1',
          orderIndex: 1,
          items: [
            { id: 'item-1', trainingId: 'training-1', targetRank: 'B', orderIndex: 1 },
          ],
        }}
        onRetry={vi.fn()}
        onRanking={vi.fn()}
        onExit={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(mockReportCoachingTaskClearIfNeeded).toHaveBeenCalledWith(
        'S',
        expect.objectContaining({ playId: expect.any(String) }),
      );
    });
    expect(mockReportCoachingTaskAttemptIfNeeded).not.toHaveBeenCalled();
  });

  it('calls neither clear nor attempt RPC in practiceMode', async () => {
    mockIsCoachingGameplayContext.mockReturnValue(true);

    render(
      <TrainingResult
        trainingTitle="テストトレーニング"
        trainingId="training-1"
        trainingKind="chord"
        score={5}
        practiceMode
        coachingGoalSet={{
          id: 'goal-set-1',
          titleJa: '目標1',
          titleEn: 'Goal 1',
          orderIndex: 1,
          items: [
            { id: 'item-1', trainingId: 'training-1', targetRank: 'B', orderIndex: 1 },
          ],
        }}
        onRetry={vi.fn()}
        onRanking={vi.fn()}
        onExit={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(mockUpsertTrainingScore).not.toHaveBeenCalled();
    });
    expect(mockReportCoachingTaskClearIfNeeded).not.toHaveBeenCalled();
    expect(mockReportCoachingTaskAttemptIfNeeded).not.toHaveBeenCalled();
  });

  it('renders weak items sorted list, passes answerLogsPayload, and triggers weak review', async () => {
    mockUpsertTrainingScore.mockResolvedValue({
      bestScore: 5,
      bestRank: 'A',
      isNewBest: true,
    });
    mockFetchMyTrainingSummary.mockResolvedValue([]);

    const weakItems: TrainingWeakSummaryItem[] = [
      {
        id: 'q1',
        label: 'GM7',
        durationMs: 5400,
        timedOut: true,
        unitIndex: null,
        questions: [],
      },
      {
        id: 'q2',
        label: 'FM7',
        durationMs: 4200,
        timedOut: false,
        unitIndex: null,
        questions: [],
      },
    ];
    const answerLogsPayload: TrainingAnswerLogPayload[] = [
      {
        q: 'q1',
        label: 'GM7',
        ms: 5400,
        completed: false,
        unit_index: null,
        key_fifths: null,
        key_label: null,
      },
    ];
    const onStartWeakReview = vi.fn();

    render(
      <TrainingResult
        trainingTitle="テストトレーニング"
        trainingId="training-1"
        trainingKind="chord"
        score={5}
        practiceMode={false}
        weakItems={weakItems}
        answerLogsPayload={answerLogsPayload}
        onStartWeakReview={onStartWeakReview}
        onRetry={vi.fn()}
        onRanking={vi.fn()}
        onExit={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(mockUpsertTrainingScore).toHaveBeenCalledWith('training-1', 5, answerLogsPayload);
    });

    expect(screen.getByText('苦手な問題（3.1秒以上）')).toBeInTheDocument();
    expect(screen.getByText('GM7')).toBeInTheDocument();
    expect(screen.getByText('5.4秒')).toBeInTheDocument();
    expect(screen.getByText('(時間切れ)')).toBeInTheDocument();
    expect(screen.getByText('FM7')).toBeInTheDocument();
    expect(screen.getByText('4.2秒')).toBeInTheDocument();

    const weakReplayBtn = screen.getByRole('button', { name: '苦手な問題だけ再プレイ（2件）' });
    fireEvent.click(weakReplayBtn);
    expect(onStartWeakReview).toHaveBeenCalledTimes(1);
  });

  it('hides weak section and replay button when practiceMode is true or weakItems is empty', () => {
    render(
      <TrainingResult
        trainingTitle="テストトレーニング"
        trainingId="training-1"
        trainingKind="chord"
        score={5}
        practiceMode
        weakItems={[
          {
            id: 'q1',
            label: 'GM7',
            durationMs: 5400,
            timedOut: true,
            unitIndex: null,
            questions: [],
          },
        ]}
        onStartWeakReview={vi.fn()}
        onRetry={vi.fn()}
        onRanking={vi.fn()}
        onExit={vi.fn()}
      />,
    );

    expect(screen.queryByTestId('training-weak-items')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /苦手な問題だけ再プレイ/ })).not.toBeInTheDocument();
  });
});
