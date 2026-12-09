import { render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

import { TrainingResult } from '@/components/training/TrainingResult';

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
});
