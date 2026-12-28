import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const supabase = vi.hoisted(() => ({
  maybeSingle: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('@/platform/supabaseClient', () => ({
  getSupabaseClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: supabase.maybeSingle,
        }),
      }),
    }),
    rpc: supabase.rpc,
  }),
}));

import {
  loadCoachingTrialProgress,
  persistCoachingTrialEvent,
} from '@/platform/coachingTrialProgress';

const USER_ID = 'user-1';

describe('coachingTrialProgress pending retry', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
    });
    supabase.maybeSingle.mockReset();
    supabase.rpc.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stores a failed completion locally and retries it on the next load', async () => {
    supabase.rpc.mockResolvedValueOnce({ data: null, error: { message: 'offline' } });
    await expect(persistCoachingTrialEvent(USER_ID, 'completed')).rejects.toThrow('offline');
    expect(localStorage.getItem(`coaching_trial_pending:${USER_ID}`)).toContain('completed');

    supabase.maybeSingle.mockResolvedValueOnce({
      data: { intro_seen_at: null, completed_at: null },
      error: null,
    });
    supabase.rpc.mockResolvedValueOnce({
      data: {
        intro_seen_at: '2026-12-28T00:00:00Z',
        completed_at: '2026-12-28T00:00:00Z',
      },
      error: null,
    });

    const loaded = await loadCoachingTrialProgress(USER_ID);
    expect(loaded.loaded).toBe(true);
    expect(loaded.progress.completedAt).toBe('2026-12-28T00:00:00Z');
    expect(localStorage.getItem(`coaching_trial_pending:${USER_ID}`)).toBeNull();
    expect(supabase.rpc).toHaveBeenCalledWith('record_coaching_trial_event', {
      p_event: 'completed',
    });
  });

  it('keeps the local completion visible when the retry also fails', async () => {
    supabase.rpc.mockResolvedValue({ data: null, error: { message: 'offline' } });
    await expect(persistCoachingTrialEvent(USER_ID, 'completed')).rejects.toThrow('offline');

    supabase.maybeSingle.mockResolvedValueOnce({
      data: null,
      error: { message: 'missing table' },
    });

    const loaded = await loadCoachingTrialProgress(USER_ID);
    expect(loaded.progress.completedAt).toBe('pending');
    expect(loaded.progress.introSeenAt).toBe('pending');
  });
});
