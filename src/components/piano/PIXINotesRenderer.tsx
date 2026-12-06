import React, { useEffect, useRef } from 'react';
import type { ActiveNote } from '@/types';
import { pianoKeyboardTheme } from '@/theme/pianoKeyboardTheme';
import { getEffectiveCanvasDpr } from '@/utils/canvasOptimizations';
import { cn } from '@/utils/cn';
import { PianoKeyHoldCounter } from '@/utils/pianoKeyHoldCounter';
import { mapMidiToVisibleKeyboard } from '@/utils/webKeyboardDisplayRange';

type NoteNameStyle = 'off' | 'abc' | 'solfege';

interface RendererSettings {
  noteWidth: number;
  noteHeight: number;
  hitLineY: number;
  pianoHeight: number;
  noteSpeed: number;
  colors: {
    visible: string | number;
    visibleBlack: string | number;
    hit: string | number;
    missed: string | number;
    whiteKey: string | number;
    blackKey: string | number;
    activeKey: string | number;
    guideKey: string | number;
    correctKey: string | number; // 正解済み鍵盤の色
    voicingHintPending: string | number; // 耳コピヴォイシング: 未押下構成音ヒント
    voicingHintCompleted: string | number; // 耳コピヴォイシング: 押下済み構成音ヒント
    voicingHintReference: string | number; // 音程トレーニング: 基準音（灰色）
    background: string | number;
    // 右手/左手/両手ユニゾン色
    rightHand: string | number;
    rightHandBlack: string | number;
    leftHand: string | number;
    leftHandBlack: string | number;
    bothHands: string | number;
    bothHandsBlack: string | number;
  };
  noteNameStyle: NoteNameStyle;
  simpleDisplayMode: boolean;
  transpose: number;
  practiceGuide?: 'off' | 'key' | 'key_auto';
  showHitLine: boolean;
  viewportHeight: number;
  timingAdjustment: number;
}

interface PIXINotesRendererProps {
  width: number;
  height: number;
  minMidi?: number;
  maxMidi?: number;
  onReady?: (renderer: PIXINotesRendererInstance | null) => void;
  className?: string;
}

interface KeyGeometry {
  midi: number;
  isBlack: boolean;
  x: number;
  width: number;
  height: number;
}

interface PointerState {
  midi: number | null;
  pointerType: PointerEvent['pointerType'];
  startX: number;
  startY: number;
  isScrolling: boolean;
}

interface NoteRenderSnapshot {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

interface NoteVanishEffect {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  startedAtMs: number;
}

interface LaneFlashEffect {
  laneX: number;
  laneWidth: number;
  color: string;
  startedAtMs: number;
}

const MIN_MIDI = 21;
const MAX_MIDI = 108;
const TOTAL_WHITE_KEYS = 52;
const BLACK_KEY_OFFSETS = new Set([1, 3, 6, 8, 10]);
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTE_VANISH_EFFECT_DURATION_MS = 180;
const NOTE_VANISH_EFFECT_MAX_COUNT = 24;
const LANE_FLASH_DURATION_MS = 160;
const LANE_FLASH_MAX_COUNT = 16;

const JAPANESE_NOTE_MAP: Record<string, string> = {
  C: 'ド',
  'C#': 'ド#',
  'Cb': 'ド♭',
  'C##': 'ドx',
  'Cx': 'ドx',
  'Cbb': 'ド♭♭',
  D: 'レ',
  'D#': 'レ#',
  'Db': 'レ♭',
  'D##': 'レx',
  'Dx': 'レx',
  'Dbb': 'レ♭♭',
  E: 'ミ',
  'E#': 'ミ♯',
  'Eb': 'ミ♭',
  'E##': 'ミx',
  'Ex': 'ミx',
  'Ebb': 'ミ♭♭',
  F: 'ファ',
  'F#': 'ファ#',
  'Fb': 'ファ♭',
  'F##': 'ファx',
  'Fx': 'ファx',
  'Fbb': 'ファ♭♭',
  G: 'ソ',
  'G#': 'ソ#',
  'Gb': 'ソ♭',
  'G##': 'ソx',
  'Gx': 'ソx',
  'Gbb': 'ソ♭♭',
  A: 'ラ',
  'A#': 'ラ#',
  'Ab': 'ラ♭',
  'A##': 'ラx',
  'Ax': 'ラx',
  'Abb': 'ラ♭♭',
  B: 'シ',
  'B#': 'シ♯',
  'Bb': 'シ♭',
  'B##': 'シx',
  'Bx': 'シx',
  'Bbb': 'シ♭♭'
};

const JAPANESE_TO_ENGLISH_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(JAPANESE_NOTE_MAP).map(([english, japanese]) => [japanese, english])
);

const createDefaultSettings = (): RendererSettings => ({
  noteWidth: 28,
  noteHeight: 6,
  hitLineY: 0,
  pianoHeight: 80,
  noteSpeed: 400,
  colors: {
    visible: '#4A90E2',
    visibleBlack: '#2C5282',
    hit: '#48BB78',
    missed: '#E53E3E',
    whiteKey: pianoKeyboardTheme.whiteKeyBase,
    blackKey: pianoKeyboardTheme.blackKeyBase,
    activeKey: '#38BDF8', // 演奏中（入力中）— 未押下ヒントのオレンジと区別
    guideKey: '#22C55E',
    correctKey: '#EF4444',
    voicingHintPending: '#f39800',
    voicingHintCompleted: '#22c55e',
    voicingHintReference: '#9ca3af',
    background: '#05060A',
    // 右手: スカイブルー
    rightHand: '#93C5FD',
    rightHandBlack: '#60A5FA',
    // 左手: ローズピンク
    leftHand: '#F9A8D4',
    leftHandBlack: '#F472B6',
    // 両手ユニゾン: バイオレット
    bothHands: '#C4B5FD',
    bothHandsBlack: '#A78BFA',
  },
  noteNameStyle: 'off',
  simpleDisplayMode: false,
  transpose: 0,
  practiceGuide: 'off',
  showHitLine: true,
  viewportHeight: 600,
  timingAdjustment: 0
});

const toColor = (value: number | string): string => {
  if (typeof value === 'string') {
    return value;
  }
  return `#${value.toString(16).padStart(6, '0')}`;
};

export class PIXINotesRendererInstance {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width: number;
  private height: number;
  private pixelRatio: number;
  private destroyed = false;
  private noteBuffer: ActiveNote[] = [];
  private renderHandle: number | ReturnType<typeof setTimeout> | null = null;
  private renderPending = false;
  private settings: RendererSettings = createDefaultSettings();
  private colors = this.normalizeColors(this.settings.colors);
  private keyGeometries = new Map<number, KeyGeometry>();
  private whiteKeyOrder: number[] = [];
  private blackKeyOrder: number[] = [];
  private displayMinMidi = MIN_MIDI;
  private displayMaxMidi = MAX_MIDI;
  private highlightedKeys = new Set<number>();
  private guideHighlightedKeys = new Set<number>();
  private correctHighlightedKeys = new Set<number>(); // 正解済み鍵盤（赤色で保持）
  private voicingHintPendingKeys = new Set<number>(); // 耳コピヴォイシング: 未押下構成音ヒント
  private voicingHintCompletedKeys = new Set<number>(); // 耳コピヴォイシング: 押下済み構成音ヒント
  private voicingHintReferenceKeys = new Set<number>(); // 音程トレーニング: 基準音（灰色）
  /** OSMD バトル用: 判定距離別の未押下ヒント（単色 pending と排他） */
  private voicingHintPendingStrongKeys = new Set<number>();
  private voicingHintPendingMediumKeys = new Set<number>();
  private voicingHintPendingSoftKeys = new Set<number>();
  private pointerStates = new Map<number, PointerState>();
  private readonly keyHoldCounter = new PianoKeyHoldCounter();
  private onKeyPress?: (note: number, pointerKind: 'mouse' | 'touch' | 'pen') => void;
  private onKeyRelease?: (note: number, pointerKind: 'mouse' | 'touch' | 'pen') => void;
  private touchActionMode: 'pan-x' | 'none' = 'none';
  /** 入力イベント内で getBoundingClientRect しない（WebKit の同期レイアウト回避） */
  private cachedBounds = { left: 0, top: 0, width: 1, height: 1 };
  private boundsObserver: ResizeObserver | null = null;
  /** Pointer Events が使える環境では touch と pointer の二重登録を避ける */
  private readonly usePointerUnified: boolean =
    typeof globalThis !== 'undefined' && 'PointerEvent' in globalThis;
  private readonly onWindowResizeForBounds = (): void => {
    this.refreshCachedBounds();
  };
  private readonly onWindowScrollCaptureForBounds = (): void => {
    this.refreshCachedBounds();
  };
  private backgroundCanvas: HTMLCanvasElement | null = null;
  private backgroundNeedsUpdate = true;
  private chordText = '';
  private readonly noteRenderSnapshots = new Map<string, NoteRenderSnapshot>();
  private readonly noteRenderSnapshotIds = new Set<string>();
  // 🚀 GC最適化: vanishEffects をリングバッファに変更（shift() O(n) → O(1)）
  private readonly vanishEffects: NoteVanishEffect[] = new Array(NOTE_VANISH_EFFECT_MAX_COUNT);
  private vanishWriteIndex = 0;
  private vanishCount = 0;
  private readonly laneFlashEffects: LaneFlashEffect[] = new Array(LANE_FLASH_MAX_COUNT);
  private laneFlashWriteIndex = 0;
  private laneFlashCount = 0;
  
  // 🚀 パフォーマンス最適化: レンダリング頻度制御
  private lastRenderTime = 0;
  private readonly minRenderInterval = 16; // 16ms = 60FPS（安定性重視）
  private frameSkipCount = 0;
  private readonly maxFrameSkip = 1; // 最大1フレームスキップ（応答性向上）
  
  // 🚀 GC最適化: 一時オブジェクトのキャッシュ
  private readonly tempGradientCache = new Map<string, CanvasGradient>();

  constructor(canvas: HTMLCanvasElement, width: number, height: number) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Canvas 2D context is not available');
    }
    this.ctx = context;
    this.pixelRatio = getEffectiveCanvasDpr();
    this.width = width;
    this.height = height;
    this.settings.hitLineY = height - this.settings.pianoHeight;
    this.configureCanvasSize(width, height);
    this.recalculateKeyLayout();
    this.setupBoundsTracking();
    this.attachEvents();
  }

  updateNotes(notes: ActiveNote[], _currentTime?: number): void {
    if (this.destroyed) return;
    
    // 🚀 最適化: 配列長を調整してからコピー（GC削減）
    const newLen = notes.length;
    const bufLen = this.noteBuffer.length;
    
    if (bufLen !== newLen) {
      this.noteBuffer.length = newLen;
    }
    
    for (let i = 0; i < newLen; i += 1) {
      this.noteBuffer[i] = notes[i];
    }
    
    this.requestRender();
  }

  updateSettings(newSettings: Partial<RendererSettings>): void {
    if (this.destroyed) return;
    const mergedColors = { ...this.settings.colors, ...(newSettings.colors ?? {}) };
    const nextSettings = { ...this.settings, ...newSettings, colors: mergedColors };
    nextSettings.pianoHeight = Math.max(60, nextSettings.pianoHeight);
    nextSettings.hitLineY = this.height - nextSettings.pianoHeight;
    this.settings = nextSettings;
    this.colors = this.normalizeColors(nextSettings.colors);
    this.recalculateKeyLayout();
    this.backgroundNeedsUpdate = true;
    this.requestRender();
  }

  setChordDisplay(text: string): void {
    if (this.destroyed) {
      return;
    }
    if (this.chordText === text) {
      return;
    }
    this.chordText = text;
    this.requestRender();
  }

  resize(width: number, height: number): void {
    if (this.destroyed) return;
    this.width = width;
    this.height = height;
    this.settings.hitLineY = height - this.settings.pianoHeight;
    this.configureCanvasSize(width, height);
    this.recalculateKeyLayout();
    this.backgroundNeedsUpdate = true;
    this.requestRender();
  }

  setKeyboardRange(minMidi: number, maxMidi: number): void {
    if (this.destroyed) return;
    const nextMin = Math.max(MIN_MIDI, Math.min(MAX_MIDI, Math.round(minMidi)));
    const nextMax = Math.max(nextMin, Math.min(MAX_MIDI, Math.round(maxMidi)));
    if (this.displayMinMidi === nextMin && this.displayMaxMidi === nextMax) {
      return;
    }
    this.displayMinMidi = nextMin;
    this.displayMaxMidi = nextMax;
    this.recalculateKeyLayout();
    this.backgroundNeedsUpdate = true;
    this.requestRender();
  }

  setKeyCallbacks(
    onPress: (note: number, pointerKind: 'mouse' | 'touch' | 'pen') => void,
    onRelease: (note: number, pointerKind: 'mouse' | 'touch' | 'pen') => void
  ): void {
    this.onKeyPress = onPress;
    this.onKeyRelease = onRelease;
  }

  setTouchActionMode(mode: 'pan-x' | 'none'): void {
    this.touchActionMode = mode;
    this.canvas.style.touchAction = mode === 'none' ? 'none' : 'pan-x pinch-zoom';
  }

  highlightKey(midiNote: number, active: boolean): void {
    const clamped = this.clampMidi(midiNote);
    if (active) {
      this.highlightedKeys.add(clamped);
    } else {
      this.highlightedKeys.delete(clamped);
    }
    this.requestRender();
  }

  setGuideHighlightsByMidiNotes(midiNotes: number[]): void {
    const next = new Set<number>();
    midiNotes.forEach((note) => {
      const midi = this.clampMidi(note);
      next.add(midi);
    });
    this.applyGuideHighlights(next);
  }

  setGuideHighlightsByPitchClasses(pitchClasses: number[]): void {
    const normalized = new Set<number>();
    pitchClasses.forEach((pc) => {
      const safe = ((pc % 12) + 12) % 12;
      normalized.add(safe);
    });
    const target = new Set<number>();
    for (let midi = MIN_MIDI; midi <= MAX_MIDI; midi += 1) {
      if (normalized.has(midi % 12)) {
        target.add(midi);
      }
    }
    this.applyGuideHighlights(target);
  }

  /**
   * 正解済み鍵盤をMIDIノート番号で設定（赤色で表示保持）
   * Singleモード専用：正解した音のガイド位置のオクターブのみ光る
   */
  setCorrectHighlightsByMidiNotes(midiNotes: number[]): void {
    this.correctHighlightedKeys.clear();
    midiNotes.forEach((note) => {
      const midi = this.clampMidi(note);
      this.correctHighlightedKeys.add(midi);
    });
    this.requestRender();
  }

  /**
   * 正解済み鍵盤のハイライトをクリア
   */
  clearCorrectHighlights(): void {
    this.correctHighlightedKeys.clear();
    this.requestRender();
  }

  private setMatchesClampedList(target: Set<number>, values: readonly number[]): boolean {
    if (values.length === 0) return target.size === 0;
    if (target.size === 0) return false;
    let uniqueCount = 0;
    for (let i = 0; i < values.length; i += 1) {
      const clamped = this.clampMidi(values[i]);
      if (!target.has(clamped)) return false;
      let seenBefore = false;
      for (let j = 0; j < i; j += 1) {
        if (this.clampMidi(values[j]) === clamped) {
          seenBefore = true;
          break;
        }
      }
      if (!seenBefore) uniqueCount += 1;
    }
    return uniqueCount === target.size;
  }

  /**
   * 耳コピヴォイシング練習モード用の構成音ヒントを設定する。
   * pending = マリーゴールド、completed = 緑。判定はピッチクラスのため、
   * 別オクターブが押されても呼び出し元で completed に振り分けられる。
   */
  setVoicingHints(
    pendingMidiNotes: readonly number[],
    completedMidiNotes: readonly number[],
    referenceMidiNotes: readonly number[] = [],
  ): void {
    if (
      this.voicingHintPendingStrongKeys.size === 0
      && this.voicingHintPendingMediumKeys.size === 0
      && this.voicingHintPendingSoftKeys.size === 0
      && this.setMatchesClampedList(this.voicingHintPendingKeys, pendingMidiNotes)
      && this.setMatchesClampedList(this.voicingHintCompletedKeys, completedMidiNotes)
      && this.setMatchesClampedList(this.voicingHintReferenceKeys, referenceMidiNotes)
    ) {
      return;
    }
    this.voicingHintPendingStrongKeys.clear();
    this.voicingHintPendingMediumKeys.clear();
    this.voicingHintPendingSoftKeys.clear();
    this.voicingHintPendingKeys.clear();
    this.voicingHintCompletedKeys.clear();
    this.voicingHintReferenceKeys.clear();
    for (let i = 0; i < pendingMidiNotes.length; i += 1) {
      this.voicingHintPendingKeys.add(this.clampMidi(pendingMidiNotes[i]));
    }
    for (let i = 0; i < completedMidiNotes.length; i += 1) {
      this.voicingHintCompletedKeys.add(this.clampMidi(completedMidiNotes[i]));
    }
    for (let i = 0; i < referenceMidiNotes.length; i += 1) {
      this.voicingHintReferenceKeys.add(this.clampMidi(referenceMidiNotes[i]));
    }
    this.requestRender();
  }

  /**
   * OSMD バトル専用: 判定タイミングまでの距離に応じてマリンゴールドの不透明度を 3 段階で切り替える。
   * 呼び出し時に単色の `voicingHintPendingKeys` はクリアされる。
   */
  setVoicingHintsByIntensity(
    strongMidis: readonly number[],
    mediumMidis: readonly number[],
    softMidis: readonly number[],
    completedMidiNotes: readonly number[],
  ): void {
    if (
      this.voicingHintPendingKeys.size === 0
      && this.voicingHintReferenceKeys.size === 0
      && this.setMatchesClampedList(this.voicingHintPendingStrongKeys, strongMidis)
      && this.setMatchesClampedList(this.voicingHintPendingMediumKeys, mediumMidis)
      && this.setMatchesClampedList(this.voicingHintPendingSoftKeys, softMidis)
      && this.setMatchesClampedList(this.voicingHintCompletedKeys, completedMidiNotes)
    ) {
      return;
    }
    this.voicingHintPendingKeys.clear();
    this.voicingHintPendingStrongKeys.clear();
    this.voicingHintPendingMediumKeys.clear();
    this.voicingHintPendingSoftKeys.clear();
    this.voicingHintCompletedKeys.clear();
    this.voicingHintReferenceKeys.clear();
    for (let i = 0; i < strongMidis.length; i += 1) {
      this.voicingHintPendingStrongKeys.add(this.clampMidi(strongMidis[i]));
    }
    for (let i = 0; i < mediumMidis.length; i += 1) {
      this.voicingHintPendingMediumKeys.add(this.clampMidi(mediumMidis[i]));
    }
    for (let i = 0; i < softMidis.length; i += 1) {
      this.voicingHintPendingSoftKeys.add(this.clampMidi(softMidis[i]));
    }
    for (let i = 0; i < completedMidiNotes.length; i += 1) {
      this.voicingHintCompletedKeys.add(this.clampMidi(completedMidiNotes[i]));
    }
    this.requestRender();
  }

  clearVoicingHints(): void {
    if (
      this.voicingHintPendingKeys.size === 0
      && this.voicingHintCompletedKeys.size === 0
      && this.voicingHintReferenceKeys.size === 0
      && this.voicingHintPendingStrongKeys.size === 0
      && this.voicingHintPendingMediumKeys.size === 0
      && this.voicingHintPendingSoftKeys.size === 0
    ) {
      return;
    }
    this.voicingHintPendingKeys.clear();
    this.voicingHintCompletedKeys.clear();
    this.voicingHintReferenceKeys.clear();
    this.voicingHintPendingStrongKeys.clear();
    this.voicingHintPendingMediumKeys.clear();
    this.voicingHintPendingSoftKeys.clear();
    this.requestRender();
  }

  clearAllHighlights(): void {
    this.highlightedKeys.clear();
    this.guideHighlightedKeys.clear();
    this.correctHighlightedKeys.clear();
    this.voicingHintPendingKeys.clear();
    this.voicingHintCompletedKeys.clear();
    this.voicingHintReferenceKeys.clear();
    this.voicingHintPendingStrongKeys.clear();
    this.voicingHintPendingMediumKeys.clear();
    this.voicingHintPendingSoftKeys.clear();
    this.requestRender();
  }

  clearActiveHighlights(): void {
    this.highlightedKeys.clear();
    this.requestRender();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.teardownBoundsTracking();
    this.detachEvents();
    if (this.renderHandle !== null) {
      if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function' && typeof this.renderHandle === 'number') {
        window.cancelAnimationFrame(this.renderHandle);
      } else {
        clearTimeout(this.renderHandle as ReturnType<typeof setTimeout>);
      }
      this.renderHandle = null;
    }
    this.noteBuffer.length = 0;
    this.highlightedKeys.clear();
    this.guideHighlightedKeys.clear();
    this.correctHighlightedKeys.clear();
    this.voicingHintPendingKeys.clear();
    this.voicingHintCompletedKeys.clear();
    this.voicingHintReferenceKeys.clear();
    this.voicingHintPendingStrongKeys.clear();
    this.voicingHintPendingMediumKeys.clear();
    this.voicingHintPendingSoftKeys.clear();
    this.pointerStates.clear();
    this.keyHoldCounter.clear();
    this.backgroundCanvas = null;
    this.noteRenderSnapshots.clear();
    this.noteRenderSnapshotIds.clear();
    this.vanishWriteIndex = 0;
    this.vanishCount = 0;
    this.laneFlashWriteIndex = 0;
    this.laneFlashCount = 0;
  }

  get view(): HTMLCanvasElement {
    return this.canvas;
  }

  private configureCanvasSize(width: number, height: number): void {
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.canvas.width = Math.max(1, Math.floor(width * this.pixelRatio));
    this.canvas.height = Math.max(1, Math.floor(height * this.pixelRatio));
    this.ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    const whiteKeyCount = this.countWhiteKeysInDisplayRange();
    this.settings.noteWidth = width / Math.max(1, whiteKeyCount) - 2;
    this.refreshCachedBounds();
  }

  private countWhiteKeysInDisplayRange(): number {
    let count = 0;
    for (let midi = this.displayMinMidi; midi <= this.displayMaxMidi; midi += 1) {
      if (!BLACK_KEY_OFFSETS.has(((midi % 12) + 12) % 12)) {
        count += 1;
      }
    }
    return Math.max(1, count);
  }

  private refreshCachedBounds(): void {
    if (this.destroyed) return;
    const r = this.canvas.getBoundingClientRect();
    this.cachedBounds = {
      left: r.left,
      top: r.top,
      width: r.width > 0 ? r.width : 1,
      height: r.height > 0 ? r.height : 1,
    };
  }

  private setupBoundsTracking(): void {
    this.refreshCachedBounds();
    const win = this.canvas.ownerDocument?.defaultView;
    if (win) {
      win.addEventListener('resize', this.onWindowResizeForBounds);
      win.addEventListener('scroll', this.onWindowScrollCaptureForBounds, { capture: true });
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.boundsObserver = new ResizeObserver(() => {
        this.refreshCachedBounds();
      });
      this.boundsObserver.observe(this.canvas);
    }
  }

  private teardownBoundsTracking(): void {
    const win = this.canvas.ownerDocument?.defaultView;
    if (win) {
      win.removeEventListener('resize', this.onWindowResizeForBounds);
      win.removeEventListener('scroll', this.onWindowScrollCaptureForBounds, { capture: true });
    }
    if (this.boundsObserver) {
      this.boundsObserver.disconnect();
      this.boundsObserver = null;
    }
  }

  private clientToLocal(clientX: number, clientY: number): { x: number; y: number } {
    const { left, top, width, height } = this.cachedBounds;
    return {
      x: ((clientX - left) / width) * this.width,
      y: ((clientY - top) / height) * this.height,
    };
  }

  private normalizeColors(colors: RendererSettings['colors']): Record<keyof RendererSettings['colors'], string> {
    return {
      visible: toColor(colors.visible),
      visibleBlack: toColor(colors.visibleBlack),
      hit: toColor(colors.hit),
      missed: toColor(colors.missed),
      whiteKey: toColor(colors.whiteKey),
      blackKey: toColor(colors.blackKey),
      activeKey: toColor(colors.activeKey),
      guideKey: toColor(colors.guideKey),
      correctKey: toColor(colors.correctKey),
      voicingHintPending: toColor(colors.voicingHintPending),
      voicingHintCompleted: toColor(colors.voicingHintCompleted),
      voicingHintReference: toColor(colors.voicingHintReference),
      background: toColor(colors.background),
      rightHand: toColor(colors.rightHand),
      rightHandBlack: toColor(colors.rightHandBlack),
      leftHand: toColor(colors.leftHand),
      leftHandBlack: toColor(colors.leftHandBlack),
      bothHands: toColor(colors.bothHands),
      bothHandsBlack: toColor(colors.bothHandsBlack),
    };
  }

  private recalculateKeyLayout(): void {
    this.keyGeometries.clear();
    this.whiteKeyOrder = [];
    this.blackKeyOrder = [];
    const whiteKeyCount = this.countWhiteKeysInDisplayRange();
    const whiteWidth = this.width / whiteKeyCount;
    let whiteIndex = 0;
    for (let midi = this.displayMinMidi; midi <= this.displayMaxMidi; midi += 1) {
      const isBlack = BLACK_KEY_OFFSETS.has(((midi % 12) + 12) % 12);
      if (!isBlack) {
        const geometry: KeyGeometry = {
          midi,
          isBlack: false,
          x: whiteIndex * whiteWidth,
          width: whiteWidth,
          height: this.settings.pianoHeight
        };
        this.keyGeometries.set(midi, geometry);
        this.whiteKeyOrder.push(midi);
        whiteIndex += 1;
      }
    }
    const blackHeight = this.settings.pianoHeight * 0.6;
    for (let midi = this.displayMinMidi; midi <= this.displayMaxMidi; midi += 1) {
      if (!BLACK_KEY_OFFSETS.has(((midi % 12) + 12) % 12)) continue;
      const prev = this.findAdjacentWhite(midi, -1);
      const next = this.findAdjacentWhite(midi, 1);
      if (!prev || !next) continue;
      const blackWidth = prev.width * 0.6;
      const center = (prev.x + prev.width + next.x) / 2;
      const geometry: KeyGeometry = {
        midi,
        isBlack: true,
        x: center - blackWidth / 2,
        width: blackWidth,
        height: blackHeight
      };
      this.keyGeometries.set(midi, geometry);
      this.blackKeyOrder.push(midi);
    }
    this.backgroundNeedsUpdate = true;
  }

  private findAdjacentWhite(midi: number, direction: 1 | -1): KeyGeometry | null {
    let cursor = midi + direction;
    while (cursor >= this.displayMinMidi && cursor <= this.displayMaxMidi) {
      const isBlack = BLACK_KEY_OFFSETS.has(((cursor % 12) + 12) % 12);
      if (!isBlack) {
        return this.keyGeometries.get(cursor) ?? null;
      }
      cursor += direction;
    }
    return null;
  }

  private attachEvents(): void {
    const pointerOpts: AddEventListenerOptions = { passive: false };
    if (this.usePointerUnified) {
      this.canvas.addEventListener('pointerdown', this.handlePointerDown, pointerOpts);
      this.canvas.addEventListener('pointermove', this.handlePointerMove, pointerOpts);
      this.canvas.addEventListener('pointerup', this.handlePointerUp);
      this.canvas.addEventListener('pointercancel', this.handlePointerUp);
      this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
      this.canvas.addEventListener('lostpointercapture', this.handlePointerUp);
    } else {
      this.canvas.addEventListener('touchstart', this.handleTouchStart, { passive: false });
      this.canvas.addEventListener('touchmove', this.handleTouchMove, { passive: false });
      this.canvas.addEventListener('touchend', this.handleTouchEnd);
      this.canvas.addEventListener('touchcancel', this.handleTouchEnd);
      this.canvas.addEventListener('pointerdown', this.handlePointerDown);
      this.canvas.addEventListener('pointermove', this.handlePointerMove);
      this.canvas.addEventListener('pointerup', this.handlePointerUp);
      this.canvas.addEventListener('pointercancel', this.handlePointerUp);
      this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
      this.canvas.addEventListener('lostpointercapture', this.handlePointerUp);
    }
    this.canvas.addEventListener('contextmenu', this.preventContextMenu);
    this.canvas.style.touchAction = this.touchActionMode === 'none' ? 'none' : 'pan-x pinch-zoom';
  }

  private detachEvents(): void {
    if (this.usePointerUnified) {
      const pointerOpts: AddEventListenerOptions = { passive: false };
      this.canvas.removeEventListener('pointerdown', this.handlePointerDown, pointerOpts);
      this.canvas.removeEventListener('pointermove', this.handlePointerMove, pointerOpts);
      this.canvas.removeEventListener('pointerup', this.handlePointerUp);
      this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
      this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
      this.canvas.removeEventListener('lostpointercapture', this.handlePointerUp);
    } else {
      this.canvas.removeEventListener('touchstart', this.handleTouchStart);
      this.canvas.removeEventListener('touchmove', this.handleTouchMove);
      this.canvas.removeEventListener('touchend', this.handleTouchEnd);
      this.canvas.removeEventListener('touchcancel', this.handleTouchEnd);
      this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
      this.canvas.removeEventListener('pointermove', this.handlePointerMove);
      this.canvas.removeEventListener('pointerup', this.handlePointerUp);
      this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
      this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
      this.canvas.removeEventListener('lostpointercapture', this.handlePointerUp);
    }
    this.canvas.removeEventListener('contextmenu', this.preventContextMenu);
  }

    private preventContextMenu = (event: Event): void => {
      event.preventDefault();
    };

    private handleTouchStart = (event: TouchEvent): void => {
      if (this.destroyed) return;

      if (this.touchActionMode === 'none') {
        event.preventDefault();
      }

      this.ensureBoundsFreshForInput();
      const pointerType = 'touch';

      for (let i = 0; i < event.changedTouches.length; i++) {
        const touch = event.changedTouches[i];
        const { x, y } = this.clientToLocal(touch.clientX, touch.clientY);
        const midi = this.getKeyAtPosition(x, y);
        
        const state: PointerState = {
          midi,
          pointerType,
          startX: touch.clientX,
          startY: touch.clientY,
          isScrolling: false
        };
        
        this.pointerStates.set(touch.identifier, state);
        
        if (midi !== null) {
          this.acquireKeyHold(midi, 'touch');
        }
      }
    };

    private handleTouchMove = (event: TouchEvent): void => {
      if (this.destroyed) return;

      if (this.touchActionMode === 'none') {
        event.preventDefault();
      }

      for (let i = 0; i < event.changedTouches.length; i++) {
        const touch = event.changedTouches[i];
        const state = this.pointerStates.get(touch.identifier);
        
        if (!state) continue;
        if (state.isScrolling) continue;
        
        const deltaX = touch.clientX - state.startX;
        const deltaY = touch.clientY - state.startY;

        if (this.touchActionMode === 'pan-x'
          && Math.abs(deltaX) > 10
          && Math.abs(deltaX) > Math.abs(deltaY)) {
           if (state.midi !== null) {
             this.releaseKeyHold(state.midi, 'touch');
             state.midi = null;
           }
           state.isScrolling = true;
           continue;
        }

        const { x, y } = this.clientToLocal(touch.clientX, touch.clientY);
        const nextMidi = this.getKeyAtPosition(x, y);
        
        if (nextMidi === null || nextMidi === state.midi) {
          continue;
        }
        
        if (state.midi !== null) {
          this.releaseKeyHold(state.midi, 'touch');
        }
        
        state.midi = nextMidi;
        this.acquireKeyHold(nextMidi, 'touch');
      }
    };

    private handleTouchEnd = (event: TouchEvent): void => {
      if (this.destroyed) return;
      
      for (let i = 0; i < event.changedTouches.length; i++) {
        const touch = event.changedTouches[i];
        const state = this.pointerStates.get(touch.identifier);
        
        if (state) {
          if (state.midi !== null) {
            this.releaseKeyHold(state.midi, 'touch');
          }
          this.pointerStates.delete(touch.identifier);
        }
      }
    };

    private handlePointerDown = (event: PointerEvent): void => {
      if (this.destroyed) return;
      if (!this.usePointerUnified && event.pointerType === 'touch') return;

      if (this.touchActionMode === 'none' && event.pointerType === 'touch') {
        event.preventDefault();
      }

      this.ensureBoundsFreshForInput();
      const { x, y } = this.clientToLocal(event.clientX, event.clientY);
      const midi = this.getKeyAtPosition(x, y);
      const pointerType = event.pointerType || 'mouse';
      const kind: 'mouse' | 'touch' | 'pen' =
        pointerType === 'pen' ? 'pen' : pointerType === 'touch' ? 'touch' : 'mouse';
      const state: PointerState = {
        midi,
        pointerType,
        startX: event.clientX,
        startY: event.clientY,
        isScrolling: false
      };
      this.pointerStates.set(event.pointerId, state);
      if (midi !== null) {
        try {
          this.canvas.setPointerCapture(event.pointerId);
        } catch {
          // ignore
        }
        this.acquireKeyHold(midi, kind);
      }
    };

    private handlePointerMove = (event: PointerEvent): void => {
      if (this.destroyed) return;
      if (!this.usePointerUnified && event.pointerType === 'touch') return;

      if (this.touchActionMode === 'none' && event.pointerType === 'touch') {
        event.preventDefault();
      }

      const state = this.pointerStates.get(event.pointerId);
      if (!state || state.isScrolling) {
        return;
      }

      const deltaX = event.clientX - state.startX;
      const deltaY = event.clientY - state.startY;

      if (this.touchActionMode === 'pan-x'
        && Math.abs(deltaX) > 10
        && Math.abs(deltaX) > Math.abs(deltaY)) {
        if (state.midi !== null) {
          const releaseKind: 'mouse' | 'touch' | 'pen' =
            state.pointerType === 'pen' ? 'pen' : state.pointerType === 'touch' ? 'touch' : 'mouse';
          this.releaseKeyHold(state.midi, releaseKind);
          state.midi = null;
        }
        state.isScrolling = true;
        return;
      }

      const { x, y } = this.clientToLocal(event.clientX, event.clientY);
      const nextMidi = this.getKeyAtPosition(x, y);
      if (nextMidi === null || nextMidi === state.midi) {
        return;
      }
      const kind: 'mouse' | 'touch' | 'pen' =
        state.pointerType === 'pen' ? 'pen' : state.pointerType === 'touch' ? 'touch' : 'mouse';
      if (state.midi !== null) {
        this.releaseKeyHold(state.midi, kind);
      }
      state.midi = nextMidi;
      this.acquireKeyHold(nextMidi, kind);
    };

    private handlePointerUp = (event: PointerEvent): void => {
      if (!this.usePointerUnified && event.pointerType === 'touch') return;
      this.releasePointerState(event.pointerId, true);
    };

    private handlePointerLeave = (event: PointerEvent): void => {
      if (!this.usePointerUnified && event.pointerType === 'touch') return;
      if (this.canvas.hasPointerCapture(event.pointerId)) {
        return;
      }
      this.releasePointerState(event.pointerId, false);
    };

    private releasePointerState(pointerId: number, releaseCapture: boolean): void {
      const state = this.pointerStates.get(pointerId);
      if (!state) {
        return;
      }
      const kind: 'mouse' | 'touch' | 'pen' =
        state.pointerType === 'touch' ? 'touch' : state.pointerType === 'pen' ? 'pen' : 'mouse';
      if (state.midi !== null) {
        this.releaseKeyHold(state.midi, kind);
      }
      if (releaseCapture) {
        try {
          this.canvas.releasePointerCapture(pointerId);
        } catch {
          // ignore
        }
      }
      this.pointerStates.delete(pointerId);
    }

  private ensureBoundsFreshForInput(): void {
    if (this.cachedBounds.width <= 1 || this.cachedBounds.height <= 1) {
      this.refreshCachedBounds();
    }
  }

  private acquireKeyHold(midi: number, pointerKind: 'mouse' | 'touch' | 'pen'): void {
    if (this.keyHoldCounter.press(midi)) {
      this.highlightKey(midi, true);
      this.onKeyPress?.(midi, pointerKind);
    }
  }

  private releaseKeyHold(midi: number, pointerKind: 'mouse' | 'touch' | 'pen'): void {
    if (this.keyHoldCounter.release(midi)) {
      this.highlightKey(midi, false);
      this.onKeyRelease?.(midi, pointerKind);
    }
  }

    private getKeyAtPosition(x: number, y: number): number | null {
      if (y < this.settings.hitLineY) return null;
      for (const midi of this.blackKeyOrder) {
        const geometry = this.keyGeometries.get(midi);
        if (!geometry) continue;
        const top = this.settings.hitLineY;
        const bottom = top + geometry.height;
        if (x >= geometry.x && x <= geometry.x + geometry.width && y >= top && y <= bottom) {
          return midi;
        }
      }
      for (const midi of this.whiteKeyOrder) {
        const geometry = this.keyGeometries.get(midi);
        if (!geometry) continue;
        const top = this.settings.hitLineY;
        const bottom = this.height;
        if (x >= geometry.x && x <= geometry.x + geometry.width && y >= top && y <= bottom) {
          return midi;
        }
      }
      return null;
    }

  private requestRender(): void {
    if (this.renderPending || this.destroyed) {
      return;
    }
    this.renderPending = true;
    const raf =
      typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame.bind(window)
        : (callback: FrameRequestCallback) => setTimeout(() => callback(performance.now()), 1000 / 60);
    this.renderHandle = raf(this.renderLoop);
  }

  /**
   * 🚀 スロットル付きレンダリングリクエスト（最適化版）
   * - 連続スキップ制限を緩和しつつ、安定した60FPSを維持
   * - GC圧を最小化
   */
  private requestRenderThrottled(): void {
    if (this.renderPending || this.destroyed) {
      return;
    }
    
    const now = performance.now();
    const elapsed = now - this.lastRenderTime;
    
    // 60FPS（16ms）を維持しつつ、必要に応じてスキップ
    if (elapsed < this.minRenderInterval) {
      this.frameSkipCount += 1;
      // 最大1フレームスキップ後は強制レンダリング
      if (this.frameSkipCount <= this.maxFrameSkip) {
        return;
      }
    }
    
    this.frameSkipCount = 0;
    this.lastRenderTime = now;
    this.requestRender();
  }

  private renderLoop = (): void => {
    this.renderPending = false;
    this.renderHandle = null;
    if (this.destroyed) return;
    this.drawFrame();
  };

  /**
   * 🚀 最適化版: フレーム描画
   * - unifiedFrameController の参照を削除（オーバーヘッド削減）
   * - Canvas 操作の最適化
   */
  private drawFrame(): void {
    if (this.backgroundNeedsUpdate) {
      this.renderStaticLayers();
      this.backgroundNeedsUpdate = false;
    }
    
    const ctx = this.ctx;
    
    // 🚀 save/restore を削減し、直接 transform 設定
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    
    if (this.backgroundCanvas) {
      ctx.drawImage(this.backgroundCanvas, 0, 0, this.width, this.height);
    } else {
      ctx.fillStyle = this.colors.background;
      ctx.fillRect(0, 0, this.width, this.height);
    }
    
    if (this.settings.showHitLine) {
      this.drawHitLine(ctx);
    }
    this.drawNotes(ctx);
    this.drawVanishEffects(ctx, performance.now());
    this.drawKeyHighlights(ctx);
    this.drawChordOverlay(ctx);
  }

    private renderStaticLayers(): void {
      if (typeof document === 'undefined') return;
      const canvas = document.createElement('canvas');
      canvas.width = this.canvas.width;
      canvas.height = this.canvas.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
      const gradient = ctx.createLinearGradient(0, 0, 0, this.height - this.settings.pianoHeight);
      gradient.addColorStop(0, '#020617');
      gradient.addColorStop(1, '#0f172a');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, this.width, this.height - this.settings.pianoHeight);
      this.drawGuideLanes(ctx);
      ctx.fillStyle = pianoKeyboardTheme.pianoBaseBand;
      ctx.fillRect(0, this.settings.hitLineY, this.width, this.settings.pianoHeight);
      this.drawStaticKeys(ctx);
      this.backgroundCanvas = canvas;
    }

    private drawGuideLanes(ctx: CanvasRenderingContext2D): void {
      const laneHeight = this.settings.hitLineY;
      if (laneHeight <= 0) {
        return;
      }
      const evenLaneColor = 'rgba(15,23,42,0.18)';
      const oddLaneColor = 'rgba(15,23,42,0.12)';
      this.whiteKeyOrder.forEach((midi, index) => {
        const key = this.keyGeometries.get(midi);
        if (!key) return;
        ctx.fillStyle = index % 2 === 0 ? evenLaneColor : oddLaneColor;
        ctx.fillRect(key.x, 0, key.width, laneHeight);
      });

      const accentSourceNotes = new Set(['B', 'E']);
        const boundaryColor = 'rgba(248,250,252,0.12)';
      for (let i = 0; i < this.whiteKeyOrder.length - 1; i += 1) {
        const currentMidi = this.whiteKeyOrder[i];
        const key = this.keyGeometries.get(currentMidi);
        if (!key) continue;
        const boundaryX = key.x + key.width;
        const nextKey = this.keyGeometries.get(this.whiteKeyOrder[i + 1]);
        const referenceWidth = nextKey ? Math.min(key.width, nextKey.width) : key.width;
        const baseWidth = Math.max(1.5, referenceWidth * 0.055);
        ctx.fillStyle = boundaryColor;
        ctx.fillRect(boundaryX - baseWidth / 2, 0, baseWidth, laneHeight);

        const noteName = NOTE_NAMES[currentMidi % 12];
        if (accentSourceNotes.has(noteName)) {
          const accentWidth = Math.max(baseWidth * 2.5, 2);
          ctx.fillStyle = 'rgba(56,189,248,0.22)';
          ctx.fillRect(boundaryX - accentWidth / 2, 0, accentWidth, laneHeight);
        }
      }
    }

  private drawStaticKeys(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.strokeStyle = pianoKeyboardTheme.keySeparatorStroke;
    ctx.lineWidth = 1;
    for (const midi of this.whiteKeyOrder) {
      const key = this.keyGeometries.get(midi);
      if (!key) continue;
      const keyTop = this.settings.hitLineY;
      const keyBottom = keyTop + this.settings.pianoHeight;
      const radius = Math.min(6, key.width * 0.25);
      const whiteGradient = ctx.createLinearGradient(key.x, keyTop, key.x, keyBottom);
      whiteGradient.addColorStop(0, pianoKeyboardTheme.whiteKeyGradientTop);
      whiteGradient.addColorStop(0.45, pianoKeyboardTheme.whiteKeyGradientMid);
      whiteGradient.addColorStop(1, pianoKeyboardTheme.whiteKeyGradientBottom);
      ctx.save();
      ctx.beginPath();
      this.drawRoundedRectPath(ctx, key.x, keyTop, key.width, this.settings.pianoHeight, radius);
      ctx.closePath();
      ctx.fillStyle = whiteGradient;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = pianoKeyboardTheme.whiteKeyHighlightGloss;
      ctx.fillRect(key.x + 0.5, keyTop + 1, key.width - 1, 1.5);
      ctx.fillStyle = pianoKeyboardTheme.whiteKeySideShadow;
      ctx.fillRect(key.x + key.width - 1.4, keyTop + 4, 1.4, this.settings.pianoHeight - 8);
      ctx.restore();
      ctx.strokeStyle = pianoKeyboardTheme.keySeparatorStroke;
      ctx.stroke();
      
      // 白鍵の音名表示（noteNameStyle設定に従う）
      if (this.settings.noteNameStyle !== 'off') {
        const noteName = NOTE_NAMES[midi % 12];
        // solfegeの場合は日本語表記、abcの場合は英語表記（オクターブ番号なし）
        let displayName: string;
        if (this.settings.noteNameStyle === 'solfege') {
          displayName = JAPANESE_NOTE_MAP[noteName] || noteName;
        } else {
          displayName = noteName;
        }
        const fontSize = Math.max(8, Math.min(12, key.width * 0.5));
        ctx.font = `${fontSize}px 'Inter', sans-serif`;
        ctx.fillStyle = pianoKeyboardTheme.noteNameLabel;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(displayName, key.x + key.width / 2, keyBottom - 4);
      }
      
      ctx.restore();
    }
    for (const midi of this.blackKeyOrder) {
      const key = this.keyGeometries.get(midi);
      if (!key) continue;
      const keyTop = this.settings.hitLineY;
      const keyBottom = keyTop + key.height;
      const radius = Math.min(6, key.width * 0.45);
      const blackGradient = ctx.createLinearGradient(key.x, keyTop, key.x + key.width, keyBottom);
      blackGradient.addColorStop(0, pianoKeyboardTheme.blackKeyGradientTop);
      blackGradient.addColorStop(0.5, pianoKeyboardTheme.blackKeyGradientMid);
      blackGradient.addColorStop(1, pianoKeyboardTheme.blackKeyGradientBottom);
      ctx.save();
      ctx.beginPath();
      this.drawRoundedRectPath(ctx, key.x, keyTop, key.width, key.height, radius);
      ctx.closePath();
      ctx.fillStyle = blackGradient;
      ctx.fill();
      ctx.save();
      ctx.clip();
      const glossHeight = Math.min(6, key.height * 0.35);
      ctx.fillStyle = pianoKeyboardTheme.blackKeyGloss;
      ctx.fillRect(key.x + 1, keyTop + 1, key.width - 2, glossHeight);
      const sideHighlightWidth = Math.max(1, key.width * 0.22);
      ctx.fillStyle = pianoKeyboardTheme.blackKeySideHighlight;
      ctx.fillRect(key.x + 0.5, keyTop + 2, sideHighlightWidth, key.height - 4);
      ctx.fillStyle = pianoKeyboardTheme.blackKeyBottomShadow;
      ctx.fillRect(key.x + 0.5, keyBottom - 3, key.width - 1, 3);
      ctx.restore();
      ctx.strokeStyle = pianoKeyboardTheme.blackKeyStroke;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawRoundedRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number
  ): void {
    const r = Math.max(0, Math.min(radius, width / 2, height / 2));
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
  }

  private drawHitLine(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, this.settings.hitLineY);
    ctx.lineTo(this.width, this.settings.hitLineY);
    ctx.stroke();
    ctx.restore();
  }

  private drawNotes(ctx: CanvasRenderingContext2D): void {
    const snapshotIds = this.noteRenderSnapshotIds;
    snapshotIds.clear();

    for (let i = 0; i < this.noteBuffer.length; i += 1) {
      const note = this.noteBuffer[i];
      if (!note || note.state === 'completed' || note.state === 'hit') continue;
      const geometry = this.getGeometryForPitch(note.pitch);
      if (!geometry) continue;
      const noteY = note.y ?? this.settings.hitLineY;
      if (noteY < -100 || noteY > this.height + 100) continue;
      const width = geometry.isBlack ? geometry.width * 0.7 : geometry.width * 0.9;
      const height = this.settings.noteHeight;
      const x = geometry.x + geometry.width / 2 - width / 2;
      const y = noteY - height;
      const noteColor = this.getStateColor(note.state, geometry.isBlack, note.hand);
      ctx.fillStyle = noteColor;
      ctx.fillRect(x, y, width, height);
      if (note.state === 'missed') {
        ctx.strokeStyle = 'rgba(248,113,113,0.5)';
        ctx.strokeRect(x, y, width, height);
      }
      const label = this.getNoteLabel(note);
      if (label) {
        ctx.fillStyle = '#f8fafc';
        ctx.font = `${Math.max(10, width * 0.4)}px 'Inter', 'Noto Sans JP', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(label, geometry.x + geometry.width / 2, y - 2);
      }

      snapshotIds.add(note.id);
      const snapshot = this.noteRenderSnapshots.get(note.id);
      if (snapshot) {
        snapshot.x = x;
        snapshot.y = y;
        snapshot.width = width;
        snapshot.height = height;
        snapshot.color = noteColor;
      } else {
        this.noteRenderSnapshots.set(note.id, {
          x,
          y,
          width,
          height,
          color: noteColor,
        });
      }
    }

    if (this.noteRenderSnapshots.size === 0) {
      return;
    }
    for (const [noteId, snapshot] of this.noteRenderSnapshots) {
      if (snapshotIds.has(noteId)) {
        continue;
      }
      const isMissed = snapshot.color === this.colors.missed;
      this.pushVanishEffect(snapshot, !isMissed);
      this.noteRenderSnapshots.delete(noteId);
    }
  }

  private pushVanishEffect(snapshot: NoteRenderSnapshot, triggerLaneFlash = true): void {
    const now = performance.now();
    const idx = this.vanishWriteIndex;
    const existing = this.vanishEffects[idx];
    if (existing) {
      existing.x = snapshot.x;
      existing.y = snapshot.y;
      existing.width = snapshot.width;
      existing.height = snapshot.height;
      existing.color = snapshot.color;
      existing.startedAtMs = now;
    } else {
      this.vanishEffects[idx] = {
        x: snapshot.x,
        y: snapshot.y,
        width: snapshot.width,
        height: snapshot.height,
        color: snapshot.color,
        startedAtMs: now,
      };
    }
    this.vanishWriteIndex = (idx + 1) % NOTE_VANISH_EFFECT_MAX_COUNT;
    if (this.vanishCount < NOTE_VANISH_EFFECT_MAX_COUNT) {
      this.vanishCount += 1;
    }

    if (triggerLaneFlash) {
      this.pushLaneFlash(snapshot.x, snapshot.width, snapshot.color, now);
    }
  }

  private pushLaneFlash(x: number, width: number, color: string, now: number): void {
    const fi = this.laneFlashWriteIndex;
    const ef = this.laneFlashEffects[fi];
    if (ef) {
      ef.laneX = x;
      ef.laneWidth = width;
      ef.color = color;
      ef.startedAtMs = now;
    } else {
      this.laneFlashEffects[fi] = { laneX: x, laneWidth: width, color, startedAtMs: now };
    }
    this.laneFlashWriteIndex = (fi + 1) % LANE_FLASH_MAX_COUNT;
    if (this.laneFlashCount < LANE_FLASH_MAX_COUNT) {
      this.laneFlashCount += 1;
    }
  }

  private drawVanishEffects(ctx: CanvasRenderingContext2D, nowMs: number): void {
    if (this.vanishCount === 0 && this.laneFlashCount === 0) {
      return;
    }
    ctx.save();

    // レーンフラッシュ（ノーツ背後のレーン列が一瞬光る）
    let flashActive = 0;
    if (this.laneFlashCount > 0) {
      const hitY = this.settings.hitLineY;
      for (let i = 0; i < LANE_FLASH_MAX_COUNT; i += 1) {
        const fl = this.laneFlashEffects[i];
        if (!fl) continue;
        const elapsed = nowMs - fl.startedAtMs;
        if (elapsed >= LANE_FLASH_DURATION_MS) continue;
        flashActive += 1;
        const p = elapsed / LANE_FLASH_DURATION_MS;
        const alpha = (1 - p * p) * 0.18;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = fl.color;
        ctx.fillRect(fl.laneX, 0, fl.laneWidth, hitY);
      }
      if (flashActive === 0) {
        this.laneFlashCount = 0;
      }
    }

    // ノーツ消失エフェクト（拡散フェード）
    let vanishActive = 0;
    for (let i = 0; i < NOTE_VANISH_EFFECT_MAX_COUNT; i += 1) {
      const effect = this.vanishEffects[i];
      if (!effect) continue;
      const elapsed = nowMs - effect.startedAtMs;
      if (elapsed >= NOTE_VANISH_EFFECT_DURATION_MS) continue;
      vanishActive += 1;
      const progress = elapsed / NOTE_VANISH_EFFECT_DURATION_MS;
      const expand = effect.width * progress * 0.3;
      const drawWidth = Math.max(1, effect.width + expand * 2);
      const drawHeight = Math.max(1, effect.height * (1 - progress * 0.3));
      const drawX = effect.x - expand;
      const drawY = effect.y + (effect.height - drawHeight) * 0.5;
      ctx.globalAlpha = (1 - progress) * 0.45;
      ctx.fillStyle = effect.color;
      ctx.fillRect(drawX, drawY, drawWidth, drawHeight);
    }
    if (vanishActive === 0) {
      this.vanishCount = 0;
    }

    ctx.restore();
  }

  private drawKeyHighlights(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    const top = this.settings.hitLineY;
    const height = this.settings.pianoHeight;
    const blackKeyHeight = height * 0.6;
    
    const drawHighlight = (midi: number, color: string, alpha?: number): void => {
      const geometry = this.keyGeometries.get(midi);
      if (!geometry) return;
      const keyTop = top;
      
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha ?? (geometry.isBlack ? 0.55 : 0.35);
      
      if (geometry.isBlack) {
        // 黒鍵はそのまま矩形で描画
        ctx.fillRect(geometry.x, keyTop, geometry.width, geometry.height);
      } else {
        // 白鍵は黒鍵を避けた形状で描画
        // 隣接する黒鍵を取得
        const prevBlack = this.keyGeometries.get(midi - 1);
        const nextBlack = this.keyGeometries.get(midi + 1);
        const hasLeftBlack = prevBlack?.isBlack ?? false;
        const hasRightBlack = nextBlack?.isBlack ?? false;
        
        // 白鍵の下部（黒鍵より下）は常に全幅
        const lowerTop = keyTop + blackKeyHeight;
        const lowerHeight = height - blackKeyHeight;
        ctx.fillRect(geometry.x, lowerTop, geometry.width, lowerHeight);
        
        // 白鍵の上部（黒鍵の高さ部分）は黒鍵を避けて描画
        if (!hasLeftBlack && !hasRightBlack) {
          // 両隣に黒鍵がない（AとEの場合など）：全幅で描画
          ctx.fillRect(geometry.x, keyTop, geometry.width, blackKeyHeight);
        } else if (hasLeftBlack && hasRightBlack) {
          // 両隣に黒鍵がある（D, G, Aなど）：中央部分のみ
          const leftBlackRight = prevBlack!.x + prevBlack!.width;
          const rightBlackLeft = nextBlack!.x;
          const upperX = leftBlackRight;
          const upperWidth = rightBlackLeft - leftBlackRight;
          if (upperWidth > 0) {
            ctx.fillRect(upperX, keyTop, upperWidth, blackKeyHeight);
          }
        } else if (hasLeftBlack) {
          // 左側のみ黒鍵がある（EとBなど）：右側を描画
          const leftBlackRight = prevBlack!.x + prevBlack!.width;
          const upperX = leftBlackRight;
          const upperWidth = geometry.x + geometry.width - leftBlackRight;
          if (upperWidth > 0) {
            ctx.fillRect(upperX, keyTop, upperWidth, blackKeyHeight);
          }
        } else if (hasRightBlack) {
          // 右側のみ黒鍵がある（CとFなど）：左側を描画
          const rightBlackLeft = nextBlack!.x;
          const upperWidth = rightBlackLeft - geometry.x;
          if (upperWidth > 0) {
            ctx.fillRect(geometry.x, keyTop, upperWidth, blackKeyHeight);
          }
        }
      }
      
      ctx.globalAlpha = 1;
    };
    // ガイドハイライト（緑色）
    this.guideHighlightedKeys.forEach((midi) => drawHighlight(midi, this.colors.guideKey));
    // 音程トレーニング: 基準音（灰色）。オレンジ／緑より下に描画する
    this.voicingHintReferenceKeys.forEach((midi) => drawHighlight(midi, this.colors.voicingHintReference, 0.7));
    // OSMD: 判定距離別マリーゴールド（不透明度のみ切り替え）
    this.voicingHintPendingStrongKeys.forEach((midi) => drawHighlight(midi, this.colors.voicingHintPending, 0.85));
    this.voicingHintPendingMediumKeys.forEach((midi) => drawHighlight(midi, this.colors.voicingHintPending, 0.55));
    this.voicingHintPendingSoftKeys.forEach((midi) => drawHighlight(midi, this.colors.voicingHintPending, 0.3));
    // 耳コピヴォイシング: 未押下構成音ヒント（マリーゴールド）
    this.voicingHintPendingKeys.forEach((midi) => drawHighlight(midi, this.colors.voicingHintPending, 0.7));
    // 耳コピヴォイシング: 押下済み構成音ヒント（緑）
    this.voicingHintCompletedKeys.forEach((midi) => drawHighlight(midi, this.colors.voicingHintCompleted, 0.7));
    // 正解済みハイライト（赤色）- ガイドより上に描画
    this.correctHighlightedKeys.forEach((midi) => drawHighlight(midi, this.colors.correctKey, 0.6));
    // アクティブハイライト（水色・入力中）- 最前面
    this.highlightedKeys.forEach((midi) => {
      drawHighlight(
        mapMidiToVisibleKeyboard(midi, this.displayMinMidi, this.displayMaxMidi),
        this.colors.activeKey,
      );
    });
    ctx.restore();
  }

  private drawChordOverlay(ctx: CanvasRenderingContext2D): void {
    if (!this.chordText) {
      return;
    }
    ctx.save();
    const fontSize = Math.max(24, this.width * 0.03);
    const paddingX = fontSize * 0.6;
    const paddingY = fontSize * 0.4;
    ctx.font = `600 ${fontSize}px 'Inter', 'Noto Sans JP', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textWidth = ctx.measureText(this.chordText).width;
    const boxWidth = textWidth + paddingX * 2;
    const boxHeight = fontSize + paddingY * 2;
    const boxX = Math.max(16, (this.width - boxWidth) / 2);
    const boxY = Math.max(24, this.height * 0.12);
    ctx.fillStyle = 'rgba(2,6,23,0.7)';
    ctx.beginPath();
    this.drawRoundedRectPath(ctx, boxX, boxY, boxWidth, boxHeight, Math.min(18, boxHeight / 2));
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(this.chordText, this.width / 2, boxY + boxHeight / 2);
    ctx.restore();
  }

  private getStateColor(state: ActiveNote['state'], _isBlack: boolean, hand?: ActiveNote['hand']): string {
    if (state === 'hit' || state === 'good' || state === 'perfect') {
      return this.colors.hit;
    }
    if (state === 'missed') {
      return this.colors.missed;
    }
    // hand 情報でのみ色分け（白鍵/黒鍵での色分けは行わない）
    if (hand === 'left') {
      return this.colors.leftHandBlack;
    }
    if (hand === 'both') {
      return this.colors.bothHandsBlack;
    }
    // 'right' またはデフォルト
    return this.colors.rightHandBlack;
  }

  private getNoteLabel(note: ActiveNote): string | null {
    if (this.settings.noteNameStyle === 'off') return null;
    const baseName = this.resolveNoteName(note);
    if (!baseName) return null;
    if (this.settings.noteNameStyle === 'solfege') {
      return this.toSolfege(baseName);
    }
    return baseName;
  }

  private resolveNoteName(note: ActiveNote): string | null {
    // noteName はストア側で移調済みXMLから正しい異名同音で設定されるため優先使用
    const preferredName = note.noteName ? this.trimOctave(note.noteName) : null;
    const englishName = preferredName
      ? this.normalizeToEnglish(preferredName)
      : this.midiToNoteName(note.pitch + this.settings.transpose);
    if (!englishName) return null;
    if (this.settings.simpleDisplayMode) {
      return this.simplifyNoteName(englishName);
    }
    return englishName;
  }

  private normalizeToEnglish(noteName: string): string {
    if (/^[A-G]/i.test(noteName)) {
      return this.trimOctave(noteName);
    }
    return JAPANESE_TO_ENGLISH_MAP[noteName] ?? noteName;
  }

    private simplifyNoteName(noteName: string): string {
      const trimmed = this.trimOctave(noteName);
      const simpleMap: Record<string, string> = {
        'B#': 'C',
        'E#': 'F',
        'Cb': 'B',
        'Fb': 'E',
        'Ax': 'B',
        'Bx': 'C#',
        'Cx': 'D',
        'Dx': 'Eb',
        'Ex': 'F#',
        'Fx': 'G',
        'Gx': 'A',
        'Abb': 'G',
        'Bbb': 'A',
        'Cbb': 'Bb',
        'Dbb': 'C',
        'Ebb': 'D',
        'Fbb': 'Eb',
        'Gbb': 'F'
      };
      return simpleMap[trimmed] ?? trimmed;
    }

  private trimOctave(noteName: string): string {
    return noteName.replace(/\d+$/, '');
  }

  private midiToNoteName(midi: number): string | null {
    const clamped = this.clampMidi(midi);
    const name = NOTE_NAMES[clamped % 12];
    const octave = Math.floor(clamped / 12) - 1;
    return `${name}${octave}`;
  }

  private toSolfege(noteName: string): string {
    const base = this.trimOctave(noteName);
    return JAPANESE_NOTE_MAP[base] ?? base;
  }

  private getGeometryForPitch(pitch: number): KeyGeometry | null {
    const midi = this.clampMidi(pitch + this.settings.transpose);
    return this.keyGeometries.get(midi) ?? null;
  }

  private clampMidi(midi: number): number {
    if (Number.isNaN(midi)) return MIN_MIDI;
    return Math.min(MAX_MIDI, Math.max(MIN_MIDI, Math.round(midi)));
  }

  private applyGuideHighlights(target: Set<number>): void {
    this.guideHighlightedKeys = target;
    this.requestRender();
  }
}

export const PIXINotesRenderer: React.FC<PIXINotesRendererProps> = React.memo(({
  width,
  height,
  minMidi = MIN_MIDI,
  maxMidi = MAX_MIDI,
  onReady,
  className
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<PIXINotesRendererInstance | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const renderer = new PIXINotesRendererInstance(canvas, width, height);
    renderer.setKeyboardRange(minMidi, maxMidi);
    rendererRef.current = renderer;
    onReady?.(renderer);
    return () => {
      renderer.destroy();
      rendererRef.current = null;
      onReady?.(null);
    };
  }, [onReady]);

  useEffect(() => {
    rendererRef.current?.resize(width, height);
  }, [width, height]);

  useEffect(() => {
    rendererRef.current?.setKeyboardRange(minMidi, maxMidi);
  }, [minMidi, maxMidi]);

  return (
    <canvas
      ref={canvasRef}
      className={cn('block touch-none select-none', className)}
    />
  );
});

PIXINotesRenderer.displayName = 'PIXINotesRenderer';

export default PIXINotesRenderer;
