import {
  coachingAdjacentDays,
  coachingBlockAllReleasedStepsCompleted,
  coachingDayAccessState,
  coachingDefaultFocusDayId,
  coachingSelectNextPracticeAction,
  coachingSlideStatus,
  resolveCoachingDayCompletionStatus,
  resolveCoachingTaskCompletionStatus,
  resolveCoachingUserTimezone,
} from '@/utils/coachingProgression';

describe('coachingDayAccessState', () => {
  const days = [
    { id: 'd1', dayNumber: 1, scheduledDate: '2026-01-01', isCompleted: true },
    { id: 'd2', dayNumber: 2, scheduledDate: '2026-01-02', isCompleted: false },
    { id: 'd3', dayNumber: 3, scheduledDate: '2026-01-10', isCompleted: false },
  ];

  it('marks completed days as completed', () => {
    expect(coachingDayAccessState(days[0], days, '2026-01-05')).toBe('completed');
  });

  it('locks a future step even when the database marks it completed', () => {
    const futureDone = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-01-05', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-01-06', isCompleted: true },
    ];
    expect(coachingDayAccessState(futureDone[1], futureDone, '2026-01-05')).toBe('locked');
  });

  it('unlocks the next step after the previous is completed (even partially) and date has arrived', () => {
    const withPartialPrev = [
      {
        id: 'd1',
        dayNumber: 1,
        scheduledDate: '2026-01-01',
        isCompleted: true,
        completionStatus: 'partial' as const,
      },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-01-02', isCompleted: false },
    ];
    expect(coachingDayAccessState(withPartialPrev[1], withPartialPrev, '2026-01-05')).toBe(
      'available',
    );
  });

  it('keeps the next step locked when its release date has not arrived yet', () => {
    const clearedToday = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-01-05', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-01-06', isCompleted: false },
    ];
    expect(coachingDayAccessState(clearedToday[1], clearedToday, '2026-01-05')).toBe('locked');
  });

  it('locks future scheduled steps even when previous is incomplete', () => {
    const early = [
      { id: 'a', dayNumber: 1, scheduledDate: '2026-01-01', isCompleted: false },
      { id: 'b', dayNumber: 2, scheduledDate: '2026-01-20', isCompleted: false },
    ];
    expect(coachingDayAccessState(early[1], early, '2026-01-05')).toBe('locked');
  });
});

describe('completion status resolution (full ○ / partial △ / incomplete)', () => {
  it('distinguishes full, partial, and legacy force-cleared steps without losing progress', () => {
    expect(
      resolveCoachingDayCompletionStatus({ isCompleted: false, completionStatus: 'incomplete' }),
    ).toBe('incomplete');
    expect(
      resolveCoachingDayCompletionStatus({ isCompleted: true, completionStatus: 'full' }),
    ).toBe('full');
    expect(
      resolveCoachingDayCompletionStatus({ isCompleted: true, completionStatus: 'partial' }),
    ).toBe('partial');
    // Legacy compatibility: clear_source = 'play' or null -> full, 'force' -> partial
    expect(resolveCoachingDayCompletionStatus({ isCompleted: true, clearSource: 'play' })).toBe(
      'full',
    );
    expect(resolveCoachingDayCompletionStatus({ isCompleted: true, clearSource: null })).toBe(
      'full',
    );
    expect(resolveCoachingDayCompletionStatus({ isCompleted: true, clearSource: 'force' })).toBe(
      'partial',
    );
  });

  it('resolves task completion status for play vs skip/partial/force', () => {
    expect(resolveCoachingTaskCompletionStatus({ is_completed: false, clear_source: null })).toBe(
      'incomplete',
    );
    expect(resolveCoachingTaskCompletionStatus({ is_completed: true, clear_source: 'play' })).toBe(
      'full',
    );
    expect(resolveCoachingTaskCompletionStatus({ is_completed: true, clear_source: null })).toBe(
      'full',
    );
    expect(resolveCoachingTaskCompletionStatus({ is_completed: true, clear_source: 'skip' })).toBe(
      'partial',
    );
    expect(
      resolveCoachingTaskCompletionStatus({ is_completed: true, clear_source: 'partial' }),
    ).toBe('partial');
    expect(resolveCoachingTaskCompletionStatus({ is_completed: true, clear_source: 'force' })).toBe(
      'partial',
    );
  });
});

describe('coachingDefaultFocusDayId', () => {
  it('opens the first incomplete released step', () => {
    const days = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-01-01', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-01-02', isCompleted: false },
      { id: 'd3', dayNumber: 3, scheduledDate: '2026-01-03', isCompleted: false },
    ];
    expect(coachingDefaultFocusDayId(days, '2026-01-05')).toBe('d2');
  });

  it('stays on the latest completed step when the next step is still unreleased', () => {
    const days = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-12-03', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-12-04', isCompleted: true },
      { id: 'd3', dayNumber: 3, scheduledDate: '2026-12-05', isCompleted: false },
    ];
    expect(coachingDefaultFocusDayId(days, '2026-12-04')).toBe('d2');
  });

  it('stays on the last step when the block is fully completed', () => {
    const days = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-12-01', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-12-02', isCompleted: true },
    ];
    expect(coachingDefaultFocusDayId(days, '2026-12-04')).toBe('d2');
  });
});

describe('review display & automatic next practice selection', () => {
  it('prioritizes an available incomplete step over review', () => {
    const days = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-12-01', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-12-02', isCompleted: false },
      { id: 'd3', dayNumber: 3, scheduledDate: '2026-12-05', isCompleted: false },
    ];
    expect(coachingBlockAllReleasedStepsCompleted(days, '2026-12-04')).toBe(false);
    expect(coachingSelectNextPracticeAction(days, '2026-12-04')).toEqual({
      kind: 'step',
      dayId: 'd2',
      dayNumber: 2,
    });
  });

  it('shows review and selects review automatically when all released steps are completed (including partial △)', () => {
    const days = [
      {
        id: 'd1',
        dayNumber: 1,
        scheduledDate: '2026-12-01',
        isCompleted: true,
        completionStatus: 'full' as const,
      },
      {
        id: 'd2',
        dayNumber: 2,
        scheduledDate: '2026-12-02',
        isCompleted: true,
        completionStatus: 'partial' as const,
      },
      { id: 'd3', dayNumber: 3, scheduledDate: '2026-12-05', isCompleted: false },
    ];
    expect(coachingBlockAllReleasedStepsCompleted(days, '2026-12-04')).toBe(true);
    expect(coachingSelectNextPracticeAction(days, '2026-12-04')).toEqual({ kind: 'review' });
  });

  it('shows review when all steps in the block are completed', () => {
    const days = Array.from({ length: 14 }, (_, idx) => ({
      id: `d${idx + 1}`,
      dayNumber: idx + 1,
      scheduledDate: `2026-12-${String(idx + 1).padStart(2, '0')}`,
      isCompleted: true,
      completionStatus: 'full' as const,
    }));
    expect(coachingBlockAllReleasedStepsCompleted(days, '2026-12-20')).toBe(true);
    expect(coachingSelectNextPracticeAction(days, '2026-12-20')).toEqual({ kind: 'review' });
  });
});

describe('coachingSlideStatus', () => {
  const slides = Array.from({ length: 6 }, (_, index) => ({
    slideId: 's' + (index + 1), orderIndex: index + 1, isCleared: false,
  }));

  it('opens lessons 1–5 with no grant or prior clears but not lesson 6', () => {
    expect(slides.map((slide) => coachingSlideStatus(slide, slides, 0)))
      .toEqual(['unlocked', 'unlocked', 'unlocked', 'unlocked', 'unlocked', 'locked']);
  });

  it('uses published lesson numbers, not positions, in a sparse course', () => {
    const sparse = [slides[0], slides[4], slides[5]];
    expect(sparse.map((slide) => coachingSlideStatus(slide, sparse, 0)))
      .toEqual(['unlocked', 'unlocked', 'locked']);
  });

  it('preserves legacy gating when default unlock is disabled for a restricted course', () => {
    expect(coachingSlideStatus(slides[1], slides, 0, { allowsDefaultUnlock: false })).toBe('locked');
    expect(coachingSlideStatus(slides[5], slides, 0, { isAdmin: true })).toBe('unlocked');
  });

  it('requires the existing grant and prior clears for lesson 6', () => {
    expect(coachingSlideStatus(slides[5], slides, 6)).toBe('locked');
    const priorCleared = slides.map((slide) => ({ ...slide, isCleared: slide.orderIndex < 6 }));
    expect(coachingSlideStatus(priorCleared[5], priorCleared, 5)).toBe('locked');
    expect(coachingSlideStatus(priorCleared[5], priorCleared, 6)).toBe('unlocked');
  });

  it('returns partial for partially cleared slides and still unlocks the next slide', () => {
    const partialFirst = [
      { slideId: 's1', orderIndex: 1, isCleared: true, completionStatus: 'partial' as const },
      { slideId: 's2', orderIndex: 2, isCleared: false },
    ];
    expect(coachingSlideStatus(partialFirst[0], partialFirst, 5)).toBe('partial');
    expect(coachingSlideStatus(partialFirst[1], partialFirst, 5)).toBe('unlocked');
  });

  it('returns cleared (○) once upgraded to full', () => {
    const fullFirst = [
      { slideId: 's1', orderIndex: 1, isCleared: true, completionStatus: 'full' as const },
      { slideId: 's2', orderIndex: 2, isCleared: false },
    ];
    expect(coachingSlideStatus(fullFirst[0], fullFirst, 5)).toBe('cleared');
  });

  it('keeps slide #50 locked in slide tab when #49 is uncleared, but allows review once cleared', () => {
    const uncleared50 = [
      { slideId: 's1', orderIndex: 1, isCleared: false },
      { slideId: 's49', orderIndex: 49, isCleared: false },
      { slideId: 's50', orderIndex: 50, isCleared: false, isDirectlyUnlocked: true },
    ];
    expect(coachingSlideStatus(uncleared50[2], uncleared50, 0)).toBe('locked');

    const cleared50 = [
      { slideId: 's1', orderIndex: 1, isCleared: false },
      { slideId: 's49', orderIndex: 49, isCleared: false },
      { slideId: 's50', orderIndex: 50, isCleared: true, isDirectlyUnlocked: true },
    ];
    expect(coachingSlideStatus(cleared50[2], cleared50, 0)).toBe('cleared');
    expect(coachingSlideStatus(cleared50[1], cleared50, 0)).toBe('locked');
  });

  it('unlocks onboarding questionnaire slide by default', () => {
    const onboarding = [
      { slideId: 'q1', orderIndex: 1, isCleared: false, isOnboardingDefault: true },
    ];
    expect(coachingSlideStatus(onboarding[0], onboarding, 0, { allowsDefaultUnlock: false })).toBe('unlocked');
  });
});

describe('coachingAdjacentDays', () => {
  it('allows moving to past steps and blocks unreleased steps', () => {
    const entries = [
      { id: 'd1', cycleId: 'c1', cycleNumber: 1, dayNumber: 1, scheduledDate: '2026-12-03', isCompleted: true },
      { id: 'd2', cycleId: 'c1', cycleNumber: 1, dayNumber: 2, scheduledDate: '2026-12-04', isCompleted: true },
      { id: 'd3', cycleId: 'c1', cycleNumber: 1, dayNumber: 3, scheduledDate: '2026-12-05', isCompleted: false },
    ];
    const adj = coachingAdjacentDays(entries, 'd2', '2026-12-04');
    expect(adj.prev).toEqual({ id: 'd1', dayNumber: 1, scheduledDate: '2026-12-03', locked: false });
    expect(adj.next).toEqual({ id: 'd3', dayNumber: 3, scheduledDate: '2026-12-05', locked: true });
  });

  it('allows moving to next unlocked step when date has arrived', () => {
    const entries = [
      { id: 'd1', cycleId: 'c1', cycleNumber: 1, dayNumber: 1, scheduledDate: '2026-12-03', isCompleted: true },
      { id: 'd2', cycleId: 'c1', cycleNumber: 1, dayNumber: 2, scheduledDate: '2026-12-04', isCompleted: false },
    ];
    const adj = coachingAdjacentDays(entries, 'd1', '2026-12-05');
    expect(adj.prev).toBeNull();
    expect(adj.next).toEqual({ id: 'd2', dayNumber: 2, scheduledDate: '2026-12-04', locked: false });
  });
});

describe('resolveCoachingUserTimezone', () => {
  it('prefers explicit profile timezone', () => {
    expect(resolveCoachingUserTimezone({ timezone: 'America/Los_Angeles', country: 'JP' })).toBe(
      'America/Los_Angeles',
    );
  });
});
