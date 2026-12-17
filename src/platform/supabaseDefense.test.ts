import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSupabaseClient } from '@/platform/supabaseClient';
import { fetchDefenseStageDetail } from '@/platform/supabaseDefense';

vi.mock('@/platform/supabaseClient', () => ({ getSupabaseClient: vi.fn() }));

const stageRow = {
  id: 'stage', slug: 'slug', stage_number: 1, title: 'Sample', title_en: 'Sample',
  bpm: 120, beats_per_bar: 4, phrase_bars: 3, progression_bars: null,
  audio_registration_mode: 'single_source', audio_url: 'https://example.invalid/drums.wav', melody_audio_url: null,
  staff_layout: 'treble', attack_trigger: 'measure', key_fifths: 0, required_completion_count: 1,
  difficulty_level: 1, survive_seconds: 10, player_hp: 5, production_staff_hint_mode: 'always',
  production_keyboard_hint_mode: 'always', play_style: 'chord_voicing', voicing_key_mode: 'order',
  voicing_lowest_key: 'C', voicing_start_key: 'C', voicing_min_lowest_note: 'C3', play_root_on_chord_change: true,
  audio_loop_bars: null, call_response_bars: null, call_response_response_bars: null, call_response_laps: null,
};

interface MockResponse { data: unknown; error: { code: string; message: string } | null }

const success = (data: unknown): MockResponse => ({ data, error: null });
const dbError = (code: string, message: string): MockResponse => ({ data: null, error: { code, message } });

const mockSelect = (
  response: (table: string, columns: string) => MockResponse,
) => {
  const selects = vi.fn(response);
  const from = vi.fn((table: string) => ({
    select: (columns: string) => {
      const fetchResult = () => Promise.resolve(selects(table, columns));
      const filter = () => ({ maybeSingle: fetchResult, order: fetchResult });
      return { eq: filter, in: filter, order: fetchResult };
    },
  }));
  vi.mocked(getSupabaseClient).mockReturnValueOnce(
    // The fixture implements only the query methods used by this loader.
    Object.assign(Object.create(null), { from }),
  );
  return { selects, from };
};

describe('fetchDefenseStageDetail question schema', () => {
  beforeEach(() => vi.clearAllMocks());

  it('builds an actionable tension stage without any stored phrases, chord rows, or notes', async () => {
    const client = mockSelect((table) => table === 'defense_stages'
      ? success({ ...stageRow, question_drill: { mode: 'tension', target_kos: 1, roots: ['C'], degrees: ['b9'] } })
      : success([]));
    const stage = await fetchDefenseStageDetail('stage');
    expect(stage?.questionDrill).toEqual({ mode: 'tension', targetKos: 1, roots: ['C'], degrees: ['b9'] });
    expect(stage?.phrases[0]?.chords[0]?.chordName).toBe('C ♭9');
    expect(stage?.phrases[0]?.chords[0]?.notes[0]?.pitchClass).toBe(1);
    expect(client.from).not.toHaveBeenCalledWith('defense_phrase_chords');
    expect(client.from).not.toHaveBeenCalledWith('defense_phrase_chord_notes');
  });

  it.each(['question_drill', 'answer_layout'])('preserves the previous voicing schema when %s is unavailable', async (missingColumn) => {
    const client = mockSelect((table, columns) => {
      if (table === 'defense_stages') {
        if (columns.includes(missingColumn)) return dbError('42703', 'column defense_stages.' + missingColumn + ' does not exist');
        return success({ ...stageRow, voicing_drill: { mode: 'chords', rounds: 2 } });
      }
      if (table === 'defense_phrases') return success([{
        id: 'phrase', stage_id: 'stage', order_index: 0, title: 'P', audio_url: null,
        loop_start_measure: null, loop_end_measure: null, key_fifths: null, required_completion_count: 1,
      }]);
      if (table === 'defense_phrase_chords') return success([{ id: 'c', phrase_id: 'phrase', order_index: 0, chord_name: 'C', measure_number: 1 }]);
      if (table === 'defense_phrase_chord_notes') return success([
        { chord_id: 'c', order_index: 0, pitch_midi: 60, pitch_class: 0, note_name: 'C4', staff: 1, step_index: 0 },
      ]);
      return success([]);
    });
    expect((await fetchDefenseStageDetail('stage'))?.voicingDrill).toEqual({ mode: 'chords', rounds: 2 });
    const stageSelects = client.selects.mock.calls.filter(([table]) => table === 'defense_stages');
    expect(stageSelects).toHaveLength(2);
    expect(stageSelects[1]?.[1]).toContain('voicing_drill');
    expect(stageSelects[1]?.[1]).not.toContain('question_drill');
    expect(stageSelects[1]?.[1]).not.toContain('answer_layout');
  });

  it('does not downgrade unrelated errors or quietly accept malformed settings', async () => {
    const denied = mockSelect(() => dbError('42501', 'permission denied with question_drill'));
    expect(await fetchDefenseStageDetail('stage')).toBeNull();
    expect(denied.selects).toHaveBeenCalledTimes(1);
    const invalid = mockSelect(() => success({ ...stageRow, question_drill: { mode: 'authored', target_kos: -1 } }));
    expect(await fetchDefenseStageDetail('stage')).toBeNull();
    expect(invalid.selects).toHaveBeenCalledTimes(1);
  });
});
