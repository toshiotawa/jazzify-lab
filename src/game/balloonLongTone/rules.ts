/** Balloon long-tone rules. Written notes; transpose is written pitch to sounding pitch. */

export interface WrittenNote {
  midi: number;
  label: string;
  accidental: string;
  step: number;
}

export interface Instrument {
  id: string;
  label: string;
  transpose: number;
  low: number;
  high: number;
  clef: 'treble' | 'bass' | 'grand';
  demoOctave: number;
}

interface BalloonStyle {
  color: string;
  seconds: number;
  scale: number;
  light: string;
  base: string;
  dark: string;
}

const steps = 'CDEFGAB';
const offsets = [0, 2, 4, 5, 7, 9, 11];

export const balloons: BalloonStyle[] = [
  { color: '青', seconds: 3, scale: 0.72, light: '#6efaff', base: '#1eafff', dark: '#1846cd' },
  { color: '黄', seconds: 4, scale: 0.82, light: '#fffdbc', base: '#ffdb35', dark: '#e77405' },
  { color: '緑', seconds: 5, scale: 0.91, light: '#b4ffdb', base: '#33e49d', dark: '#008060' },
  { color: '赤', seconds: 6, scale: 1, light: '#ffbdc1', base: '#ff566a', dark: '#bf1049' },
];

// Written practice ranges, not absolute instrument limits. Other fields
// mirror notationInstrument.ts, folding octaveOffset into sounding pitch.
export const instruments: Instrument[] = [
  { id: 'piano', label: 'ピアノ / キーボード', transpose: 0, low: 48, high: 84, clef: 'grand', demoOctave: 4 },
  { id: 'concert_melody', label: '単音楽器（コンサートキー）', transpose: 0, low: 60, high: 79, clef: 'treble', demoOctave: 4 },
  { id: 'flute', label: 'フルート', transpose: 0, low: 60, high: 84, clef: 'treble', demoOctave: 5 },
  { id: 'oboe', label: 'オーボエ', transpose: 0, low: 58, high: 86, clef: 'treble', demoOctave: 4 },
  { id: 'violin', label: 'ヴァイオリン', transpose: 0, low: 55, high: 88, clef: 'treble', demoOctave: 4 },
  { id: 'guitar', label: 'ギター', transpose: -12, low: 52, high: 88, clef: 'treble', demoOctave: 4 },
  { id: 'ukulele', label: 'ウクレレ', transpose: 0, low: 60, high: 81, clef: 'treble', demoOctave: 4 },
  { id: 'trumpet_bb', label: 'トランペット in B♭', transpose: -2, low: 54, high: 79, clef: 'treble', demoOctave: 4 },
  { id: 'clarinet_bb', label: 'クラリネット in B♭', transpose: -2, low: 52, high: 84, clef: 'treble', demoOctave: 4 },
  { id: 'soprano_sax', label: 'ソプラノサックス in B♭', transpose: -2, low: 58, high: 89, clef: 'treble', demoOctave: 4 },
  { id: 'alto_sax', label: 'アルトサックス in E♭', transpose: -9, low: 58, high: 89, clef: 'treble', demoOctave: 4 },
  { id: 'tenor_sax', label: 'テナーサックス in B♭', transpose: -14, low: 58, high: 89, clef: 'treble', demoOctave: 4 },
  { id: 'baritone_sax', label: 'バリトンサックス in E♭', transpose: -21, low: 57, high: 89, clef: 'treble', demoOctave: 4 },
  { id: 'french_horn_f', label: 'ホルン in F', transpose: -7, low: 55, high: 79, clef: 'treble', demoOctave: 4 },
  { id: 'bass_clarinet_bb', label: 'バスクラリネット in B♭', transpose: -14, low: 51, high: 79, clef: 'treble', demoOctave: 4 },
  { id: 'trombone', label: 'トロンボーン', transpose: 0, low: 40, high: 70, clef: 'bass', demoOctave: 3 },
  { id: 'euphonium', label: 'ユーフォニアム', transpose: 0, low: 40, high: 70, clef: 'bass', demoOctave: 3 },
  { id: 'tuba', label: 'チューバ', transpose: 0, low: 28, high: 53, clef: 'bass', demoOctave: 2 },
  { id: 'cello', label: 'チェロ', transpose: 0, low: 36, high: 67, clef: 'bass', demoOctave: 3 },
  { id: 'bassoon', label: 'ファゴット', transpose: 0, low: 34, high: 64, clef: 'bass', demoOctave: 3 },
  { id: 'electric_bass', label: 'エレキベース', transpose: -12, low: 40, high: 67, clef: 'bass', demoOctave: 3 },
  { id: 'double_bass', label: 'コントラバス', transpose: -12, low: 40, high: 67, clef: 'bass', demoOctave: 3 },
];

export const parseNote = (raw: string): WrittenNote | null => {
  const match = /^([A-G])([#b♯♭]?)(-?\d)$/.exec(raw.trim());
  if (!match) return null;
  const letter = match[1];
  const mark = match[2];
  const octaveText = match[3];
  if (!letter || octaveText === undefined) return null;
  const degree = steps.indexOf(letter);
  const offset = offsets[degree];
  if (degree < 0 || offset === undefined) return null;
  const octave = Number(octaveText);
  const accidental = mark.replace('#', '♯').replace('b', '♭');
  const midi = 12 * (octave + 1) + offset + (accidental === '♯' ? 1 : accidental ? -1 : 0);
  if (midi < 0 || midi > 127) return null;
  return { midi, accidental, label: letter + accidental + octave, step: degree + 7 * (octave - 4) };
};

export const targets = (
  instrument: Instrument | string,
  category: string,
  notes: readonly (WrittenNote | null)[] = [],
): WrittenNote[] => {
  const preset = typeof instrument === 'string'
    ? instruments.find((item) => item.id === instrument)
    : instrument;
  if (!preset) return [];
  const { low, high, demoOctave } = preset;
  if (category === 'demo') {
    return ['C', 'D', 'E', 'F', 'G']
      .map((name) => parseNote(name + demoOctave))
      .filter((note): note is WrittenNote => note !== null && note.midi >= low && note.midi <= high);
  }
  if (!['white', 'black', 'mixed'].includes(category)) return [];

  // Keep the first DB spelling of each pitch class, even across B♯/C♭.
  const spellings = new Map<number, WrittenNote>();
  for (const note of notes) {
    if (!note) continue;
    const pc = note.midi % 12;
    if (category !== 'mixed' && offsets.includes(pc) !== (category === 'white')) continue;
    if (!spellings.has(pc)) spellings.set(pc, note);
  }
  const result: WrittenNote[] = [];
  for (let midi = low; midi <= high; midi++) {
    const note = spellings.get(midi % 12);
    if (!note) continue;
    const octave = 4 + Math.floor(note.step / 7) + (midi - note.midi) / 12;
    const spelled = parseNote(note.label[0] + note.accidental + octave);
    if (spelled) result.push(spelled);
  }
  return result;
};

export const matches = (
  pitch: number | null,
  midi: number,
  transpose: number,
  octaves: boolean,
): boolean => {
  if (pitch === null || !Number.isFinite(pitch)) return false;
  const delta = pitch - (midi + transpose);
  return Math.abs(octaves ? delta - 12 * Math.round(delta / 12) : delta) <= 0.5;
};

export const advance = (elapsed: number, seconds: number, correct: boolean, duration: number): number => {
  const value = elapsed + seconds * (correct ? 1 : -0.5);
  return value >= duration - 1e-9 ? duration : Math.max(0, value);
};

/** Cents from the written target after transposition. Octave folding matches `matches`. */
export const centsFromTarget = (
  pitch: number | null,
  midi: number,
  transpose: number,
  octaves: boolean,
): number | null => {
  if (pitch === null || !Number.isFinite(pitch)) return null;
  let delta = pitch - (midi + transpose);
  if (octaves) delta -= 12 * Math.round(delta / 12);
  return delta * 100;
};

// Normalized autocorrelation. Decimate to ~24 kHz and choose the first
// strong local peak close to the global maximum to reject subharmonics.
export const createDetector = (rate: number, size: number): ((samples: Float32Array) => number | null) => {
  const stride = Math.max(1, Math.floor(rate / 22000));
  const length = Math.floor(size / stride);
  const effective = rate / stride;
  const end = Math.min(Math.floor(length / 2), Math.ceil(effective / 35));
  const start = Math.max(2, Math.floor(effective / 4500));
  const windowSize = Math.min(end, length - end);
  const data = new Float32Array(length);
  const corr = new Float32Array(end + 1);
  return (samples) => {
    let mean = 0;
    for (let i = 0; i < length; i++) {
      let value = 0;
      for (let j = 0; j < stride; j++) value += samples[i * stride + j] ?? 0;
      data[i] = value / stride;
      mean += data[i];
    }
    mean /= length;
    let energy = 0;
    for (let i = 0; i < length; i++) {
      data[i] -= mean;
      energy += data[i] * data[i];
    }
    if (energy < length * 0.003 ** 2) return null;
    let best = 0;
    for (let lag = start - 1; lag <= end; lag++) {
      let dot = 0;
      let power = 0;
      for (let i = lag; i < windowSize + lag; i++) {
        const x = data[i] ?? 0;
        const y = data[i - lag] ?? 0;
        dot += x * y;
        power += x * x + y * y;
      }
      corr[lag] = 2 * dot / power;
      if (lag > start && (corr[lag - 1] ?? 0) > (corr[lag] ?? 0)) {
        best = Math.max(best, corr[lag - 1] ?? 0);
      }
    }
    for (let i = start; i < end; i++) {
      const a = corr[i - 1] ?? 0;
      const b = corr[i] ?? 0;
      const c = corr[i + 1] ?? 0;
      if (a < b && b >= c) {
        const offset = 0.5 * (a - c) / (a - 2 * b + c);
        if (b + 0.25 * (c - a) * offset < Math.max(0.78, best * 0.93)) continue;
        const lag = i + offset;
        return 69 + 12 * Math.log2(effective / lag / 440);
      }
    }
    return null;
  };
};
