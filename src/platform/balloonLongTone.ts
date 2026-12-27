import { getSupabaseClient } from './supabaseClient';

export interface BalloonConfig {
  notes: string[];
  order: 'ordered' | 'random';
  seconds: number;
  octaves: boolean;
  transpose: number;
}

const categories = ['white', 'black', 'mixed'] as const;
export type BalloonPreset = BalloonConfig & {
  id: string;
  category: typeof categories[number];
};

// Written notes. Transposition is the signed offset from written to sounding pitch.
export function parseBalloonConfig(raw: Record<string, unknown>): BalloonConfig | null {
  const { notes, order = 'ordered', seconds = 60, octaves = true, transpose = 0 } = raw;
  if (!Array.isArray(notes) || notes.length < 1 || notes.length > 128 ||
    !notes.every((note): note is string => typeof note === 'string' && /^[A-G][#b]?[3-6]$/.test(note)) ||
    (order !== 'ordered' && order !== 'random') ||
    typeof seconds !== 'number' || !Number.isInteger(seconds) || seconds < 1 || seconds > 3600 ||
    typeof octaves !== 'boolean' || typeof transpose !== 'number' ||
    ![-21, -14, -12, -9, -7, -5, -2, 0, 3, 5, 7, 12].includes(transpose)) {
    return null;
  }
  return { notes, seconds, order, octaves, transpose };
}

export async function fetchBalloonPresets(): Promise<BalloonPreset[]> {
  const { data, error } = await getSupabaseClient()
    .from('balloon_long_tone_presets')
    .select('id,category,notes,note_order,duration_seconds,allow_octaves,transpose');
  if (error) throw error;
  return categories.map(category => {
    const row = data?.find(item => item.category === category);
    const config = row && parseBalloonConfig({
      notes: row.notes, order: row.note_order, seconds: row.duration_seconds,
      octaves: row.allow_octaves, transpose: row.transpose,
    });
    if (!config || typeof row?.id !== 'string') throw new Error('Invalid balloon preset: ' + category);
    return { ...config, id: row.id, category };
  });
}
