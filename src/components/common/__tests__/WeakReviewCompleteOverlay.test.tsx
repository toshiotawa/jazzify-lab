import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { WeakReviewCompleteOverlay } from '@/components/common/WeakReviewCompleteOverlay';

describe('WeakReviewCompleteOverlay', () => {
  it('renders only Two buttons (もう一度 / 復習終了) in Japanese and invokes handlers', () => {
    const onRetry = vi.fn();
    const onFinish = vi.fn();

    render(
      <WeakReviewCompleteOverlay
        subtitle="メジャートライアド"
        summaryText="3件の苦手な問題を復習しました"
        isEnglishCopy={false}
        onRetry={onRetry}
        onFinish={onFinish}
      />,
    );

    expect(screen.getByText('復習完了！')).toBeInTheDocument();
    expect(screen.getByText('メジャートライアド')).toBeInTheDocument();
    expect(screen.getByText('3件の苦手な問題を復習しました')).toBeInTheDocument();

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(2);
    expect(buttons.map((btn) => btn.textContent)).toEqual(['もう一度', '復習終了']);

    fireEvent.click(buttons[0]!);
    fireEvent.click(buttons[1]!);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('switches copy when isEnglishCopy is true', () => {
    render(
      <WeakReviewCompleteOverlay
        subtitle="Major Triads"
        summaryText="Reviewed 2 weak items"
        isEnglishCopy
        onRetry={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    expect(screen.getByText('Review Complete!')).toBeInTheDocument();
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((btn) => btn.textContent)).toEqual(['One more time', 'Finish review']);
  });
});
