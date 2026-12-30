import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { DefenseNextStageLaunchModal } from '@/components/defense/DefenseNextStageLaunchModal';

describe('DefenseNextStageLaunchModal', () => {
  it('offers a single start and close', () => {
    const onStart = vi.fn();
    const onClose = vi.fn();

    render(
      <DefenseNextStageLaunchModal
        stageTitle="フレーズ II"
        isEnglishCopy={false}
        onStart={onStart}
        onClose={onClose}
      />,
    );

    expect(screen.getByText('フレーズ II')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '開始' }));
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
