import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  recordLibraryHighScore, subscribeHighScores, syncRemoteHighScores,
  betterHighScore, highScoreFromGrade, highScoreLabel, readLocalHighScore, recordLocalHighScore,
} from './highScore';

const db = vi.hoisted(() => ({
  session: vi.fn(),
  read: vi.fn(),
  write: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('@/platform/supabaseClient', () => ({
  getSupabaseClient: () => ({
    auth: { getSession: db.session },
    from: () => ({ select: () => ({ eq: () => ({ setHeader: db.read }) }) }),
    rpc: db.rpc,
  }),
}));

const login = (id: string) => db.session.mockResolvedValue({
  data: { session: { user: { id }, access_token: 'test-token' } }, error: null,
});
const success = (correct: number) => ({ data: [{ best_correct: correct, best_rank: 'S' }], error: null });

describe('phrase library high scores', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    login('user-a');
    db.rpc.mockReturnValue({ setHeader: db.write });
    db.read.mockResolvedValue({ data: [], error: null });
    db.write.mockResolvedValue(success(8));
    vi.stubGlobal('navigator', { onLine: true });
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      get length() { return store.size; },
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
      removeItem: (key: string) => { store.delete(key); },
    });
  });

  afterEach(() => { vi.unstubAllGlobals(); });

  it('records the correct-note count and letter rank', () => {
    expect(highScoreFromGrade('01', { correct: 8, judged: 8 })).toEqual({
      phraseId: '01', correct: 8, judged: 8, percent: 100, rank: 'S',
    });
    expect(highScoreLabel(null)).toEqual({ score: '-', rank: '-' });
    expect(recordLocalHighScore('01', { correct: 6, judged: 8 }, undefined)?.correct).toBe(6);
    expect(recordLocalHighScore('01', { correct: 5, judged: 8 }, undefined)?.correct).toBe(6);
    expect(readLocalHighScore('01', undefined)?.rank).toBe('B');
  });

  it('keeps accounts and signed-out scores apart on one device', () => {
    recordLocalHighScore('01', { correct: 8, judged: 8 }, 'user-a');
    recordLocalHighScore('01', { correct: 2, judged: 8 }, undefined);
    expect(readLocalHighScore('01', 'user-a')?.correct).toBe(8);
    expect(readLocalHighScore('01', 'user-b')).toBeNull();
    expect(readLocalHighScore('01', undefined)?.correct).toBe(2);
  });

  it('keeps the higher correct count when merging scores', () => {
    const lower = highScoreFromGrade('01', { correct: 4, judged: 8 });
    const higher = highScoreFromGrade('01', { correct: 7, judged: 8 });
    expect(lower && higher && betterHighScore(lower, higher).correct).toBe(7);
  });

  it('restores only the signed-in best after an offline restart', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    await recordLibraryHighScore('01', { correct: 6, judged: 9 }, 'user-a');
    await recordLibraryHighScore('01', { correct: 6, judged: 8 }, 'user-a');
    await recordLibraryHighScore('01', { correct: 5, judged: 5 }, 'user-a');
    await recordLibraryHighScore('02', { correct: 7, judged: 8 }, 'user-b');
    await recordLibraryHighScore('02', { correct: 8, judged: 8 }, undefined);
    expect(db.rpc).not.toHaveBeenCalled();

    vi.resetModules();
    vi.stubGlobal('navigator', { onLine: true });
    const restarted = await import('./highScore');
    await Promise.all([restarted.syncRemoteHighScores('user-a'), restarted.syncRemoteHighScores('user-a')]);
    expect(db.read).toHaveBeenCalledTimes(1);
    expect(db.rpc).toHaveBeenCalledTimes(1);
    expect(db.rpc).toHaveBeenCalledWith('rpc_upsert_phrase_library_high_score', {
      p_phrase_id: '01', p_correct: 6, p_judged: 8,
    });
    expect(db.write).toHaveBeenCalledWith('Authorization', 'Bearer test-token');
  });

  it('retries errors until confirmed even if reads fail', async () => {
    db.read.mockRejectedValue(new Error('offline'));
    db.write.mockResolvedValueOnce({ data: null, error: { message: 'failed' } })
      .mockRejectedValueOnce(new Error('offline'));
    await recordLibraryHighScore('01', { correct: 8, judged: 8 }, 'user-a');
    await syncRemoteHighScores('user-a');
    await syncRemoteHighScores('user-a');
    await syncRemoteHighScores('user-a');
    expect(db.rpc).toHaveBeenCalledTimes(3);
  });

  it('never sends another account’s pending score or a guest score', async () => {
    login('user-b');
    await recordLibraryHighScore('01', { correct: 8, judged: 8 }, 'user-a');
    await recordLibraryHighScore('02', { correct: 8, judged: 8 }, undefined);
    await syncRemoteHighScores('user-a');
    await syncRemoteHighScores('user-b');
    expect(db.rpc).not.toHaveBeenCalled();
    login('user-a');
    await syncRemoteHighScores('user-a');
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });

  it('preserves a newer pending best across a stale completion', async () => {
    let finish = () => {};
    db.write.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(success(5)); }))
      .mockResolvedValueOnce({ error: { message: 'offline' }, data: null });
    const first = recordLibraryHighScore('01', { correct: 5, judged: 8 }, 'user-a');
    await vi.waitFor(() => expect(db.write).toHaveBeenCalledTimes(1));
    const next = recordLibraryHighScore('01', { correct: 8, judged: 8 }, 'user-a');
    expect(readLocalHighScore('01', 'user-a')?.correct).toBe(8);
    finish();
    await Promise.all([first, next]);
    db.read.mockResolvedValue({ data: [{ phrase_id: '01', correct: 5, judged: 8 }], error: null });
    await syncRemoteHighScores('user-a');
    expect(db.rpc).toHaveBeenCalledTimes(3);
    expect(db.rpc).toHaveBeenLastCalledWith('rpc_upsert_phrase_library_high_score', {
      p_phrase_id: '01', p_correct: 8, p_judged: 8,
    });
  });

  it('accepts a higher remote best and refreshes the list only on changes', async () => {
    recordLocalHighScore('01', { correct: 7, judged: 8 }, 'user-a');
    db.read.mockResolvedValue({ data: [{ phrase_id: '01', correct: 7, judged: 7 }], error: null });
    const refresh = vi.fn();
    const unsubscribe = subscribeHighScores(refresh);
    await syncRemoteHighScores('user-a');
    await syncRemoteHighScores('user-a');
    unsubscribe();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(readLocalHighScore('01', 'user-a')?.rank).toBe('S');
    expect(db.rpc).not.toHaveBeenCalled();
  });
});
