import { vi } from 'vitest';
import {
  reportCoachingTaskAttemptIfNeeded,
  resolveCoachingTaskAttemptParams,
} from '@/utils/coachingTaskClearBridge';

const mockRecordCoachingTaskAttempt = vi.fn();
const mockLogWarn = vi.fn();

vi.mock('@/platform/supabaseCoachingHub', async () => {
  const actual = await vi.importActual<typeof import('@/platform/supabaseCoachingHub')>(
    '@/platform/supabaseCoachingHub',
  );
  return {
    ...actual,
    recordCoachingTaskAttempt: (...args: unknown[]) => mockRecordCoachingTaskAttempt(...args),
  };
});

vi.mock('@/utils/logger', () => ({
  log: {
    warn: (...args: unknown[]) => mockLogWarn(...args),
    error: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('coachingTaskClearBridge attempt reporting', () => {
  beforeEach(() => {
    mockRecordCoachingTaskAttempt.mockReset();
    mockLogWarn.mockReset();
    window.history.replaceState({}, '', '/');
  });

  describe('resolveCoachingTaskAttemptParams', () => {
    it('resolves review_item with highest priority over slide_embedded and day_task', () => {
      const result = resolveCoachingTaskAttemptParams(
        '',
        '#defense?coachingReviewCycleId=cycle-1&coachingReviewItemKey=item-2&slideId=slide-1&slideBlockId=blk-1&coachingTaskId=task-1',
        {
          outcome: 'game_over',
          taskType: 'defense',
          score: 12.6,
          metrics: { player_hp: 0 },
        },
      );

      expect(result).toEqual({
        scope: 'review_item',
        cycleId: 'cycle-1',
        reviewItemKey: 'item-2',
        taskType: 'defense',
        outcome: 'game_over',
        achievedRank: null,
        score: 13,
        metrics: { player_hp: 0 },
      });
    });

    it('resolves slide_embedded with optional coachingTaskId over day_task', () => {
      const result = resolveCoachingTaskAttemptParams(
        '?slideId=slide-9&slideBlockId=blk-3&coachingTaskId=task-4',
        '#training',
        {
          outcome: 'condition_failed',
          taskType: 'training',
          achievedRank: 'D',
          score: 42,
        },
      );

      expect(result).toEqual({
        scope: 'slide_embedded',
        slideId: 'slide-9',
        blockId: 'blk-3',
        coachingTaskId: 'task-4',
        taskType: 'training',
        outcome: 'condition_failed',
        achievedRank: 'D',
        score: 42,
        metrics: {},
      });
    });

    it('resolves day_task when only coachingTaskId is present', () => {
      const result = resolveCoachingTaskAttemptParams(
        '',
        '#survival?coachingTaskId=task-77',
        {
          outcome: 'game_over',
          taskType: 'survival',
          score: Number.NaN,
        },
      );

      expect(result).toEqual({
        scope: 'day_task',
        coachingTaskId: 'task-77',
        taskType: 'survival',
        outcome: 'game_over',
        achievedRank: null,
        score: null,
        metrics: {},
      });
    });

    it('normalizes Infinity score to null and returns null for non-coaching URLs', () => {
      const nonFinite = resolveCoachingTaskAttemptParams(
        '',
        '#defense?coachingTaskId=task-1',
        {
          outcome: 'game_over',
          taskType: 'defense',
          score: Number.POSITIVE_INFINITY,
        },
      );
      expect(nonFinite?.score).toBeNull();

      const nonCoaching = resolveCoachingTaskAttemptParams('', '#defense?lessonId=123', {
        outcome: 'game_over',
        taskType: 'defense',
      });
      expect(nonCoaching).toBeNull();
    });
  });

  describe('reportCoachingTaskAttemptIfNeeded', () => {
    it('returns false without calling RPC on non-coaching URLs', async () => {
      window.history.replaceState({}, '', '/#defense?lessonId=lesson-1');
      const ok = await reportCoachingTaskAttemptIfNeeded({
        outcome: 'game_over',
        taskType: 'defense',
        score: 3,
      });

      expect(ok).toBe(false);
      expect(mockRecordCoachingTaskAttempt).not.toHaveBeenCalled();
    });

    it('calls recordCoachingTaskAttempt and returns true on coaching URLs', async () => {
      mockRecordCoachingTaskAttempt.mockResolvedValueOnce({ ok: true, attempt_id: 'att-1' });
      window.history.replaceState({}, '', '/#defense?coachingTaskId=task-10');

      const ok = await reportCoachingTaskAttemptIfNeeded({
        outcome: 'game_over',
        taskType: 'defense',
        score: 5,
        metrics: { enemies_defeated: 5 },
      });

      expect(ok).toBe(true);
      expect(mockRecordCoachingTaskAttempt).toHaveBeenCalledTimes(1);
      expect(mockRecordCoachingTaskAttempt).toHaveBeenCalledWith({
        scope: 'day_task',
        coachingTaskId: 'task-10',
        taskType: 'defense',
        outcome: 'game_over',
        achievedRank: null,
        score: 5,
        metrics: { enemies_defeated: 5 },
      });
    });

    it('logs warning and returns false without throwing when RPC rejects', async () => {
      mockRecordCoachingTaskAttempt.mockRejectedValueOnce(new Error('network down'));
      window.history.replaceState({}, '', '/#fantasy?coachingTaskId=task-11');

      const ok = await reportCoachingTaskAttemptIfNeeded({
        outcome: 'condition_failed',
        taskType: 'fantasy',
        achievedRank: 'C',
        score: 120,
      });

      expect(ok).toBe(false);
      expect(mockLogWarn).toHaveBeenCalledTimes(1);
    });
  });
});
