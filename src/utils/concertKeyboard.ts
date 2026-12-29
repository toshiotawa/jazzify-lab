/** One-octave on-screen keyboard in concert (sounding) pitch. */
export const CONCERT_KEYBOARD_MIN_MIDI = 60;
const CONCERT_KEYBOARD_MAX_MIDI = 71;
export const CONCERT_KEYBOARD_HEIGHT = 88;

interface ConcertKeyboardRange {
  minMidi: number;
  maxMidi: number;
}

const pitchClassOf = (midi: number): number => ((Math.round(midi) % 12) + 12) % 12;

/** Place the first sounding pitch class on the left edge of a 12-key octave. */
export const concertKeyboardRangeForFirstMidi = (firstMidi: number): ConcertKeyboardRange => {
  const minMidi = CONCERT_KEYBOARD_MIN_MIDI + pitchClassOf(firstMidi);
  return {
    minMidi,
    maxMidi: minMidi + (CONCERT_KEYBOARD_MAX_MIDI - CONCERT_KEYBOARD_MIN_MIDI),
  };
};

export const foldMidiToConcertKeyboard = (
  midi: number,
  startMidi: number = CONCERT_KEYBOARD_MIN_MIDI,
): number => {
  const start = concertKeyboardRangeForFirstMidi(startMidi).minMidi;
  const offset = (pitchClassOf(midi) - pitchClassOf(start) + 12) % 12;
  return start + offset;
};
