import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';

export interface OsmdFeedbackTarget {
  id: string;
  measureNumber: number;
  /** One-based, in quarter notes, before swing or timing calibration. */
  beatStartInMeasure: number;
  partIndex: number;
  staff: number;
  voice?: number;
  count: number;
}

export interface OsmdBattleFeedback {
  bind(targets: readonly OsmdFeedbackTarget[]): void;
  hit(id: string): void;
  pulse(id: string, durationMs: number): void;
  stop(): void;
  reset(): void;
}

declare global {
  interface Window {
    createOsmdBattleFeedback(osmd: OpenSheetMusicDisplay): OsmdBattleFeedback;
  }
}
