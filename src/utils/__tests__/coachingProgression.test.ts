import {
  coachingDayAccessState,
  coachingDefaultFocusDayId,
  coachingShowsRestUntilTomorrow,
  coachingSlideStatus,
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
});