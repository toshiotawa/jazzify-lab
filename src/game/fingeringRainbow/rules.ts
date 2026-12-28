/** Fingering rainbow rules. Concert-pitch flute, no alternate fingerings. */

export const FLUTE_KEYS = [
  'Space',
  'KeyF',
  'KeyD',
  'KeyS',
  'KeyA',
  'KeyJ',
  'KeyK',
  'KeyL',
  'Semicolon',
] as const;

export type FluteKey = (typeof FLUTE_KEYS)[number];

export const KEY_LABEL: Record<FluteKey, string> = {
  Space: 'Space',
  KeyF: 'F',
  KeyD: 'D',
  KeyS: 'S',
  KeyA: 'A',
  KeyJ: 'J',
  KeyK: 'K',
  KeyL: 'L',
  Semicolon: ';',
};

export type KeyId = 'C' | 'F' | 'Bb' | 'Eb' | 'Ab' | 'Db' | 'Gb' | 'B' | 'E' | 'A' | 'D' | 'G';

export type TrainingGroup = 'cfbbeb' | 'abdbgbb' | 'eadg';

export interface ScaleNote {
  midi: number;
  label: string;
  letter: string;
  accidental: '' | '♯' | '♭';
  step: number;
  keys: readonly FluteKey[];
}

export interface Scale {
  id: KeyId;
  fifths: number;
  notes: readonly ScaleNote[];
}

const LETTERS = 'CDEFGAB';
const OFFSETS = [0, 2, 4, 5, 7, 9, 11];
const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12];

const TONIC_MIDI: Record<KeyId, number> = {
  F: 65,
  Gb: 66,
  G: 67,
  Ab: 68,
  A: 69,
  Bb: 70,
  B: 71,
  C: 72,
  Db: 73,
  D: 74,
  Eb: 75,
  E: 76,
};

const TONIC_LETTER: Record<KeyId, number> = {
  C: 0,
  D: 1,
  E: 2,
  F: 3,
  G: 4,
  A: 5,
  B: 6,
  Db: 1,
  Eb: 2,
  Gb: 4,
  Ab: 5,
  Bb: 6,
};

const FIFTHS: Record<KeyId, number> = {
  C: 0,
  G: 1,
  D: 2,
  A: 3,
  E: 4,
  B: 5,
  F: -1,
  Bb: -2,
  Eb: -3,
  Ab: -4,
  Db: -5,
  Gb: -6,
};

const FINGERING: Record<number, readonly FluteKey[]> = {
  65: ['Space', 'KeyF', 'KeyD', 'KeyS', 'KeyJ', 'Semicolon'],
  66: ['Space', 'KeyF', 'KeyD', 'KeyS', 'KeyL', 'Semicolon'],
  67: ['Space', 'KeyF', 'KeyD', 'KeyS', 'Semicolon'],
  68: ['Space', 'KeyF', 'KeyD', 'KeyS', 'KeyA', 'Semicolon'],
  69: ['Space', 'KeyF', 'KeyD', 'Semicolon'],
  70: ['Space', 'KeyF', 'KeyJ', 'Semicolon'],
  71: ['Space', 'KeyF', 'Semicolon'],
  72: ['KeyF', 'Semicolon'],
  73: ['Semicolon'],
  74: ['Space', 'KeyD', 'KeyS', 'KeyJ', 'KeyK', 'KeyL'],
  75: ['Space', 'KeyD', 'KeyS', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon'],
  76: ['Space', 'KeyF', 'KeyD', 'KeyS', 'KeyJ', 'KeyK', 'Semicolon'],
  77: ['Space', 'KeyF', 'KeyD', 'KeyS', 'KeyJ', 'Semicolon'],
  78: ['Space', 'KeyF', 'KeyD', 'KeyS', 'KeyL', 'Semicolon'],
  79: ['Space', 'KeyF', 'KeyD', 'KeyS', 'Semicolon'],
  80: ['Space', 'KeyF', 'KeyD', 'KeyS', 'KeyA', 'Semicolon'],
  81: ['Space', 'KeyF', 'KeyD', 'Semicolon'],
  82: ['Space', 'KeyF', 'KeyJ', 'Semicolon'],
  83: ['Space', 'KeyF', 'Semicolon'],
  84: ['KeyF', 'Semicolon'],
  85: ['Semicolon'],
  86: ['Space', 'KeyD', 'KeyS', 'Semicolon'],
  87: ['Space', 'KeyF', 'KeyD', 'KeyS', 'KeyA', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon'],
  88: ['Space', 'KeyF', 'KeyD', 'KeyJ', 'KeyK', 'Semicolon'],
};

export const GROUPS: Record<TrainingGroup, readonly KeyId[]> = {
  cfbbeb: ['C', 'F', 'Bb', 'Eb'],
  abdbgbb: ['Ab', 'Db', 'Gb', 'B'],
  eadg: ['E', 'A', 'D', 'G'],
};

const spell = (letterIndex: number, midi: number): ScaleNote => {
  const letter = LETTERS[letterIndex % 7] ?? 'C';
  const natural = OFFSETS[letterIndex % 7] ?? 0;
  const octave = Math.round((midi - natural) / 12) - 1;
  const delta = midi - (12 * (octave + 1) + natural);
  const accidental = delta === 1 ? '♯' : delta === -1 ? '♭' : '';
  const keys = FINGERING[midi];
  if (!keys) throw new Error(String(midi));
  return {
    midi,
    letter,
    accidental,
    label: `${letter}${accidental}${octave}`,
    step: (letterIndex % 7) + 7 * (octave - 4),
    keys,
  };
};

const buildScale = (id: KeyId): Scale => {
  const tonicMidi = TONIC_MIDI[id];
  const tonicLetter = TONIC_LETTER[id];
  const notes: ScaleNote[] = [];
  for (let degree = 0; degree < 8; degree++) {
    notes.push(spell(tonicLetter + degree, tonicMidi + (MAJOR[degree] ?? 0)));
  }
  return { id, fifths: FIFTHS[id], notes };
};

export const SCALES: Record<KeyId, Scale> = {
  C: buildScale('C'),
  F: buildScale('F'),
  Bb: buildScale('Bb'),
  Eb: buildScale('Eb'),
  Ab: buildScale('Ab'),
  Db: buildScale('Db'),
  Gb: buildScale('Gb'),
  B: buildScale('B'),
  E: buildScale('E'),
  A: buildScale('A'),
  D: buildScale('D'),
  G: buildScale('G'),
};

export const isTrainingGroup = (value: string): value is TrainingGroup =>
  value === 'cfbbeb' || value === 'abdbgbb' || value === 'eadg';

export const keysForPlay = (group: TrainingGroup | null): readonly KeyId[] =>
  group ? GROUPS[group] : ['C'];

export const fingeringMask = (keys: readonly FluteKey[]): number => {
  let mask = 0;
  for (const key of keys) mask |= 1 << FLUTE_KEYS.indexOf(key);
  return mask;
};

export const maskHas = (mask: number, key: FluteKey): boolean =>
  (mask & (1 << FLUTE_KEYS.indexOf(key))) !== 0;

export const codeToKey = (code: string): FluteKey | null => {
  for (const key of FLUTE_KEYS) {
    if (key === code) return key;
  }
  return null;
};

export const soundingMidis = (ids: readonly KeyId[]): number[] => {
  const seen = new Set<number>();
  const midis: number[] = [];
  for (const id of ids) {
    for (const note of SCALES[id].notes) {
      if (seen.has(note.midi)) continue;
      seen.add(note.midi);
      midis.push(note.midi);
    }
  }
  return midis.sort((a, b) => a - b);
};

export const fluteSampleName = (midi: number): string => {
  const names = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const name = names[((midi % 12) + 12) % 12] ?? 'C';
  return `${name}${Math.floor(midi / 12) - 1}`;
};

export const fluteSampleUrl = (midi: number): string =>
  `https://gleitz.github.io/midi-js-soundfonts/MusyngKite/flute-mp3/${fluteSampleName(midi)}.mp3`;
