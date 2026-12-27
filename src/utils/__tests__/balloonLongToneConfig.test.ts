import { describe, expect, it, vi } from 'vitest';
import { fetchBalloonPresets, parseBalloonConfig } from '@/platform/balloonLongTone';

const select = vi.hoisted(() => vi.fn());
vi.mock('@/platform/supabaseClient', () => ({ getSupabaseClient: () => ({ from: () => ({ select }) }) }));

describe('balloon assignment configuration', () => {
  it('preserves enharmonic spellings, repeats and order, including the high G', () => {
    const notes = ['C4', 'D4', 'F#4', 'Gb4', 'D4', 'G5'];
    expect(parseBalloonConfig({ notes })).toEqual({ notes, order: 'ordered', seconds: 60, transpose: 0, octaves: true });
    const custom = { notes, seconds: 120, order: 'random', transpose: -2, octaves: false };
    expect(parseBalloonConfig(custom)).toEqual(custom);
  });

  it('rejects invalid tasks without replacing them with the public demo', () => {
    for (const invalid of [
      { notes: [] }, { notes: ['X4'] }, { notes: ['C3', 123] }, { notes: ['G7'] },
      { notes: Array(129).fill('C4') }, { seconds: -1 }, { seconds: 2.1 },
      { order: 'any' }, { octaves: 1 }, { transpose: -99 },
    ]) expect(parseBalloonConfig({ notes: ['C4'], ...invalid })).toBeNull();
  });

  it('loads white, black and mixed in that order from the database', async () => {
    const data = ['mixed', 'white', 'black'].map(id => ({
      id, category: id, notes: id === 'white' ? ['D4'] : ['C#4'], duration_seconds: 90,
      note_order: 'random', allow_octaves: true, transpose: 0,
    }));
    select.mockResolvedValueOnce({ data, error: null });
    const presets = await fetchBalloonPresets();
    expect(presets.map(row => row.category)).toEqual(['white', 'black', 'mixed']);
    expect(presets[1]).toMatchObject({ seconds: 90, notes: ['C#4'], order: 'random' });
    select.mockResolvedValueOnce({ data: data.slice(1), error: null });
    await expect(fetchBalloonPresets()).rejects.toThrow();
  });
});
