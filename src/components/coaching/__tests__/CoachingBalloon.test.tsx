import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CoachingBalloon } from '../CoachingBalloon';
import { reportCoachingTaskAttemptForLocation, reportCoachingTaskClearForLocation } from '@/utils/coachingTaskClearBridge';

vi.mock('@/components/training/BalloonPlayer', () => ({
  default: ({ onResult }: { onResult: (score: number) => void }) => (
    <><button onClick={() => onResult(0)}>zero</button><button onClick={() => onResult(2)}>two</button></>
  ),
}));
vi.mock('@/utils/coachingTaskClearBridge', () => ({
  createCoachingPlayId: () => 'play-id',
  reportCoachingTaskAttemptForLocation: vi.fn().mockResolvedValue(true),
  reportCoachingTaskClearForLocation: vi.fn().mockResolvedValue(true),
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it.each(['coachingTaskId=abc', 'coachingReviewCycleId=cycle&coachingReviewItemKey=key'])(
  'records score, requires a completed balloon and cannot advance twice for %s', async query => {
    const onCleared = vi.fn().mockResolvedValue(undefined);
    const config = { notes: ['G5'], order: 'ordered', seconds: 60, octaves: true, transpose: 0 } as const;
    render(<CoachingBalloon
      assignment={{ query, review: query.includes('Review'), config: { ...config, notes: [...config.notes] } }}
      onClose={vi.fn()} onError={vi.fn()} onCleared={onCleared}
    />);
    fireEvent.click(screen.getByText('zero'));
    expect(reportCoachingTaskAttemptForLocation).toHaveBeenCalledWith(
      { search: query, hash: '' }, expect.objectContaining({ outcome: 'condition_failed', score: 0 }),
    );
    expect(reportCoachingTaskClearForLocation).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('two'));
    fireEvent.click(screen.getByText('two'));
    await waitFor(() => expect(onCleared).toHaveBeenCalledTimes(1));
    expect(reportCoachingTaskClearForLocation).toHaveBeenCalledTimes(1);
    expect(reportCoachingTaskClearForLocation).toHaveBeenCalledWith({ search: query, hash: '' }, 'done', { playId: 'play-id' });
  },
);
