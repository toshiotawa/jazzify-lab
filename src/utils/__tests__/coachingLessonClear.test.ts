import {
  coachingGoalSetDisplayProgress,
  lessonRequirementClearScope,
} from '@/utils/coachingLessonClear';

describe('lessonRequirementClearScope', () => {
  it('keeps shared content clears for ordinary courses', () => {
    expect(lessonRequirementClearScope(false)).toBe('shared_content');
  });

  it('scopes coaching lessons to the requirement row', () => {
    expect(lessonRequirementClearScope(true)).toBe('requirement');
  });
});

describe('coachingGoalSetDisplayProgress', () => {
  it('starts at zero even when the goal set has items', () => {
    expect(coachingGoalSetDisplayProgress(false, 4)).toEqual({
      cleared: 0,
      total: 4,
      percent: 0,
    });
  });

  it('fills only after this requirement is completed', () => {
    expect(coachingGoalSetDisplayProgress(true, 4)).toEqual({
      cleared: 4,
      total: 4,
      percent: 100,
    });
  });

  it('uses a single slot when the goal set has no items', () => {
    expect(coachingGoalSetDisplayProgress(false, 0)).toEqual({
      cleared: 0,
      total: 1,
      percent: 0,
    });
    expect(coachingGoalSetDisplayProgress(true, 0).percent).toBe(100);
  });
});
