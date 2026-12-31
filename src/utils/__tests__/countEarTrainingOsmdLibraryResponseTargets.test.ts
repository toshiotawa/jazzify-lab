import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EarTrainingPhrase, EarTrainingStage } from '@/types';
import { countEarTrainingOsmdLibraryResponseTargets } from '@/utils/countEarTrainingOsmdStageTargetsPerLoop';
import { fetchEarTrainingMidi, fetchEarTrainingMusicXml } from '@/utils/prefetchEarTrainingLobbyAssets';

vi.mock('@/utils/prefetchEarTrainingLobbyAssets', () => ({
  fetchEarTrainingMusicXml: vi.fn(),
  fetchEarTrainingMidi: vi.fn(),
}));

const mockedXml = vi.mocked(fetchEarTrainingMusicXml);
const mockedMidi = vi.mocked(fetchEarTrainingMidi);

const phrase = (orderIndex: number, xmlUrl: string | null): EarTrainingPhrase => ({
  id: `p-${orderIndex}`,
  stage_id: 'stage',
  order_index: orderIndex,
  music_xml_url: xmlUrl,
  audio_url: `audio-${orderIndex}`,
  loop_duration_sec: 6,
  audio_duration_sec: 6,
  note_count: 0,
});

const stage = (phrases: EarTrainingPhrase[]): EarTrainingStage => ({
  id: 'stage',
  slug: 'library',
  title: 'Library',
  bpm: 120,
  beats_per_measure: 4,
  beat_type: 4,
  loop_measures: 4,
  max_loops_per_phrase: 1,
  count_in_beats: 0,
  time_limit_sec: 0,
  player_hp: 1,
  enemy_hp: 1,
  per_correct_note_damage: 0,
  good_completion_damage: 0,
  great_completion_damage: 0,
  perfect_completion_damage: 0,
  miss_damage: 0,
  fail_damage: 0,
  perfect_max_misses: 0,
  great_max_misses: 0,
  background_theme: 'default',
  is_active: true,
  mode: 'chord_osmd',
  osmd_targets_from_score: true,
  phrases,
});

const scoreXml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise>
  <part>
    <measure number="1"><attributes><divisions>1</divisions></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration></note>
    </measure>
    <measure number="2">
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>4</duration></note>
    </measure>
    <measure number="3">
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration></note>
    </measure>
    <measure number="4">
      <note><pitch><step>F</step><octave>4</octave></pitch><duration>4</duration></note>
    </measure>
  </part>
</score-partwise>`;

describe('countEarTrainingOsmdLibraryResponseTargets', () => {
  beforeEach(() => {
    mockedXml.mockReset();
    mockedMidi.mockReset();
    mockedMidi.mockResolvedValue(null);
  });

  it('counts only response measures across selected keys', async () => {
    mockedXml.mockResolvedValue(scoreXml);
    await expect(countEarTrainingOsmdLibraryResponseTargets(stage([
      phrase(0, 'xml-0'),
      phrase(1, 'xml-1'),
    ]))).resolves.toBe(4);
  });

  it('returns null when any score cannot be loaded', async () => {
    mockedXml.mockImplementation(async (url: string) => (url === 'xml-1' ? null : scoreXml));
    await expect(countEarTrainingOsmdLibraryResponseTargets(stage([
      phrase(0, 'xml-0'),
      phrase(1, 'xml-1'),
    ]))).resolves.toBeNull();
  });

  it('returns null when a phrase has no MusicXML URL', async () => {
    mockedXml.mockResolvedValue(scoreXml);
    await expect(countEarTrainingOsmdLibraryResponseTargets(stage([
      phrase(0, null),
    ]))).resolves.toBeNull();
  });
});
