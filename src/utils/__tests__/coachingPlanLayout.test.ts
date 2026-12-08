import {
  buildCoachingBlockDaySlots,
  canSkipCoachingDayTask,
  coachingBlockStepProgress,
  coachingBlockStepProgressLabel,
  coachingPracticeNotePlaceholder,
  coachingPracticeSectionHeading,
  coachingSlideAssignmentNotice,
  coachingStepLabel,
  coachingStepProgressLabel,
  coachingTaskCompletionSummary,
  coachingTaskDisplayTitle,
  coachingUnpublishedNote,
  coachingUnpublishedNoteText,
} from '@/utils/coachingPlanLayout';
import {
  buildCoachingReviewItemLaunchHash,
  buildCoachingSlideEmbeddedTaskLaunchHash,
  coachingRankMeetsTarget,
  coachingReturnHash,
  coachingTargetRankBadgeText,
  parseCoachingSlideEmbeddedGameTaskBlock,
  resolveCoachingReviewReturn,
  resolveCoachingSlideEmbeddedReturn,
  resolveCoachingTaskTargetRank,
  summarizeGoalSetTargetRanks,
} from '@/utils/coachingTaskLaunch';
import type { CoachingDayProgressInput } from '@/utils/coachingProgression';

describe('coachingPlanLayout', () => {
  const startDate = '2026-12-03';

  it('builds 14 step slots with full ○ and partial △ completion states', () => {
    const days: CoachingDayProgressInput[] = [
      {
        id: 'd1',
        dayNumber: 1,
        scheduledDate: '2026-12-03',
        isCompleted: true,
        completionStatus: 'full',
      },
      {
        id: 'd2',
        dayNumber: 2,
        scheduledDate: '2026-12-04',
        isCompleted: true,
        completionStatus: 'partial',
      },
      { id: 'd3', dayNumber: 3, scheduledDate: '2026-12-04', isCompleted: false },
    ];
    const slots = buildCoachingBlockDaySlots(startDate, days, '2026-12-04');
    expect(slots).toHaveLength(14);
    expect(slots[0]?.slotState).toBe('completed');
    expect(slots[0]?.completionStatus).toBe('full');
    expect(slots[1]?.slotState).toBe('completed');
    expect(slots[1]?.completionStatus).toBe('partial');
    expect(slots[2]?.slotState).toBe('available');
    expect(slots[2]?.completionStatus).toBe('incomplete');
    expect(slots[3]?.dayId).toBeNull();
    expect(slots[3]?.slotState).toBe('unpublished');
  });

  it('computes block step progress counts without exposing dates', () => {
    const days: CoachingDayProgressInput[] = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-12-01', isCompleted: true, completionStatus: 'full' },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-12-02', isCompleted: true, completionStatus: 'partial' },
      { id: 'd3', dayNumber: 3, scheduledDate: '2026-12-03', isCompleted: false },
    ];
    const progress = coachingBlockStepProgress(days, '2026-12-04');
    expect(progress).toEqual({
      completedSteps: 2,
      fullClearedSteps: 1,
      partialClearedSteps: 1,
      totalSteps: 14,
    });
    expect(coachingBlockStepProgressLabel(progress, false)).toBe('2 / 14 ステップ');
    expect(coachingBlockStepProgressLabel(progress, true)).toBe('2 / 14 steps');
  });

  it('formats unpublished notes with STEP notation and no dates', () => {
    const days: CoachingDayProgressInput[] = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-12-03', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-12-04', isCompleted: false },
      { id: 'd3', dayNumber: 3, scheduledDate: '2026-12-05', isCompleted: false },
    ];
    const slots = buildCoachingBlockDaySlots(startDate, days, '2026-12-04');
    const note = coachingUnpublishedNote(slots, '2026-12-04');
    expect(note).toEqual({
      fromDayNumber: 3,
      isAwaitingPlan: false,
    });
    expect(coachingUnpublishedNoteText(note!, false)).toBe('STEP 3 以降は順次解放されます');
    expect(coachingUnpublishedNoteText(note!, false)).not.toContain('12/5');
    expect(coachingUnpublishedNoteText(note!, true)).toBe('STEP 3 and later unlock sequentially');
  });

  it('shows awaiting-plan copy in STEP format when an unpublished step is today or earlier', () => {
    const days: CoachingDayProgressInput[] = [
      { id: 'd1', dayNumber: 1, scheduledDate: '2026-12-03', isCompleted: true },
      { id: 'd2', dayNumber: 2, scheduledDate: '2026-12-04', isCompleted: true },
      { id: 'd3', dayNumber: 3, scheduledDate: '2026-12-05', isCompleted: true },
    ];
    const slots = buildCoachingBlockDaySlots('2026-12-04', days, '2026-12-06');
    const note = coachingUnpublishedNote(slots, '2026-12-06');
    expect(note).toEqual({
      fromDayNumber: 4,
      isAwaitingPlan: true,
    });
    expect(coachingUnpublishedNoteText(note!, false)).toBe('STEP 4 以降のプランは準備中です');
    expect(coachingUnpublishedNoteText(note!, true)).toBe('STEP 4 and later are being prepared');
  });

  it('uses STEP notation for headings and progress labels without dates', () => {
    expect(coachingStepLabel(3)).toBe('STEP 3');
    expect(coachingStepProgressLabel(3)).toBe('STEP 3 / 14');
    expect(coachingPracticeSectionHeading(3, false)).toBe('STEP 3 の練習');
    expect(coachingPracticeSectionHeading(3, true)).toBe('STEP 3 practice');
  });

  it('restricts skipping appropriately for text_report, onboarding questionnaire, and completed tasks', () => {
    expect(canSkipCoachingDayTask({ task_type: 'defense', is_completed: false })).toBe(true);
    expect(
      canSkipCoachingDayTask({
        task_type: 'slide',
        is_completed: false,
        slide_course_slug: 'test-guide-tones',
      }),
    ).toBe(true);
    expect(
      canSkipCoachingDayTask({
        task_type: 'slide',
        is_completed: false,
        slide_course_slug: 'onboarding-questionnaire',
      }),
    ).toBe(false);
    expect(canSkipCoachingDayTask({ task_type: 'text_report', is_completed: false })).toBe(false);
    expect(canSkipCoachingDayTask({ task_type: 'defense', is_completed: true })).toBe(false);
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

  it('formats slide assignment notice with STEP notation and partial status', () => {
    expect(
      coachingSlideAssignmentNotice({
        dayNumber: 2,
        slideAlreadyCleared: true,
        taskCompleted: false,
        isEnglishCopy: false,
      }),
    ).toBe('STEP 2 の課題として、再度クリアしてください。');

    expect(
      coachingSlideAssignmentNotice({
        dayNumber: 2,
        slideAlreadyCleared: false,
        taskCompleted: false,
        isEnglishCopy: false,
      }),
    ).toBe('STEP 2 の課題としてクリアしてください。');

    expect(
      coachingSlideAssignmentNotice({
        dayNumber: 2,
        slideAlreadyCleared: true,
        taskCompleted: true,
        taskCompletionStatus: 'full',
        isEnglishCopy: false,
      }),
    ).toBe('STEP 2 の課題はクリア済みです。');

    expect(
      coachingSlideAssignmentNotice({
        dayNumber: 2,
        slideAlreadyCleared: true,
        taskCompleted: true,
        taskCompletionStatus: 'partial',
        isEnglishCopy: false,
      }),
    ).toContain('STEP 2 の課題は一部クリア（△）です');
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

  it('builds and parses review item launch hashes and preserves cycle focus on return', () => {
    const hash = buildCoachingReviewItemLaunchHash('cycle-123', {
      item_key: 'defense::stage-1::k=0|s=1|r=|c=1|n=default',
      source_type: 'day_task',
      source_task_id: 'task-1',
      slide_id: null,
      block_id: null,
      task_type: 'defense',
      title: 'テストディフェンス',
      title_en: 'Test Defense',
      description: '',
      description_en: '',
      target_ref_id: 'stage-1',
      launch_config: { stageId: 'stage-1' },
      clear_conditions: {},
      ear_training_mode: null,
      resolved_target_rank: null,
      has_unmastered_source: true,
    });
    expect(hash).toContain('coachingReviewCycleId=cycle-123');
    expect(hash).toContain('returnTo=coaching-review');
    if (!hash) {
      throw new Error('expected review launch hash');
    }
    const reviewCtx = resolveCoachingReviewReturn('', hash);
    expect(reviewCtx).toEqual({
      cycleId: 'cycle-123',
      itemKey: 'defense::stage-1::k=0|s=1|r=|c=1|n=default',
    });
    expect(coachingReturnHash(null, reviewCtx)).toBe(
      '#coaching?tab=today&focus=review&cycleId=cycle-123',
    );
  });

  it('summarizes task completion counts separating full ○ and partial △', () => {
    expect(
      coachingTaskCompletionSummary([
        { is_completed: true, clear_source: 'play' },
        { is_completed: false, clear_source: null },
        { is_completed: true, clear_source: 'skip' },
      ]),
    ).toEqual({ completed: 2, fullCleared: 1, partialCleared: 1, total: 3 });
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
