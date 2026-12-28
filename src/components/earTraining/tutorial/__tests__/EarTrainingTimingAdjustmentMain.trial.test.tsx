import React from 'react';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const io = vi.hoisted(() => ({
  persist: vi.fn(),
  navigateAppHash: vi.fn(),
  onQuestCompleted: null as null | (() => Promise<void>),
  onExit: null as null | (() => void),
}));

vi.mock('@/stores/authStore', () => ({
  useAuthStore: (selector: (state: { profile: { id: string } }) => unknown) =>
    selector({ profile: { id: 'user-1' } }),
}));

vi.mock('@/hooks/useNavigateAppHash', () => ({
  useNavigateAppHash: () => io.navigateAppHash,
}));

vi.mock('@/platform/coachingTrialProgress', () => ({
  persistCoachingTrialEvent: io.persist,
}));

vi.mock('@/platform/supabaseLessonRequirements', () => ({
  updateLessonRequirementProgress: vi.fn(),
}));

vi.mock('@/utils/analytics/assignmentStarts', () => ({
  recordAssignmentStartFireAndForget: vi.fn(),
}));

vi.mock('@/utils/MidiController', () => ({
  markAudioUserInteraction: vi.fn(),
}));

vi.mock('@/utils/earTrainingChordVoicingPhrasePlayer', () => ({
  unlockEarTrainingPhraseAudioContext: vi.fn(),
}));

vi.mock('@/components/survival/tutorial/tutorialAudioUnlock', () => ({
  unlockTutorialAudio: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/utils/appPaths', () => ({
  getAppRouteSearchParams: () => new URLSearchParams('entry=trial'),
}));

vi.mock('@/components/earTraining/tutorial/EarTrainingTimingAdjustmentExperience', () => ({
  EarTrainingTimingAdjustmentExperience: ({
    onQuestCompleted,
    onExit,
  }: {
    onQuestCompleted?: () => Promise<void>;
    onExit: () => void;
  }) => {
    io.onQuestCompleted = onQuestCompleted ?? null;
    io.onExit = onExit;
    return <div>trial-experience</div>;
  },
}));

import EarTrainingTimingAdjustmentMain from '@/components/earTraining/tutorial/EarTrainingTimingAdjustmentMain';
import { COACHING_TRIAL_RETURN_HASH } from '@/utils/earTrainingTimingAdjustmentLaunch';

describe('EarTrainingTimingAdjustmentMain trial completion', () => {
  beforeEach(() => {
    io.persist.mockReset();
    io.navigateAppHash.mockReset();
    io.onQuestCompleted = null;
    io.onExit = null;
  });

  afterEach(() => {
    cleanup();
  });

  it('records trial completion and returns to coaching', async () => {
    io.persist.mockResolvedValue({
      introSeenAt: '2026-12-28T00:00:00Z',
      completedAt: '2026-12-28T00:00:00Z',
    });

    render(<EarTrainingTimingAdjustmentMain />);
    expect(io.onQuestCompleted).not.toBeNull();
    await io.onQuestCompleted?.();
    io.onExit?.();

    await waitFor(() => {
      expect(io.persist).toHaveBeenCalledWith('user-1', 'completed');
      expect(io.navigateAppHash).toHaveBeenCalledWith(COACHING_TRIAL_RETURN_HASH);
    });
  });

  it('still returns to coaching when completion cannot be saved', async () => {
    io.persist.mockRejectedValue(new Error('offline'));

    render(<EarTrainingTimingAdjustmentMain />);
    await io.onQuestCompleted?.();
    io.onExit?.();

    await waitFor(() => {
      expect(io.navigateAppHash).toHaveBeenCalledWith(COACHING_TRIAL_RETURN_HASH);
    });
  });
});
