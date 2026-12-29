import { instruments } from '@/game/balloonLongTone/rules';
import {
  NOTATION_OCTAVE_SHIFT_MAX,
  NOTATION_OCTAVE_SHIFT_MIN,
  getNotationInstrumentPreset,
  getWrittenSemitoneOffset,
  transposeWrittenNoteName,
  type NotationInstrumentId,
} from '@/utils/notationInstrument';
import { midiToNoteName } from '@/utils/musicXmlOrnamentExpander';

const DO_SOL_CONCERT_C_MIDI = 60;
const DO_SOL_CONCERT_G_MIDI = 67;

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

interface DoSolWrittenNotes {
  octaveShift: number;
  writtenC: number;
  writtenG: number;
  writtenCLabel: string;
  writtenGLabel: string;
  writtenSemitoneOffset: number;
}

const midiLabel = (midi: number): string => {
  const pitchClass = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[pitchClass] ?? 'C'}${octave}`;
};

const overflowSemitones = (midi: number, low: number, high: number): number => {
  if (midi < low) {
    return low - midi;
  }
  if (midi > high) {
    return midi - high;
  }
  return 0;
};

const chooseDoSolOctaveShift = (
  writtenC: number,
  writtenG: number,
  low: number,
  high: number,
): number => {
  const center = (low + high) / 2;
  let bestShift = 0;
  let bestOverflow = Number.POSITIVE_INFINITY;
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestAbsShift = Number.POSITIVE_INFINITY;

  for (let shift = NOTATION_OCTAVE_SHIFT_MIN; shift <= NOTATION_OCTAVE_SHIFT_MAX; shift += 1) {
    const shiftedC = writtenC + shift * 12;
    const shiftedG = writtenG + shift * 12;
    const overflow = overflowSemitones(shiftedC, low, high) + overflowSemitones(shiftedG, low, high);
    const distance = Math.abs((shiftedC + shiftedG) / 2 - center);
    const absShift = Math.abs(shift);
    const betterOverflow = overflow < bestOverflow;
    const sameOverflowCloser = overflow === bestOverflow && distance < bestDistance;
    const sameFitSmallerShift = overflow === bestOverflow
      && distance === bestDistance
      && absShift < bestAbsShift;
    if (betterOverflow || sameOverflowCloser || sameFitSmallerShift) {
      bestShift = shift;
      bestOverflow = overflow;
      bestDistance = distance;
      bestAbsShift = absShift;
    }
  }

  return bestShift;
};

export const resolveDoSolWrittenNotes = (
  instrumentId: NotationInstrumentId,
): DoSolWrittenNotes => {
  const preset = getNotationInstrumentPreset(instrumentId);
  const baseOffset = getWrittenSemitoneOffset(preset, 0);
  const writtenC0 = DO_SOL_CONCERT_C_MIDI + baseOffset;
  const writtenG0 = DO_SOL_CONCERT_G_MIDI + baseOffset;
  const range = instruments.find((item) => item.id === instrumentId);
  const low = range?.low ?? 48;
  const high = range?.high ?? 84;
  const octaveShift = chooseDoSolOctaveShift(writtenC0, writtenG0, low, high);
  const writtenC = writtenC0 + octaveShift * 12;
  const writtenG = writtenG0 + octaveShift * 12;
  return {
    octaveShift,
    writtenC,
    writtenG,
    writtenCLabel: midiLabel(writtenC),
    writtenGLabel: midiLabel(writtenG),
    writtenSemitoneOffset: getWrittenSemitoneOffset(preset, octaveShift),
  };
};

export const isDoSolTransposingInstrument = (instrumentId: NotationInstrumentId): boolean => {
  const preset = getNotationInstrumentPreset(instrumentId);
  return getWrittenSemitoneOffset(preset, 0) % 12 !== 0;
};

export interface DoSolDetectedNoteNames {
  readonly concert: string;
  readonly written: string | null;
}

export const formatDoSolDetectedNoteNames = (
  concertMidi: number,
  instrumentId: NotationInstrumentId,
  octaveShift: number,
): DoSolDetectedNoteNames => {
  const concert = midiToNoteName(concertMidi);
  const offset = getWrittenSemitoneOffset(
    getNotationInstrumentPreset(instrumentId),
    octaveShift,
  );
  if (offset === 0) {
    return { concert, written: null };
  }
  return { concert, written: midiToNoteName(concertMidi + offset) };
};

export const writtenCircleLabel = (spelling: string, semitones: number): string => {
  const trimmed = spelling.trim();
  if (semitones % 12 === 0 || trimmed.length === 0) {
    return spelling;
  }
  const withOctave = /\d$/.test(trimmed) ? trimmed : `${trimmed}4`;
  const written = transposeWrittenNoteName(withOctave, semitones, 0);
  const withoutOctave = written.replace(/-?\d+$/, '');
  return withoutOctave.length > 0 ? withoutOctave : spelling;
};
