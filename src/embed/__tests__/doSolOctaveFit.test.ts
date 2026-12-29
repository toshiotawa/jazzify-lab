import { instruments } from '@/game/balloonLongTone/rules';
import { NOTATION_INSTRUMENT_PRESETS } from '@/utils/notationInstrument';
import {
  formatDoSolDetectedNoteNames,
  isDoSolTransposingInstrument,
  resolveDoSolWrittenNotes,
  writtenCircleLabel,
} from '@/embed/doSolOctaveFit';

describe('resolveDoSolWrittenNotes', () => {
  it('covers every notation instrument and keeps written C and G in range', () => {
    expect(instruments).toHaveLength(22);
    expect(NOTATION_INSTRUMENT_PRESETS).toHaveLength(22);

    for (const preset of NOTATION_INSTRUMENT_PRESETS) {
      const range = instruments.find((item) => item.id === preset.id);
      expect(range).toBeDefined();
      if (!range) {
        continue;
      }
      const notes = resolveDoSolWrittenNotes(preset.id);
      expect(notes.writtenC).toBeGreaterThanOrEqual(range.low);
      expect(notes.writtenC).toBeLessThanOrEqual(range.high);
      expect(notes.writtenG).toBeGreaterThanOrEqual(range.low);
      expect(notes.writtenG).toBeLessThanOrEqual(range.high);
      expect(notes.writtenG - notes.writtenC).toBe(7);
    }
  });

  it('places trumpet, alto sax, and tuba on the planned written notes', () => {
    expect(resolveDoSolWrittenNotes('trumpet_bb')).toMatchObject({
      octaveShift: 0,
      writtenCLabel: 'D4',
      writtenGLabel: 'A4',
    });
    expect(resolveDoSolWrittenNotes('alto_sax')).toMatchObject({
      octaveShift: 0,
      writtenCLabel: 'A4',
      writtenGLabel: 'E5',
    });
    expect(resolveDoSolWrittenNotes('tuba')).toMatchObject({
      octaveShift: -2,
      writtenCLabel: 'C2',
      writtenGLabel: 'G2',
    });
  });

  it('keeps concert piano on C4 and G4', () => {
    expect(resolveDoSolWrittenNotes('piano')).toMatchObject({
      octaveShift: 0,
      writtenCLabel: 'C4',
      writtenGLabel: 'G4',
    });
  });
});

describe('isDoSolTransposingInstrument', () => {
  it('treats B-flat and E-flat instruments as transposing', () => {
    expect(isDoSolTransposingInstrument('trumpet_bb')).toBe(true);
    expect(isDoSolTransposingInstrument('alto_sax')).toBe(true);
    expect(isDoSolTransposingInstrument('piano')).toBe(false);
    expect(isDoSolTransposingInstrument('guitar')).toBe(false);
  });
});

describe('formatDoSolDetectedNoteNames', () => {
  it('shows concert pitch alone for piano and written pitch for trumpet', () => {
    expect(formatDoSolDetectedNoteNames(60, 'piano', 0)).toEqual({
      concert: 'C4',
      written: null,
    });
    expect(formatDoSolDetectedNoteNames(60, 'trumpet_bb', 0)).toEqual({
      concert: 'C4',
      written: 'D4',
    });
  });
});

describe('writtenCircleLabel', () => {
  it('rewrites concert spellings onto the written staff', () => {
    expect(writtenCircleLabel('C', 2)).toBe('D');
    expect(writtenCircleLabel('G', 2)).toBe('A');
    expect(writtenCircleLabel('C', 9)).toBe('A');
    expect(writtenCircleLabel('G', 9)).toBe('E');
    expect(writtenCircleLabel('C', 0)).toBe('C');
  });
});
