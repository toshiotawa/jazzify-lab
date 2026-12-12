import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockRpc = vi.fn();
const mockClearCache = vi.fn();

vi.mock('@/platform/supabaseClient', () => ({
  getSupabaseClient: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
  fetchWithCache: vi.fn(),
  clearSupabaseCache: () => mockClearCache(),
}));

vi.mock('@/platform/authHelpers', () => ({
  requireUserId: vi.fn(async () => 'user-1'),
}));

import { advanceCoachingReviewItem } from '@/platform/supabaseCoachingHub';

const okResponse = { data: { ok: true, advanced: true, upgraded_step_numbers: [] }, error: null };

describe('advanceCoachingReviewItem p_play_id wiring', () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockClearCache.mockReset();
  });

  it('sends p_play_id when a play id is given', async () => {
    mockRpc.mockResolvedValueOnce(okResponse);
    const result = await advanceCoachingReviewItem('cycle-1', 'key-1', 'clear', 'S', 'play-1');
    expect(result.ok).toBe(true);
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith('advance_coaching_review_item', {
      p_cycle_id: 'cycle-1',
      p_expected_item_key: 'key-1',
      p_action: 'clear',
      p_rank: 'S',
      p_play_id: 'play-1',
    });
  });

  it('omits p_play_id for skip / legacy calls', async () => {
    mockRpc.mockResolvedValueOnce(okResponse);
    await advanceCoachingReviewItem('cycle-1', 'key-1', 'skip');
    expect(mockRpc).toHaveBeenCalledWith('advance_coaching_review_item', {
      p_cycle_id: 'cycle-1',
      p_expected_item_key: 'key-1',
      p_action: 'skip',
      p_rank: 'S',
    });
  });

  it('falls back to the 4-arg call when the DB does not have the p_play_id signature yet (PGRST202)', async () => {
    mockRpc
      .mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } })
      .mockResolvedValueOnce(okResponse);
    const result = await advanceCoachingReviewItem('cycle-1', 'key-1', 'clear', 'A', 'play-2');
    expect(result.ok).toBe(true);
    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(mockRpc.mock.calls[1]?.[1]).toEqual({
      p_cycle_id: 'cycle-1',
      p_expected_item_key: 'key-1',
      p_action: 'clear',
      p_rank: 'A',
    });
  });

  it('does not retry on other errors', async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'not allowed' } });
    await expect(advanceCoachingReviewItem('cycle-1', 'key-1', 'clear', 'S', 'play-3')).rejects.toThrow('not allowed');
    expect(mockRpc).toHaveBeenCalledTimes(1);
  });

  it('reports ok=false for rank_not_met and duplicate plays are ok', async () => {
    mockRpc.mockResolvedValueOnce({ data: { ok: false, reason: 'rank_not_met', advanced: false }, error: null });
    expect((await advanceCoachingReviewItem('cycle-1', 'key-1', 'clear', 'C', 'play-4')).ok).toBe(false);
    mockRpc.mockResolvedValueOnce({ data: { ok: true, advanced: false, duplicate_play: true }, error: null });
    expect((await advanceCoachingReviewItem('cycle-1', 'key-1', 'clear', 'S', 'play-5')).ok).toBe(true);
  });
});
