import {
  coachingAdjacentDays,
  coachingDayAccessState,
  coachingDefaultFocusDayId,
  coachingShowsRestUntilTomorrow,
  coachingSlideStatus,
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

  it('locks a future day even when the database marks it completed', () => {
    const futureDone = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-01-05', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-01-06', isCompleted: true },
    ];
    expect(coachingDayAccessState(futureDone[1], futureDone, '2026-01-05')).toBe('locked');
  });

  it('unlocks the next day after the previous is completed and date has arrived', () => {
    expect(coachingDayAccessState(days[1], days, '2026-01-05')).toBe('available');
  });

  it('keeps the next day locked after today is cleared', () => {
    const clearedToday = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-01-05', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-01-06', isCompleted: false },
    ];
    expect(coachingDayAccessState(clearedToday[1], clearedToday, '2026-01-05')).toBe('locked');
    expect(coachingShowsRestUntilTomorrow('2026-01-05', true, '2026-01-05')).toBe(true);
    expect(coachingShowsRestUntilTomorrow('2026-01-04', true, '2026-01-05')).toBe(false);
    expect(coachingShowsRestUntilTomorrow('2026-01-05', false, '2026-01-05')).toBe(false);
  });

  it('locks future scheduled days even when previous is incomplete', () => {
    const early = [
      { id: 'a', dayNumber: 1, scheduledDate: '2026-01-01', isCompleted: false },
      { id: 'b', dayNumber: 2, scheduledDate: '2026-01-20', isCompleted: false },
    ];
    expect(coachingDayAccessState(early[1], early, '2026-01-05')).toBe('locked');
  });
});

describe('coachingDefaultFocusDayId', () => {
  it('opens the first incomplete day, which is completed count plus one', () => {
    const days = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-01-01', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-01-02', isCompleted: false },
      { id: 'd3', dayNumber: 3, scheduledDate: '2026-01-03', isCompleted: false },
    ];
    expect(coachingDefaultFocusDayId(days, '2026-01-05')).toBe('d2');
  });

  it('stays on today when the next lesson is still in the future', () => {
    const days = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-12-03', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-12-04', isCompleted: true },
      { id: 'd3', dayNumber: 3, scheduledDate: '2026-12-05', isCompleted: false },
    ];
    expect(coachingDefaultFocusDayId(days, '2026-12-04')).toBe('d2');
  });

  it('opens the incomplete day whose date has already arrived', () => {
    const days = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-12-03', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-12-04', isCompleted: false },
      { id: 'd3', dayNumber: 3, scheduledDate: '2026-12-05', isCompleted: false },
    ];
    expect(coachingDefaultFocusDayId(days, '2026-12-04')).toBe('d2');
  });

  it('stays on the last day when the block is fully completed', () => {
    const days = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-12-01', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-12-02', isCompleted: true },
    ];
    expect(coachingDefaultFocusDayId(days, '2026-12-04')).toBe('d2');
  });
});

describe('coachingSlideStatus', () => {
  const slides = [
    { slideId: 's1', orderIndex: 1, isCleared: false },
    { slideId: 's2', orderIndex: 2, isCleared: false },
    { slideId: 's3', orderIndex: 3, isCleared: false },
  ];

  it('locks slide 1 when maxUnlockedOrder is 0', () => {
    expect(coachingSlideStatus(slides[0], slides, 0)).toBe('locked');
  });

  it('unlocks slide 1 when maxUnlockedOrder is at least 1', () => {
    expect(coachingSlideStatus(slides[0], slides, 1)).toBe('unlocked');
  });

  it('unlocks all uncleared slides for admin regardless of maxUnlockedOrder', () => {
    expect(coachingSlideStatus(slides[2], slides, 0, { isAdmin: true })).toBe('unlocked');
  });

  it('keeps slide 2 locked until slide 1 is cleared despite unlock cap', () => {
    expect(coachingSlideStatus(slides[1], slides, 5)).toBe('locked');
  });

  it('marks slide 2 unlocked when slide 1 is cleared', () => {
    const clearedFirst = [
      { slideId: 's1', orderIndex: 1, isCleared: true },
      { slideId: 's2', orderIndex: 2, isCleared: false },
    ];
    expect(coachingSlideStatus(clearedFirst[1], clearedFirst, 5)).toBe('unlocked');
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

  it('keeps slide #4 locked in slide tab even when unlocked up to 5 until #3 is cleared, and allows reviewing #4 once cleared via task', () => {
    const beforeClear = [
      { slideId: 's1', orderIndex: 1, isCleared: false },
      { slideId: 's2', orderIndex: 2, isCleared: false },
      { slideId: 's3', orderIndex: 3, isCleared: false },
      { slideId: 's4', orderIndex: 4, isCleared: false },
      { slideId: 's5', orderIndex: 5, isCleared: false },
    ];
    expect(coachingSlideStatus(beforeClear[0], beforeClear, 5)).toBe('unlocked');
    expect(coachingSlideStatus(beforeClear[3], beforeClear, 5)).toBe('locked');

    const afterTaskClear4 = [
      { slideId: 's1', orderIndex: 1, isCleared: false },
      { slideId: 's2', orderIndex: 2, isCleared: false },
      { slideId: 's3', orderIndex: 3, isCleared: false },
      { slideId: 's4', orderIndex: 4, isCleared: true },
      { slideId: 's5', orderIndex: 5, isCleared: false },
    ];
    expect(coachingSlideStatus(afterTaskClear4[3], afterTaskClear4, 5)).toBe('cleared');
    expect(coachingSlideStatus(afterTaskClear4[2], afterTaskClear4, 5)).toBe('locked');
    expect(coachingSlideStatus(afterTaskClear4[4], afterTaskClear4, 5)).toBe('locked');
  });

  it('unlocks onboarding questionnaire slide by default', () => {
    const onboarding = [
      { slideId: 'q1', orderIndex: 1, isCleared: false, isOnboardingDefault: true },
    ];
    expect(coachingSlideStatus(onboarding[0], onboarding, 0)).toBe('unlocked');
  });
});

describe('coachingAdjacentDays', () => {
  it('allows moving to past days and blocks future days', () => {
    const entries = [
      { id: 'd1', cycleId: 'c1', cycleNumber: 1, dayNumber: 1, scheduledDate: '2026-12-03', isCompleted: true },
      { id: 'd2', cycleId: 'c1', cycleNumber: 1, dayNumber: 2, scheduledDate: '2026-12-04', isCompleted: true },
      { id: 'd3', cycleId: 'c1', cycleNumber: 1, dayNumber: 3, scheduledDate: '2026-12-05', isCompleted: false },
    ];
    const adj = coachingAdjacentDays(entries, 'd2', '2026-12-04');
    expect(adj.prev).toEqual({ id: 'd1', dayNumber: 1, scheduledDate: '2026-12-03', locked: false });
    expect(adj.next).toEqual({ id: 'd3', dayNumber: 3, scheduledDate: '2026-12-05', locked: true });
  });

  it('allows moving to next unlocked day when date has arrived', () => {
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