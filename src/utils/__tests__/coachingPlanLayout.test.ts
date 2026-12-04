import {
  addDaysToIsoDate,
  buildCoachingBlockDaySlots,
  coachingNextLaunchTask,
  coachingPracticeSectionHeading,
  coachingTaskCompletionSummary,
  coachingTodayDayId,
  coachingUnpublishedNote,
  coachingUnpublishedNoteText,
} from '@/utils/coachingPlanLayout';
import type { CoachingDayProgressInput } from '@/utils/coachingProgression';

describe('coachingPlanLayout', () => {
  const startDate = '2026-12-03';

  it('fills 14 slots with dates from block start when rows are missing', () => {
    const days: CoachingDayProgressInput[] = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-12-03', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-12-04', isCompleted: false },
    ];
    const slots = buildCoachingBlockDaySlots(startDate, days, '2026-12-04');
    expect(slots).toHaveLength(14);
    expect(slots[0]?.dayId).toBe('d1');
    expect(slots[1]?.slotState).toBe('available');
    expect(slots[2]?.dayId).toBeNull();
    expect(slots[2]?.scheduledDate).toBe(addDaysToIsoDate(startDate, 2));
    expect(slots[2]?.slotState).toBe('unpublished');
  });

  it('builds unpublished note from first locked or unpublished slot', () => {
    const days: CoachingDayProgressInput[] = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-12-03', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-12-04', isCompleted: false },
      { id: 'd3', dayNumber: 3, scheduledDate: '2026-12-05', isCompleted: false },
    ];
    const slots = buildCoachingBlockDaySlots(startDate, days, '2026-12-04');
    const note = coachingUnpublishedNote(slots);
    expect(note).toEqual({ fromDayNumber: 3, nextReleaseDate: '2026-12-05' });
    expect(coachingUnpublishedNoteText(note!, false)).toBe('3日目以降は未公開（次回 12/5）');
  });

  it('picks next incomplete launch task', () => {
    const tasks = [
      { id: 'a', task_type: 'slide' as const, is_completed: true, order_index: 1 },
      { id: 'b', task_type: 'slide' as const, is_completed: false, order_index: 2 },
      { id: 'c', task_type: 'text_report' as const, is_completed: false, order_index: 3 },
    ];
    expect(coachingNextLaunchTask(tasks)?.id).toBe('b');
  });

  it('returns today day id when scheduled date matches', () => {
    const days: CoachingDayProgressInput[] = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-12-03', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-12-04', isCompleted: false },
    ];
    expect(coachingTodayDayId(days, '2026-12-04')).toBe('d2');
    expect(coachingTodayDayId(days, '2099-01-01')).toBeNull();
  });

  it('switches practice section heading for today vs other day', () => {
    expect(coachingPracticeSectionHeading('2026-12-04', '2026-12-04', false)).toBe('今日の練習');
    expect(coachingPracticeSectionHeading('2026-12-03', '2026-12-04', false)).toBe('この日の練習');
    expect(coachingPracticeSectionHeading('2026-12-04', '2026-12-04', true)).toBe("Today's practice");
  });

  it('summarizes task completion counts', () => {
    expect(
      coachingTaskCompletionSummary([
        { is_completed: true },
        { is_completed: false },
        { is_completed: true },
      ]),
    ).toEqual({ completed: 2, total: 3 });
  });
});