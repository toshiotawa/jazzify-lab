import {
  buildCoachingBlockDaySlots,
  coachingPracticeNotePlaceholder,
  coachingPracticeSectionHeading,
  coachingSlideAssignmentNotice,
  coachingTaskCompletionSummary,
  coachingTaskDisplayTitle,
  coachingTodayDayId,
  coachingUnpublishedNote,
  coachingUnpublishedNoteText,
} from '@/utils/coachingPlanLayout';
import {
  buildCoachingSlideEmbeddedTaskLaunchHash,
  coachingRankMeetsTarget,
  coachingReturnHash,
  coachingTargetRankBadgeText,
  parseCoachingSlideEmbeddedGameTaskBlock,
  resolveCoachingSlideEmbeddedReturn,
  resolveCoachingTaskTargetRank,
  summarizeGoalSetTargetRanks,
} from '@/utils/coachingTaskLaunch';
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
    expect(slots[2]?.scheduledDate).toBe('2026-12-05');
    expect(slots[2]?.slotState).toBe('unpublished');
  });

  it('continues missing days from the previous lesson date, not the cycle start', () => {
    const days: CoachingDayProgressInput[] = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-12-03', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-12-04', isCompleted: true },
      { id: 'd3', dayNumber: 3, scheduledDate: '2026-12-05', isCompleted: true },
    ];
    const slots = buildCoachingBlockDaySlots('2026-12-04', days, '2026-12-04');
    expect(slots[3]?.scheduledDate).toBe('2026-12-06');
    expect(slots[3]?.dayId).toBeNull();
  });

  it('builds unpublished note from first locked or unpublished slot', () => {
    const days: CoachingDayProgressInput[] = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-12-03', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-12-04', isCompleted: false },
      { id: 'd3', dayNumber: 3, scheduledDate: '2026-12-05', isCompleted: false },
    ];
    const slots = buildCoachingBlockDaySlots(startDate, days, '2026-12-04');
    const note = coachingUnpublishedNote(slots, '2026-12-04');
    expect(note).toEqual({
      fromDayNumber: 3,
      nextReleaseDate: '2026-12-05',
      isAwaitingPlan: false,
    });
    expect(coachingUnpublishedNoteText(note!, false)).toBe('3日目以降は未公開（次回 12/5）');
  });

  it('shows awaiting-plan copy when an unpublished day is today or earlier', () => {
    const days: CoachingDayProgressInput[] = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-12-03', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-12-04', isCompleted: true },
      { id: 'd3', dayNumber: 3, scheduledDate: '2026-12-05', isCompleted: true },
    ];
    const slots = buildCoachingBlockDaySlots('2026-12-04', days, '2026-12-06');
    const note = coachingUnpublishedNote(slots, '2026-12-06');
    expect(note).toEqual({
      fromDayNumber: 4,
      nextReleaseDate: '2026-12-06',
      isAwaitingPlan: true,
    });
    expect(coachingUnpublishedNoteText(note!, false)).toBe('4日目以降のプランは準備中です');
    expect(coachingUnpublishedNoteText(note!, true)).toBe('Day 4 and later are being prepared');
  });

  it('does not treat a past/today locked day as unpublished', () => {
    const days: CoachingDayProgressInput[] = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-12-03', isCompleted: false },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-12-04', isCompleted: false },
      { id: 'd3', dayNumber: 3, scheduledDate: '2026-12-05', isCompleted: false },
    ];
    const slots = buildCoachingBlockDaySlots(startDate, days, '2026-12-04');
    const note = coachingUnpublishedNote(slots, '2026-12-04');
    expect(note).toEqual({
      fromDayNumber: 3,
      nextReleaseDate: '2026-12-05',
      isAwaitingPlan: false,
    });
  });

  it('uses slide title for slide tasks when available', () => {
    expect(
      coachingTaskDisplayTitle(
        {
          task_type: 'slide',
          title: 'タスクタイトル',
          title_en: 'Task Title',
          slide_title: '初回アンケート',
          slide_title_en: 'Initial Questionnaire',
        },
        false,
      ),
    ).toBe('初回アンケート');
    expect(
      coachingTaskDisplayTitle(
        {
          task_type: 'slide',
          title: 'タスクタイトル',
          title_en: 'Task Title',
          slide_title: '初回アンケート',
          slide_title_en: 'Initial Questionnaire',
        },
        true,
      ),
    ).toBe('Initial Questionnaire');
  });

  it('formats slide assignment notice for first-time vs repeat clears', () => {
    expect(
      coachingSlideAssignmentNotice({
        scheduledDate: '2026-12-04',
        slideAlreadyCleared: true,
        taskCompleted: false,
        isEnglishCopy: false,
      }),
    ).toBe('12/4分の課題として、再度クリアしてください。');

    expect(
      coachingSlideAssignmentNotice({
        scheduledDate: '2026-12-04',
        slideAlreadyCleared: false,
        taskCompleted: false,
        isEnglishCopy: false,
      }),
    ).toBe('12/4分の課題としてクリアしてください。');

    expect(
      coachingSlideAssignmentNotice({
        scheduledDate: '2026-12-04',
        slideAlreadyCleared: true,
        taskCompleted: true,
        isEnglishCopy: false,
      }),
    ).toBe('12/4分の課題はクリア済みです。');
  });

  it('provides practice note placeholder guidance', () => {
    expect(coachingPracticeNotePlaceholder(false)).toContain('簡単すぎる/難しすぎる');
    expect(coachingPracticeNotePlaceholder(true)).toContain('too easy or too hard');
  });

  it('parses embedded game task blocks and builds return hash', () => {
    const block = parseCoachingSlideEmbeddedGameTaskBlock({
      type: 'game_task',
      id: 'gt_1',
      task_type: 'defense',
      title: 'ディフェンス',
      launch_config: { stageId: 'stage-1', lessonId: 'l1', lessonSongId: 'ls1' },
    });
    expect(block?.id).toBe('gt_1');
    expect(block?.taskType).toBe('defense');
    if (!block) {
      throw new Error('expected embedded block');
    }

    const hash = buildCoachingSlideEmbeddedTaskLaunchHash({
      slideId: 'slide-50',
      block,
      coachingTaskId: 'task-1',
    });
    expect(hash).toContain('slideId=slide-50');
    expect(hash).toContain('slideBlockId=gt_1');
    expect(hash).toContain('coachingTaskId=task-1');
    expect(hash).toContain('returnTo=coaching-slide');
    if (!hash) {
      throw new Error('expected launch hash');
    }

    const parsed = resolveCoachingSlideEmbeddedReturn('', hash);
    expect(parsed).toEqual({
      slideId: 'slide-50',
      blockId: 'gt_1',
      coachingTaskId: 'task-1',
    });
    expect(coachingReturnHash(parsed)).toBe(
      '#coaching?tab=slides&slideId=slide-50&coachingTaskId=task-1',
    );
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
    expect(coachingPracticeSectionHeading(true, false)).toBe('今日の練習');
    expect(coachingPracticeSectionHeading(false, false)).toBe('この日の練習');
    expect(coachingPracticeSectionHeading(true, true)).toBe("Today's practice");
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

  it('applies target ranks only to precision and training tasks (not defense or OSMD)', () => {
    expect(
      resolveCoachingTaskTargetRank({
        taskType: 'defense',
        clearConditions: { rank: 'S' },
      }),
    ).toBeNull();

    expect(
      resolveCoachingTaskTargetRank({
        taskType: 'ear_training',
        earTrainingMode: 'chord_osmd',
        clearConditions: { rank: 'S' },
      }),
    ).toBeNull();

    expect(
      resolveCoachingTaskTargetRank({
        taskType: 'ear_training',
        earTrainingMode: 'chord_precision',
        clearConditions: {},
      }),
    ).toBe('B');

    expect(
      resolveCoachingTaskTargetRank({
        taskType: 'ear_training',
        earTrainingMode: 'chord_precision',
        clearConditions: { rank: 'A' },
      }),
    ).toBe('A');

    expect(
      resolveCoachingTaskTargetRank({
        taskType: 'training',
        clearConditions: {},
      }),
    ).toBe('C');

    expect(
      resolveCoachingTaskTargetRank({
        taskType: 'training',
        clearConditions: { rank: 'SS' },
      }),
    ).toBe('SS');

    expect(
      resolveCoachingTaskTargetRank({
        taskType: 'training_goal_set',
        goalSetRankSummary: summarizeGoalSetTargetRanks(['C', 'A', 'B']),
      }),
    ).toBe('C〜A');

    expect(coachingTargetRankBadgeText('B', false)).toBe('目標ランク B');
    expect(coachingTargetRankBadgeText('B', true)).toBe('Target: B');
    expect(coachingTargetRankBadgeText(null, false)).toBeNull();

    expect(coachingRankMeetsTarget('A', 'B')).toBe(true);
    expect(coachingRankMeetsTarget('C', 'B')).toBe(false);
    expect(coachingRankMeetsTarget('D', null)).toBe(true);
  });
});