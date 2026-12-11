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

vi.mock('@/platform/supabaseTraining', () => ({
  upsertTrainingScore: (...args: unknown[]) => mockUpsertTrainingScore(...args),
  fetchMyTrainingSummary: (...args: unknown[]) => mockFetchMyTrainingSummary(...args),
}));

vi.mock('@/utils/coachingTaskClearBridge', () => ({
  isCoachingGameplayContext: () => mockIsCoachingGameplayContext(),
  reportCoachingTaskClearIfNeeded: (...args: unknown[]) => mockReportCoachingTaskClearIfNeeded(...args),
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
