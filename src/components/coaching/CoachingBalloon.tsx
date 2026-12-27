import React, { useRef } from 'react';
import BalloonPlayer from '@/components/training/BalloonPlayer';
import type { BalloonConfig } from '@/platform/balloonLongTone';
import {
  createCoachingPlayId,
  reportCoachingTaskAttemptForLocation,
  reportCoachingTaskClearForLocation,
} from '@/utils/coachingTaskClearBridge';

export interface BalloonAssignment {
  config: BalloonConfig;
  query: string;
  review: boolean;
}

interface Props {
  assignment: BalloonAssignment;
  onClose: () => void;
  onCleared: () => Promise<void>;
  onError: () => void;
}

export function CoachingBalloon({ assignment, onClose, onCleared, onError }: Props) {
  // A retry after success must not advance the next item in a review queue.
  const submitted = useRef(false);
  const playId = useRef<string | null>(null);
  const onResult = async (score: number): Promise<void> => {
    if (submitted.current) return;
    const location = { search: assignment.query, hash: '' };
    const cleared = score > 0;
    submitted.current = cleared;
    await reportCoachingTaskAttemptForLocation(location, {
      taskType: 'training', outcome: cleared ? 'cleared' : 'condition_failed',
      score, metrics: { miniGame: 'balloon_long_tone' },
    });
    if (!cleared) return;
    try {
      playId.current ??= createCoachingPlayId();
      const ok = await reportCoachingTaskClearForLocation(location, 'done', { playId: playId.current });
      if (!ok) throw new Error('Could not record balloon progress');
    } catch {
      submitted.current = false;
      onError();
      return;
    }
    await onCleared().catch(onError);
  };

  return (
    <BalloonPlayer
      config={assignment.config}
      mode="challenge"
      onResult={score => void onResult(score)}
      onClose={onClose}
    />
  );
}
