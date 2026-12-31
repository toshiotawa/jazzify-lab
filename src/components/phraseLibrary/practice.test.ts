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
  canOfferPlans,
  practiceStage,
  resolveOfferRegion,
  responseTargets,
  isRankingChallengeRun,
  resultHeadline,
  scoreRank,
  tempos,
  isLibraryPhraseId, isPaidLibraryPhrase, libraryPhraseInfo,
  libraryListenLoopSec, libraryListenMeasureNumber, libraryListenTimelineSec,
  libraryListenPlayScore,
  libraryCombatHp,
  libraryCombatHpFromGrade,
  libraryCombatMaxHp,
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
    expect(resultHeadline(100)).toBe('S');
    expect(resultHeadline(99)).toBe('A');
    expect(resultHeadline(80)).toBe('A');
    expect(resultHeadline(79)).toBe('B');
    expect(resultHeadline(60)).toBe('B');
    expect(resultHeadline(59)).toBe('C');
    expect(resultHeadline(40)).toBe('C');
    expect(resultHeadline(39)).toBe('D');
    expect(resultHeadline(20)).toBe('D');
    expect(resultHeadline(19)).toBe('E');
    expect(resultHeadline(0)).toBe('E');
    expect(resultHeadline(null)).toBe('Complete!');
    expect(scoreRank(100)).toBe('S');
    expect(scoreRank(80)).toBe('A');
    expect(scoreRank(0)).toBe('E');
    expect(isRankingChallengeRun(120, 12, false)).toBe(true);
    expect(isRankingChallengeRun(160, 12, false)).toBe(false);
    expect(isRankingChallengeRun(120, 1, false)).toBe(false);
    expect(isRankingChallengeRun(120, 1, true)).toBe(true);
    expect(combineGrades({ correct: 0, judged: 0 }, { correct: 3, judged: 4 })).toEqual({ correct: 3, judged: 4 });
  });

  it('uses musical time rather than the audio tail', () => {
    expect(musicalDurationSec(160, 4, 4)).toBe(6);
  });

  it('keeps both sides at HP 1 after a perfect or empty finite run', () => {
    expect(libraryCombatMaxHp(8, 1)).toBe(9);
    expect(libraryCombatMaxHp(8, 2)).toBe(17);
    expect(libraryCombatMaxHp(8, Infinity)).toBeNull();
    expect(libraryCombatMaxHp(null, 1)).toBeNull();
    expect(libraryCombatMaxHp(0, 1)).toBeNull();
    expect(libraryCombatHp(9, 8)).toBe(1);
    expect(libraryCombatHpFromGrade(9, { correct: 0, judged: 0 }, { correct: 8, judged: 8 })).toEqual({
      maxHp: 9, playerHp: 9, enemyHp: 1,
    });
    expect(libraryCombatHpFromGrade(9, { correct: 0, judged: 0 }, { correct: 0, judged: 8 })).toEqual({
      maxHp: 9, playerHp: 1, enemyHp: 9,
    });
    expect(libraryCombatHpFromGrade(17, { correct: 6, judged: 8 }, { correct: 2, judged: 4 })).toEqual({
      maxHp: 17, playerHp: 13, enemyHp: 9,
    });
    expect(libraryCombatHpFromGrade(null, { correct: 1, judged: 1 }, { correct: 0, judged: 0 })).toBeNull();
  });

  it('does not assert a product when the sales region is unknown', () => {
    expect(resolveOfferRegion({ billingCurrency: 'JPY' })).toBe('japan');
    expect(resolveOfferRegion({ billingCurrency: 'USD' })).toBe('overseas');
    expect(resolveOfferRegion({ geoCountry: 'JP' })).toBe('japan');
    expect(resolveOfferRegion({ geoCountry: 'US' })).toBe('overseas');
    expect(resolveOfferRegion({})).toBe('unknown');
    expect(offerCopyKey('unknown')).toBe('library.offerUnknown');
  });

  it.each(['library', 'lesson'] as const)('links to the %s plan only for signed-in users confirmed to have no subscription', salesPlan => {
    const eligible = { signedIn: true, entitlementState: 'none', lessonEntitlementState: null, salesPlan };
    expect(canOfferPlans(eligible)).toBe(true);
    expect(canOfferPlans({ ...eligible, entitlementState: 'expired' })).toBe(true);
    expect(canOfferPlans({ ...eligible, lessonEntitlementState: 'expired' })).toBe(true);
    expect(canOfferPlans({ ...eligible, signedIn: false })).toBe(false);
    expect(canOfferPlans({ ...eligible, entitlementState: null })).toBe(false);
    expect(canOfferPlans({ ...eligible, entitlementState: 'active' })).toBe(false);
    expect(canOfferPlans({ ...eligible, entitlementState: 'payment_issue_no_access' })).toBe(false);
    expect(canOfferPlans({ ...eligible, lessonEntitlementState: 'payment_issue_no_access' })).toBe(false);
    expect(canOfferPlans({ ...eligible, salesPlan: null })).toBe(false);
  });

  it('supports category All entries with single-key restriction and per-section response scoring', () => {
    expect(isLibraryPhraseId('05-major-7th-all')).toBe(true);
    expect(isLibraryPhraseId('14-1625-4bar-all')).toBe(true);
    expect(isLibraryPhraseId('21-ii-v-hw-dim-p01')).toBe(true);
    expect(isLibraryPhraseId('21-ii-v-hw-dim-all')).toBe(true);
    expect(isLibraryPhraseId('13-unknown-all')).toBe(false);
    expect(isLibraryPhraseId('22-unknown-p01')).toBe(false);
    expect(isPaidLibraryPhrase('05-major-7th-all')).toBe(true);
    expect(libraryPhraseInfo('05-major-7th-all')).toEqual({
      category: '05-major-7th', number: 'all', isAll: true,
    });

    const targets = Array.from({ length: 12 }, (_, i) => ({ measureNumber: i + 1 }));
    expect(responseTargets(targets, 64, 4).map(t => t.measureNumber)).toEqual([3, 4, 7, 8, 11, 12]);
    expect(responseTargets(targets, 90, 6).map(t => t.measureNumber)).toEqual([4, 5, 6, 10, 11, 12]);
    expect(responseTargets(targets, 120, 8).map(t => t.measureNumber)).toEqual([5, 6, 7, 8]);

    const phrases = Array.from({ length: 12 }, (_, order_index) => ({
      id: 'p' + order_index, stage_id: 's', order_index, title: String(order_index),
      audio_url: 'a', music_xml_url: 'x', loop_duration_sec: 96, audio_duration_sec: 96, note_count: 0,
    }));
    const stage = { id: 's', slug: 'phrase-library-all-v1-160-05-major-7th', title: 'Major 7th All', bpm: 160, loop_measures: 64 } as never;
    const built = practiceStage({ stage, phrases, sectionMeasures: 4 }, [2, 5, 9], '05-major-7th-all');
    expect(built.phrases).toHaveLength(1);
    expect(built.phrases?.[0].title).toBe('D');
    expect(built.title).toBe('Major 7th · All');
  });

  it('loops the listen clip and maps wrapped time onto the score measure', () => {
    expect(libraryListenLoopSec(6, 4)).toBe(3);
    expect(libraryListenLoopSec(96, 64, 4)).toBe(3);
    expect(libraryListenTimelineSec(3.2, 3)).toBeCloseTo(0.2);
    expect(libraryListenTimelineSec(0, 3)).toBe(0);
    expect(libraryListenMeasureNumber(0, 1.5, 4)).toBe(1);
    expect(libraryListenMeasureNumber(1.5, 1.5, 4)).toBe(2);
    expect(libraryListenMeasureNumber(2.9, 1.5, 2)).toBe(2);
  });

  it('crops preview scores to the play measures and keeps the opening attributes', () => {
    const xml = `<?xml version="1.0"?><score-partwise><part id="P1">
      <measure number="1"><attributes><divisions>4</divisions><key><fifths>-1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
        <note><pitch><step>C</step><octave>4</octave></pitch><duration>16</duration><voice>4</voice></note></measure>
      <measure number="2"><note><pitch><step>D</step><octave>4</octave></pitch><duration>16</duration><voice>4</voice><tie type="start"/></note></measure>
      <measure number="3"><note><pitch><step>D</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><tie type="stop"/></note></measure>
      <measure number="4"><note><pitch><step>E</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice></note></measure>
    </part></score-partwise>`;
    const cropped = libraryListenPlayScore(xml, 4);
    const parsed = new DOMParser().parseFromString(cropped.xml, 'application/xml');
    expect(cropped.loopMeasures).toBe(2);
    expect(Array.from(parsed.querySelectorAll('measure'), node => node.getAttribute('number'))).toEqual(['1', '2']);
    expect(parsed.querySelector('fifths')?.textContent).toBe('-1');
    expect(parsed.querySelector('tie')).toBeNull();
    expect(parsed.querySelectorAll('measure')[0]?.textContent).toContain('D');

    const allXml = xml.replace('</part>', `<measure number="5"/><measure number="6"/><measure number="7"/><measure number="8"/></part>`);
    const allCropped = libraryListenPlayScore(allXml, 8, 4);
    const allParsed = new DOMParser().parseFromString(allCropped.xml, 'application/xml');
    expect(allCropped.loopMeasures).toBe(2);
    expect(allParsed.querySelectorAll('measure')).toHaveLength(2);

    const playOnly = `<?xml version="1.0"?><score-partwise><part id="P1"><measure number="1"/><measure number="2"/></part></score-partwise>`;
    expect(libraryListenPlayScore(playOnly, 4).xml).toBe(playOnly);
    expect(libraryListenPlayScore(xml, 3).loopMeasures).toBe(3);
  });
});
