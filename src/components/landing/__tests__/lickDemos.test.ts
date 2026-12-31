import { describe, expect, it } from 'vitest';
import { practiceCopy } from '@/components/landing/copy/practice';
import {
  lickDemoForCategory,
  lickDemoLandscapeLayout,
  lickDemoLoopDurationSec,
} from '@/components/landing/lickDemos';
import {
  createLickDemoCursor,
  lickDemoLoopIndex,
  lickDemoPhraseTimeSec,
  takeDueLickDemoHammers,
  takeDueLickDemoParries,
} from '@/components/landing/lickDemoTimeline';
import { chordOsmdHammerLeadSec } from '@/utils/earTrainingChordOsmd';

const categories = [
  'Major 7th', 'II-V-I', 'Tonic Major', 'Minor II-V-I', 'Minor 7th (Dorian)', 'Im6', 'm7(b5)',
  'V7(alt)', 'V7(mixo)', '7(H/W Dim)', 'Short II-V-I', 'IV - IVm - I', '1625 (4 bars)',
  '2536 (4 bars)', 'V7 to major (2 beats)', 'V7 to minor (2 beats)', 'V7 to major (1 bar)',
  'V7 to minor (1 bar)', '2536 (H/W Dim, 4 bars)',
];

describe('lick demos', () => {
  it('covers the 19 playable categories and leaves II-V (H/W Dim) without a demo', () => {
    expect(categories).toHaveLength(19);
    expect(lickDemoForCategory('II-V (H/W Dim)')).toBeUndefined();
    for (const category of categories) {
      const demo = lickDemoForCategory(category);
      expect(demo?.category).toBe(category);
      if (!demo) continue;
      expect(demo.audioUrl.startsWith('https://jazzify-cdn.com/')).toBe(true);
      expect(demo.xmlUrl.startsWith('https://jazzify-cdn.com/')).toBe(true);
      expect(demo.swing).toBe(true);
      expect(demo.beatsPerMeasure).toBe(4);
      expect(lickDemoLoopDurationSec(demo)).toBeCloseTo((demo.measures * 4 * 60) / demo.bpm);
    }
  });

  it('wraps phrase time and throws hammers one measure before each target', () => {
    expect(lickDemoPhraseTimeSec(8.2, 8)).toBeCloseTo(0.2);
    expect(lickDemoLoopIndex(8.2, 8)).toBe(1);
    expect(4 - chordOsmdHammerLeadSec(120, 4, 1)).toBeCloseTo(2);

    const targets = [{ targetTimeSec: 4 }, { targetTimeSec: 4.5 }];
    const cursor = createLickDemoCursor();
    expect(takeDueLickDemoHammers(targets, 1.9, cursor, 120, 4)).toEqual([]);
    expect(takeDueLickDemoHammers(targets, 2, cursor, 120, 4)).toEqual([0]);
    expect(takeDueLickDemoParries(targets, 3.9, cursor)).toEqual([]);
    expect(takeDueLickDemoParries(targets, 4, cursor)).toEqual([0]);
  });

  it('rotates the demo to landscape on a portrait phone viewport', () => {
    const layout = lickDemoLandscapeLayout(390, 844, 64);
    expect(layout.rotate).toBe(true);
    expect(layout.heightPx).toBe(544);
    expect(layout.scale).toBeCloseTo(390 / 544);
    expect(layout.widthPx * layout.scale).toBeCloseTo(844);
    expect(layout.heightPx * layout.scale).toBeCloseTo(390);
    expect(lickDemoLandscapeLayout(1280, 800, 64).rotate).toBe(false);

    const phoneLandscape = lickDemoLandscapeLayout(844, 390, 64);
    expect(phoneLandscape.rotate).toBe(false);
    expect(phoneLandscape.heightPx).toBe(544);
    expect(phoneLandscape.scale).toBeCloseTo(390 / 544);
    expect(phoneLandscape.widthPx * phoneLandscape.scale).toBeCloseTo(844);
  });

  it('explains in every practice locale that the clip is a demo of live playing feedback', () => {
    for (const copy of Object.values(practiceCopy)) {
      expect(copy.shell.demoNote.trim().length).toBeGreaterThan(20);
    }
    expect(practiceCopy.en.shell.demoNote).toContain('demo video');
    expect(practiceCopy.en.shell.demoNote).toContain('feedback');
  });
});
