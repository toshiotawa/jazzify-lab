import { describe, expect, it } from 'vitest';
import type { EarTrainingPhrase, EarTrainingStage } from '@/types';
import {
  accuracy,
  accuracyPercent,
  combineGrades,
  finalizedGrade,
  musicalDurationSec,
  nextIndex,
  offerCopyKey,
  practiceStage,
  resolveOfferRegion,
  responseTargets,
  resultHeadline,
  tempos,
} from './practice';

const phrase = (order_index: number): EarTrainingPhrase => ({
  id: `p-${order_index}`,
  stage_id: 'stage',
  order_index,
  music_xml_url: `xml-${order_index}`,
  audio_url: `audio-${order_index}`,
  loop_duration_sec: 6,
  audio_duration_sec: 6.04,
  note_count: 0,
});

const material = {
  stage: {
    id: 'stage',
    slug: 'defense-osmd-160-05-major-7th-p01',
    title: 'Major 7th',
    bpm: 160,
    beats_per_measure: 4,
    beat_type: 4,
    loop_measures: 4,
    max_loops_per_phrase: 1,
    count_in_beats: 4,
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
  },
  phrases: Array.from({ length: 12 }, (_, order_index) => phrase(order_index)),
};

describe('phrase library practice', () => {
  it('maps stored descending keys onto C-up practice order', () => {
    const stage = practiceStage(material, [0, 1, 11], '01');
    expect(stage.phrases.map(item => item.title)).toEqual(['C', 'D♭', 'B']);
    expect(stage.phrases.map(item => item.order_index)).toEqual([0, 1, 11]);
    expect(stage.phrases.map(item => item.audio_url)).toEqual(['audio-0', 'audio-11', 'audio-1']);
    expect(practiceStage(material, [1, 2, 11], '01').phrases.map(item => item.title)).toEqual(['D♭', 'D', 'B']);
    expect(tempos).toEqual([120, 160, 200, 240]);
  });

  it('counts a full selection as one lap and wraps from B to C', () => {
    expect(nextIndex(1, 12, 3)).toBe(1);
    expect(nextIndex(12, 12, 3)).toBe(0);
    expect(nextIndex(36, 12, 3)).toBeNull();
    expect(nextIndex(11, 11, 1)).toBeNull();
  });

  it('scores only finalized response targets and treats a zero denominator as ungraded', () => {
    expect(responseTargets([{ measureNumber: 2 }, { measureNumber: 3 }], 4)).toEqual([{ measureNumber: 3 }]);
    expect(finalizedGrade([
      { completed: true, failed: false },
      { completed: false, failed: true },
      { completed: false, failed: false },
    ])).toEqual({ correct: 1, judged: 2 });
    expect(accuracy({ correct: 0, judged: 0 })).toBeNull();
    expect(accuracy(combineGrades({ correct: 2, judged: 4 }, { correct: 0, judged: 4 }))).toBe('25%');
    expect(accuracy({ correct: 0, judged: 8 })).toBe('0%');
    expect(accuracy({ correct: 8, judged: 8 })).toBe('100%');
    expect(accuracyPercent({ correct: 6, judged: 140 })).toBe(4);
    expect(resultHeadline(100)).toBe('Perfect!');
    expect(resultHeadline(90)).toBe('Perfect!');
    expect(resultHeadline(89)).toBe('Great!');
    expect(resultHeadline(70)).toBe('Great!');
    expect(resultHeadline(69)).toBe('Good!');
    expect(resultHeadline(40)).toBe('Good!');
    expect(resultHeadline(4)).toBe('Nice try!');
    expect(resultHeadline(0)).toBe('Keep going!');
    expect(resultHeadline(null)).toBe('Complete!');
    expect(combineGrades({ correct: 0, judged: 0 }, { correct: 3, judged: 4 })).toEqual({ correct: 3, judged: 4 });
  });

  it('uses musical time rather than the audio tail', () => {
    expect(musicalDurationSec(160, 4, 4)).toBe(6);
  });

  it('does not assert a product when the sales region is unknown', () => {
    expect(resolveOfferRegion({ billingCurrency: 'JPY' })).toBe('japan');
    expect(resolveOfferRegion({ billingCurrency: 'USD' })).toBe('overseas');
    expect(resolveOfferRegion({ geoCountry: 'JP' })).toBe('japan');
    expect(resolveOfferRegion({ geoCountry: 'US' })).toBe('overseas');
    expect(resolveOfferRegion({})).toBe('unknown');
    expect(offerCopyKey('unknown')).toBe('library.offerUnknown');
  });
});
