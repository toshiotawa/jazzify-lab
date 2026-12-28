export const MIC_WAIT_MS = 8000;
const MIC_HOLD_MS = 200;
const METER_BARS = 10;

const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const;
const SOLFEGE = ['ド', 'ド♯', 'レ', 'レ♯', 'ミ', 'ファ', 'ファ♯', 'ソ', 'ソ♯', 'ラ', 'ラ♯', 'シ'] as const;

export interface MicHold {
  midi: number | null;
  heldMs: number;
  passed: boolean;
}

export const emptyMicHold = (): MicHold => ({ midi: null, heldMs: 0, passed: false });

export const nearestHeardMidi = (pitch: number): number => Math.round(pitch);

export const meterLevel = (rms: number): number => {
  if (!(rms > 0)) return 0;
  return Math.max(1, Math.min(METER_BARS, Math.round(Math.min(1, rms / 0.12) * METER_BARS)));
};

export const heardNoteLabel = (midi: number, locale: 'ja' | 'en'): string => {
  const index = ((midi % 12) + 12) % 12;
  const name = `${NOTE_NAMES[index] ?? 'C'}${Math.floor(midi / 12) - 1}`;
  if (locale !== 'ja') return name;
  return `${name} ${SOLFEGE[index] ?? 'ド'}`;
};

export const nextMicHold = (hold: MicHold, pitch: number | null, dtMs: number): MicHold => {
  if (hold.passed) return hold;
  if (pitch === null || !Number.isFinite(pitch) || !(dtMs > 0)) {
    return { midi: null, heldMs: 0, passed: false };
  }
  const midi = nearestHeardMidi(pitch);
  const heldMs = hold.midi === midi ? hold.heldMs + dtMs : dtMs;
  return { midi, heldMs, passed: heldMs >= MIC_HOLD_MS };
};

export const canSkipMicTest = (live: boolean, passed: boolean): boolean => live && passed;
