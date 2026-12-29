import {
  CONCERT_KEYBOARD_MIN_MIDI,
  concertKeyboardRangeForFirstMidi,
  foldMidiToConcertKeyboard,
} from '@/utils/concertKeyboard';
import { matches } from '@/game/balloonLongTone/rules';

describe('concert keyboard', () => {
  it('keeps C, B♭, E♭, and F on concert keys for every transposition', () => {
    expect(foldMidiToConcertKeyboard(60)).toBe(60);
    expect(foldMidiToConcertKeyboard(70)).toBe(70);
    expect(foldMidiToConcertKeyboard(63)).toBe(63);
    expect(foldMidiToConcertKeyboard(65)).toBe(65);
    expect(foldMidiToConcertKeyboard(72)).toBe(60);
    expect(CONCERT_KEYBOARD_MIN_MIDI).toBe(60);
    expect(concertKeyboardRangeForFirstMidi(60).maxMidi).toBe(71);
  });

  it('puts the first sounding note on the left edge and keeps later notes in the same octave', () => {
    expect(concertKeyboardRangeForFirstMidi(60)).toEqual({ minMidi: 60, maxMidi: 71 });
    expect(concertKeyboardRangeForFirstMidi(58)).toEqual({ minMidi: 70, maxMidi: 81 });
    expect(concertKeyboardRangeForFirstMidi(51)).toEqual({ minMidi: 63, maxMidi: 74 });
    expect(concertKeyboardRangeForFirstMidi(53)).toEqual({ minMidi: 65, maxMidi: 76 });

    const trumpet = [58, 60, 62, 63, 65].map((midi) => foldMidiToConcertKeyboard(midi, 58));
    expect(trumpet).toEqual([70, 72, 74, 75, 77]);
    expect(trumpet[0]).toBe(concertKeyboardRangeForFirstMidi(58).minMidi);
    for (let index = 1; index < trumpet.length; index += 1) {
      const previous = trumpet[index - 1];
      const current = trumpet[index];
      expect(previous).toBeDefined();
      expect(current).toBeDefined();
      if (previous === undefined || current === undefined) {
        continue;
      }
      expect(current).toBeGreaterThan(previous);
    }
  });

  it('judges concert keys against sounding pitch, not written pitch', () => {
    expect(matches(60, 60, 0, true)).toBe(true);
    expect(matches(70, 72, -2, true)).toBe(true);
    expect(matches(63, 72, -9, true)).toBe(true);
    expect(matches(65, 72, -7, true)).toBe(true);
    expect(matches(60, 72, -9, true)).toBe(false);
  });
});
