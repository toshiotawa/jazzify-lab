import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  betterHighScore, highScoreFromGrade, highScoreLabel, readLocalHighScore, recordLocalHighScore,
} from './highScore';

describe('phrase library high scores', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
      removeItem: (key: string) => { store.delete(key); },
    });
  });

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
});
