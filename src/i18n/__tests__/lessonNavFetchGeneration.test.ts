import { describe, expect, it } from 'vitest';

/** LessonDetailPage と同型の世代ガードを単体で検証 */
const shouldApplyNavigationResult = (input: {
  fetchGen: number;
  currentGen: number;
  fetchForLessonId: string;
  activeLessonId: string;
}): boolean => (
  input.fetchGen === input.currentGen
  && input.fetchForLessonId === input.activeLessonId
);

describe('lesson navigation fetch generation', () => {
  it('rejects stale responses from another lesson or generation', () => {
    expect(shouldApplyNavigationResult({
      fetchGen: 1,
      currentGen: 2,
      fetchForLessonId: 'a',
      activeLessonId: 'a',
    })).toBe(false);
    expect(shouldApplyNavigationResult({
      fetchGen: 2,
      currentGen: 2,
      fetchForLessonId: 'a',
      activeLessonId: 'b',
    })).toBe(false);
  });

  it('accepts matching generation and lesson id', () => {
    expect(shouldApplyNavigationResult({
      fetchGen: 3,
      currentGen: 3,
      fetchForLessonId: 'lesson-b',
      activeLessonId: 'lesson-b',
    })).toBe(true);
  });
});