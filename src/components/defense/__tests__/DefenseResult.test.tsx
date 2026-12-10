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
});
