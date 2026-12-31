/**
 * 全モード共通のゲーム設定ストア (Zustand)
 */

import { createWithEqualityFn } from 'zustand/traditional';
import { devtools } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { normalizeWebKeyboardDisplayMode } from '@/utils/webKeyboardDisplayRange';
import { normalizeVoiceInputChannel } from '@/utils/pitchInput/voiceMicrophoneSupport';
import {
  DEFAULT_VOICE_RECOGNITION_MODE,
  normalizeVoiceRecognitionMode,
} from '@/utils/pitchInput/voiceRecognitionMode';
import {
  DEFAULT_NOTATION_INSTRUMENT_ID,
  NOTATION_OCTAVE_SHIFT_MAX,
  NOTATION_OCTAVE_SHIFT_MIN,
  normalizeNotationInstrumentId,
  clampNotationOctaveShift,
} from '@/utils/notationInstrument';
import type { GameSettings } from '@/types';
import { normalizePerformanceMode } from '@/utils/gamePerformanceMode';

const defaultSettings: GameSettings = {
  masterVolume: 0.8,
  musicVolume: 0.7,
  midiVolume: 0.8,
  soundEffectVolume: 0.8,
  bgmVolume: 0.7,
  playRootSound: true,
  rootSoundVolume: 0.7,
  notesSpeed: 1.0,
  playbackSpeed: 1.0,
  instrumentMode: 'piano',
  notationOctaveShift: 0,
  timingAdjustment: 0,
  showNoteNames: true,
  noteNameStyle: 'abc',
  simpleDisplayMode: true,
  showSheetMusic: true,
  sheetMusicChordsOnly: false,
  showFPS: false,
  showSeekbar: true,
  showHeader: true,
  viewportHeight: 600,
  pianoHeight: 80,
  inputMethod: 'midi',
  selectedMidiDevice: null,
  selectedAudioDevice: null,
  selectedAudioOutputDevice: 'default',
  transpose: 0,
  notationInstrumentId: DEFAULT_NOTATION_INSTRUMENT_ID,
  latencyAdjustment: 0,
  practiceGuide: 'key',
  performanceMode: 'standard',
  voiceSensitivity: 3,
  voiceRecognitionMode: DEFAULT_VOICE_RECOGNITION_MODE,
  voiceInputChannel: 1,
  voiceLowRegister: false,
  notationClefOverride: null,
  notationTranspositionOverride: null,
  webKeyboardDisplayMode: 'questionRangeFit',
};

const validateSettings = (
  settings: GameSettings,
): { valid: boolean; errors: string[]; normalized: GameSettings } => {
  const errors: string[] = [];
  const normalized: GameSettings = { ...settings };

  if (normalized.masterVolume < 0 || normalized.masterVolume > 1) {
    errors.push('マスター音量は0-1の範囲で設定してください');
    normalized.masterVolume = Math.max(0, Math.min(1, normalized.masterVolume));
  }

  if (normalized.musicVolume < 0 || normalized.musicVolume > 1) {
    errors.push('音楽音量は0-1の範囲で設定してください');
    normalized.musicVolume = Math.max(0, Math.min(1, normalized.musicVolume));
  }

  if (normalized.midiVolume < 0 || normalized.midiVolume > 1) {
    errors.push('MIDI音量は0-1の範囲で設定してください');
    normalized.midiVolume = Math.max(0, Math.min(1, normalized.midiVolume));
  }

  if (normalized.bgmVolume < 0 || normalized.bgmVolume > 1) {
    errors.push('BGM音量は0-1の範囲で設定してください');
    normalized.bgmVolume = Math.max(0, Math.min(1, normalized.bgmVolume));
  }

  if (normalized.notesSpeed < 0.1 || normalized.notesSpeed > 4.0) {
    errors.push('ノート速度は0.1-4.0の範囲で設定してください');
    normalized.notesSpeed = Math.max(0.1, Math.min(4.0, normalized.notesSpeed));
  }

  if (normalized.playbackSpeed < 0.1 || normalized.playbackSpeed > 3.0) {
    errors.push('再生速度は0.1-3.0の範囲で設定してください');
    normalized.playbackSpeed = Math.max(0.1, Math.min(3.0, normalized.playbackSpeed));
  }

  if (normalized.timingAdjustment < -1000 || normalized.timingAdjustment > 1000) {
    errors.push('タイミング調整は-1000ms〜+1000msの範囲で設定してください');
    normalized.timingAdjustment = Math.max(-1000, Math.min(1000, normalized.timingAdjustment));
  }

  if (normalized.transpose < -12 || normalized.transpose > 12) {
    errors.push('移調は-12〜+12半音の範囲で設定してください');
    normalized.transpose = Math.max(-12, Math.min(12, normalized.transpose));
  }

  if (
    normalized.notationOctaveShift < NOTATION_OCTAVE_SHIFT_MIN
    || normalized.notationOctaveShift > NOTATION_OCTAVE_SHIFT_MAX
  ) {
    errors.push(
      `記譜オクターブシフトは${NOTATION_OCTAVE_SHIFT_MIN}〜+${NOTATION_OCTAVE_SHIFT_MAX}オクターブの範囲で設定してください`,
    );
    normalized.notationOctaveShift = clampNotationOctaveShift(normalized.notationOctaveShift);
  }

  normalized.notationInstrumentId = normalizeNotationInstrumentId(normalized.notationInstrumentId);

  if (normalized.viewportHeight < 400 || normalized.viewportHeight > 1200) {
    errors.push('ビューポートの高さは400-1200pxの範囲で設定してください');
    normalized.viewportHeight = Math.max(400, Math.min(1200, normalized.viewportHeight));
  }

  if (normalized.pianoHeight < 80 || normalized.pianoHeight > 300) {
    errors.push('ピアノの高さは80-300pxの範囲で設定してください');
    normalized.pianoHeight = Math.max(80, Math.min(300, normalized.pianoHeight));
  }

  normalized.webKeyboardDisplayMode = normalizeWebKeyboardDisplayMode(normalized.webKeyboardDisplayMode);
  normalized.voiceInputChannel = normalizeVoiceInputChannel(normalized.voiceInputChannel);
  normalized.voiceSensitivity = Number.isFinite(normalized.voiceSensitivity)
    ? Math.max(1, Math.min(5, Math.round(normalized.voiceSensitivity)))
    : 3;
  normalized.voiceRecognitionMode = normalizeVoiceRecognitionMode(normalized.voiceRecognitionMode);
  normalized.performanceMode = normalizePerformanceMode(normalized.performanceMode);
  return {
    valid: errors.length === 0,
    errors,
    normalized,
  };
};

const shouldClearVoiceEchoCancellation = (
  previous: GameSettings,
  next: GameSettings,
): boolean => (
  previous.selectedAudioDevice !== next.selectedAudioDevice
  || previous.selectedAudioOutputDevice !== next.selectedAudioOutputDevice
  || (previous.voiceInputChannel ?? 1) !== (next.voiceInputChannel ?? 1)
  || (previous.inputMethod === 'voice' && next.inputMethod !== 'voice')
  || (next.voiceInputChannel ?? 1) > 1
);

interface GameStoreState {
  settings: GameSettings;
  settingsErrors: string[];
  /** 本体スピーカー使用時の手動エコーキャンセル。永続化しない。 */
  voiceEchoCancellation: boolean;
  setVoiceEchoCancellation: (enabled: boolean) => void;
  updateSettings: (settings: Partial<GameSettings>) => void;
  updateSettingsSafe: (settings: Partial<GameSettings>) => { success: boolean; errors: string[] };
  resetSettings: () => void;
  clearSettingsErrors: () => void;
}

export const useGameStore = createWithEqualityFn<GameStoreState>()(
  devtools(
    immer((set) => ({
      settings: defaultSettings,
      settingsErrors: [],
      voiceEchoCancellation: false,

      setVoiceEchoCancellation: (enabled) => {
        set((state) => {
          const channel = state.settings.voiceInputChannel ?? 1;
          state.voiceEchoCancellation = enabled
            && channel <= 1
            && state.settings.inputMethod === 'voice';
        });
      },

      updateSettings: (newSettings) => {
        set((state) => {
          const previous = state.settings;
          const validation = validateSettings({ ...state.settings, ...newSettings });
          state.settings = validation.normalized;
          if (shouldClearVoiceEchoCancellation(previous, validation.normalized)) {
            state.voiceEchoCancellation = false;
          }
          if (!validation.valid) {
            state.settingsErrors.push(...validation.errors);
          }
        });
      },

      updateSettingsSafe: (newSettings) => {
        const current = useGameStore.getState().settings;
        const validation = validateSettings({ ...current, ...newSettings });
        if (!validation.valid) {
          set((state) => {
            state.settingsErrors.push(...validation.errors);
          });
          return { success: false, errors: validation.errors };
        }
        set((state) => {
          state.settings = validation.normalized;
        });
        return { success: true, errors: [] };
      },

      resetSettings: () => {
        set((state) => {
          state.settings = { ...defaultSettings };
          state.settingsErrors = [];
          state.voiceEchoCancellation = false;
        });
      },

      clearSettingsErrors: () => {
        set((state) => {
          state.settingsErrors = [];
        });
      },
    })),
    { name: 'game-store' },
  ),
);

export const useSettings = () => useGameStore((state) => state.settings);

export const useSettingsValidation = () => {
  const updateSettingsSafe = useGameStore((state) => state.updateSettingsSafe);
  const clearSettingsErrors = useGameStore((state) => state.clearSettingsErrors);
  return { updateSettingsSafe, clearSettingsErrors };
};

export const stripRetiredVoiceSettings = (
  settings: {
    voiceEchoCancellation?: unknown;
    voiceOutputRoute?: unknown;
  },
): void => {
  delete settings.voiceEchoCancellation;
  delete settings.voiceOutputRoute;
};

const VOICE_SENSITIVITY_SCALE_V2_KEY = 'jazzify.voiceSensitivityScaleV2';

const migrateLegacyVoiceSensitivity = (legacyLevel: number): number => {
  if (!Number.isFinite(legacyLevel)) return 3;
  const rounded = Math.round(legacyLevel);
  if (rounded <= 2) return 1;
  if (rounded <= 4) return 2;
  if (rounded === 5) return 3;
  if (rounded <= 7) return 4;
  return 5;
};

if (typeof window !== 'undefined') {
  try {
    const saved = localStorage.getItem('gameSettings');
    const migratedScale = localStorage.getItem(VOICE_SENSITIVITY_SCALE_V2_KEY) === '1';
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<GameSettings> & {
        noteOctaveShift?: number;
        transposingInstrument?: string;
        voicePitchEngine?: unknown;
        voiceEchoCancellation?: unknown;
        voiceOutputRoute?: unknown;
      };
      if (typeof parsed.noteOctaveShift === 'number' && parsed.notationOctaveShift === undefined) {
        parsed.notationOctaveShift = parsed.noteOctaveShift;
      }
      if (!migratedScale && typeof parsed.voiceSensitivity === 'number') {
        parsed.voiceSensitivity = migrateLegacyVoiceSensitivity(parsed.voiceSensitivity);
      }
      delete parsed.noteOctaveShift;
      delete parsed.transposingInstrument;
      delete parsed.playbackSpeed;
      delete parsed.showSheetMusic;
      delete parsed.sheetMusicChordsOnly;
      delete parsed.voicePitchEngine;
      stripRetiredVoiceSettings(parsed);
      parsed.voiceRecognitionMode = normalizeVoiceRecognitionMode(parsed.voiceRecognitionMode);
      useGameStore.getState().updateSettings(parsed);
    }
    if (!migratedScale) {
      localStorage.setItem(VOICE_SENSITIVITY_SCALE_V2_KEY, '1');
    }
  } catch {
    /* ignore corrupt localStorage */
  }

  useGameStore.subscribe((state) => {
    const { playbackSpeed, showSheetMusic, sheetMusicChordsOnly, ...persist } = state.settings;
    try {
      localStorage.setItem('gameSettings', JSON.stringify(persist));
    } catch {
      /* ignore quota errors */
    }
  });
}
