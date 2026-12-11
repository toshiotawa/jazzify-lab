import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { DefenseResult } from '@/components/defense/DefenseResult';

vi.mock('@/platform/supabaseDefense', () => ({
  upsertDefenseStageClear: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/stores/authStore', () => ({
  useAuthStore: (selector: (state: { user: { id: string } | null }) => unknown) => (
    selector({ user: null })
  ),
}));

describe('DefenseResult', () => {
  it('shows Retry button on normal clear and invokes onRetry', () => {
    const onRetry = vi.fn();
    const onBack = vi.fn();

    render(
      <DefenseResult
        result="clear"
        stageId="stage-1"
        stageTitle="テストステージ"
        practiceMode={false}
        surviveSec={42}
        enemiesDefeated={8}
        starRank={3}
        skipStageClearPersist
        isEnglishCopy={false}
        onRetry={onRetry}
        onBack={onBack}
      />,
    );

    expect(screen.getByText('クリア！')).toBeInTheDocument();
    const retryBtn = screen.getByRole('button', { name: 'もう一度' });
    expect(retryBtn).toBeInTheDocument();
    fireEvent.click(retryBtn);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows English Retry button on normal clear when isEnglishCopy is true', () => {
    const onRetry = vi.fn();

    render(
      <DefenseResult
        result="clear"
        stageId="stage-1"
        stageTitle="Test Stage"
        practiceMode={true}
        surviveSec={30}
        enemiesDefeated={5}
        skipStageClearPersist
        isEnglishCopy
        onRetry={onRetry}
        onBack={vi.fn()}
      />,
    );

    const retryBtn = screen.getByRole('button', { name: 'Retry' });
    fireEvent.click(retryBtn);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows Retry button on gameover as well', () => {
    render(
      <DefenseResult
        result="gameover"
        stageId="stage-1"
        stageTitle="テストステージ"
        practiceMode={false}
        surviveSec={15}
        enemiesDefeated={2}
        skipStageClearPersist
        isEnglishCopy={false}
        onRetry={vi.fn()}
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByText('ゲームオーバー')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'もう一度' })).toBeInTheDocument();
  });

  it('shows weak phrases list and replay button on clear and gameover when weakPhrases is non-empty', () => {
    const onStartWeakReview = vi.fn();
    const weakPhrases = [
      { id: 'phrase:p3', phraseId: 'p3', phraseIndex: 2, label: 'Phrase 3', voicingKey: null, maxLoopsTaken: 5 },
      { id: 'phrase:p2', phraseId: 'p2', phraseIndex: 1, label: 'Phrase 2', voicingKey: null, maxLoopsTaken: 3 },
    ];

    const { unmount } = render(
      <DefenseResult
        result="clear"
        stageId="stage-1"
        stageTitle="テストステージ"
        practiceMode={false}
        surviveSec={42}
        enemiesDefeated={8}
        skipStageClearPersist
        isEnglishCopy={false}
        weakPhrases={weakPhrases}
        onStartWeakReview={onStartWeakReview}
        onRetry={vi.fn()}
        onBack={vi.fn()}
      />,
    );

    const list = screen.getByTestId('defense-weak-list');
    expect(list).toBeInTheDocument();
    expect(screen.getByText('苦手なフレーズ（3周以上）')).toBeInTheDocument();
    expect(screen.getByText('Phrase 3')).toBeInTheDocument();
    expect(screen.getByText('5周')).toBeInTheDocument();
    expect(screen.getByText('Phrase 2')).toBeInTheDocument();
    expect(screen.getByText('3周')).toBeInTheDocument();

    const replayBtn = screen.getByRole('button', { name: '苦手なフレーズだけ再プレイ（2件）' });
    fireEvent.click(replayBtn);
    expect(onStartWeakReview).toHaveBeenCalledTimes(1);
    unmount();

    render(
      <DefenseResult
        result="gameover"
        stageId="stage-1"
        stageTitle="Test Stage"
        practiceMode={false}
        surviveSec={20}
        enemiesDefeated={2}
        skipStageClearPersist
        isEnglishCopy
        weakPhrases={weakPhrases}
        onStartWeakReview={onStartWeakReview}
        onRetry={vi.fn()}
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByText('Weak phrases (3+ loops)')).toBeInTheDocument();
    expect(screen.getByText('5 loops')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Replay weak phrases (2)' })).toBeInTheDocument();
  });

  it('hides weak phrases list and replay button in practiceMode or when weakPhrases is empty', () => {
    const weakPhrases = [
      { id: 'phrase:p3', phraseId: 'p3', phraseIndex: 2, label: 'Phrase 3', voicingKey: null, maxLoopsTaken: 5 },
    ];

    const { rerender } = render(
      <DefenseResult
        result="clear"
        stageId="stage-1"
        stageTitle="テストステージ"
        practiceMode
        surviveSec={42}
        enemiesDefeated={8}
        skipStageClearPersist
        isEnglishCopy={false}
        weakPhrases={weakPhrases}
        onStartWeakReview={vi.fn()}
        onRetry={vi.fn()}
        onBack={vi.fn()}
      />,
    );

    expect(screen.queryByTestId('defense-weak-list')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /苦手なフレーズだけ再プレイ/ })).not.toBeInTheDocument();

    rerender(
      <DefenseResult
        result="clear"
        stageId="stage-1"
        stageTitle="テストステージ"
        practiceMode={false}
        surviveSec={42}
        enemiesDefeated={8}
        skipStageClearPersist
        isEnglishCopy={false}
        weakPhrases={[]}
        onStartWeakReview={vi.fn()}
        onRetry={vi.fn()}
        onBack={vi.fn()}
      />,
    );

    expect(screen.queryByTestId('defense-weak-list')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /苦手なフレーズだけ再プレイ/ })).not.toBeInTheDocument();
  });
});
