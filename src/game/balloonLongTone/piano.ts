const NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
const SAMPLE_STEP = 3;
const SAMPLE_LOW = 24;
const SAMPLE_HIGH = 96;
const BASE = 'https://gleitz.github.io/midi-js-soundfonts/MusyngKite/acoustic_grand_piano-mp3/';

export const pianoNoteName = (midi: number): string => {
  const name = NOTE_NAMES[((midi % 12) + 12) % 12] ?? 'C';
  return `${name}${Math.floor(midi / 12) - 1}`;
};

export const pianoSampleMidis = (): number[] => {
  const midis: number[] = [];
  for (let midi = SAMPLE_LOW; midi <= SAMPLE_HIGH; midi += SAMPLE_STEP) midis.push(midi);
  return midis;
};

export const pianoSamplesForSounding = (soundingMidis: readonly number[]): number[] => {
  const needed = new Set<number>();
  for (const midi of soundingMidis) needed.add(nearestPianoSample(midi));
  return [...needed].sort((a, b) => a - b);
};

export const nearestPianoSample = (midi: number, samples: readonly number[] = pianoSampleMidis()): number => {
  let best = samples[0] ?? SAMPLE_LOW;
  let distance = Math.abs(midi - best);
  for (const sample of samples) {
    const next = Math.abs(midi - sample);
    if (next < distance) {
      best = sample;
      distance = next;
    }
  }
  return best;
};

export const pianoPlaybackRate = (midi: number, sampleMidi: number): number =>
  2 ** ((midi - sampleMidi) / 12);

export const pianoSampleUrl = (midi: number): string => `${BASE}${pianoNoteName(midi)}.mp3`;
