/**
 * PitchOnsetTracker - PESTO フレーム列から MIDI 相当の note on/off を生成する状態機械。
 * Web / iOS で同一ロジック・同一パラメータを共有する。
 */

export interface PitchOnsetTrackerConfig {
  /** note on しきい値 (dB) */
  onsetLevelDb: number;
  /** note off しきい値 (dB) — ヒステリシス */
  releaseLevelDb: number;
  /** 最小 confidence [0,1] */
  minConfidence: number;
  /** ピッチ安定フレーム数 */
  pitchStableFrames: number;
  /** release 連続フレーム数 */
  releaseFrames: number;
  /** 最小発音フレーム数 (短すぎる off を抑制) */
  minNoteFrames: number;
  /** 同音リアタック: 立ち上がり dB */
  attackRiseDb: number;
  /** 同音リアタック: ガードフレーム数 */
  retriggerGuardFrames: number;
  /** 同音待ち再アタック: 追加ガード (ms)。0 は retriggerGuardFrames のみ。 */
  repeatRetriggerGuardMs: number;
  /** 生 RMS がピークからこの dB 以上落ちたら release 候補。 */
  releaseRawDropDb: number;
  /** レガート後に鳴り残りへ戻る遷移を抑止する ms。0 で無効。 */
  legatoReturnGuardMs: number;
  /** 同音リアタック: 直近 N フレームとの dB 差で立ち上がり判定 */
  retriggerLookbackFrames: number;
  /** Require energy growth in the held note band for unassisted repeats. */
  retriggerRequiresPitchBandRise?: boolean;
  /** 同音待ち: ピークからこの dB 以上下がったら谷候補 */
  repeatDipDb: number;
  /** 同音待ち: 谷からこの dB 以上上がったら再発音 */
  repeatRiseDb: number;
  /** 同音待ち: 速い立ち上がり判定の窓 (ms) */
  repeatAttackWindowMs: number;
  /** 同音待ち: 再発音は直前 attack ピークからこの dB 以内まで回復していること */
  repeatPeakRecoveryMaxDropDb: number;
  /** グリッサンド抑制: cents 許容 */
  centsTolerance: number;
  /** 1 フレーム目でも confidence がこの値以上なら即 noteOn */
  onsetImmediateConfidence: number;
  /** 高速反応 ON のとき、この confidence 以上ならレガートを 1 フレームで切る */
  fastLegatoConfidence: number;
  /** Phrase Defense の期待音を 1 フレームで採用する confidence */
  expectedAssistConfidence: number;
  /** 高速反応。ON のときだけ fastLegatoConfidence の 1 フレーム遷移を許す。 */
  fastResponse: boolean;
  /** 1 観測あたりの原音時間 (ms)。q=1 は 5、q=2 は 10。 */
  frameDurationMs: number;
  /** false のとき 1 観測だけでは即 noteOn しない（+12 実験用）。 */
  allowImmediateFirstFrame: boolean;
  /** 楽器特性。sustained ではビブラート誤発火を防ぐため周期乱れ閾値を厳格化。 */
  instrumentFamily?: 'piano' | 'plucked' | 'sustained';
}

export const DEFAULT_ONSET_CONFIG: PitchOnsetTrackerConfig = {
  onsetLevelDb: -35,
  releaseLevelDb: -45,
  minConfidence: 0.5,
  pitchStableFrames: 4,
  releaseFrames: 4,
  minNoteFrames: 6,
  attackRiseDb: 6,
  retriggerGuardFrames: 6,
  repeatRetriggerGuardMs: 0,
  releaseRawDropDb: 30,
  legatoReturnGuardMs: 0,
  retriggerLookbackFrames: 4,
  repeatDipDb: 3,
  repeatRiseDb: 6,
  repeatAttackWindowMs: 40,
  repeatPeakRecoveryMaxDropDb: 6,
  centsTolerance: 50,
  onsetImmediateConfidence: 0.85,
  fastLegatoConfidence: 0.8,
  expectedAssistConfidence: 0.38,
  fastResponse: false,
  frameDurationMs: 5,
  allowImmediateFirstFrame: true,
};

// Free 5 ms PESTO input. Keep in sync with PitchOnsetTracker.swift.
const ATTACK_PEAK_MS = 25;
const START_WINDOW_MS = 60;
const BACKGROUND_CONTRAST_DB = 12;
const REATTACK_RISE_DB = 4;
/** 期待音の同音再発音。周期の乱れがあるときだけ、緩和した立ち上がり条件を使う。 */
const GUIDED_REPEAT_RISE_DB = 3.8;
const GUIDED_REPEAT_PEAK_RECOVERY_MAX_DROP_DB = 12.0;
const GUIDED_REPEAT_BREAK_MS = 55.0;
const GUIDED_REPEAT_DIP_DB = 2.5;
const GUIDED_REPEAT_CLARITY = 0.95;
const GUIDED_REPEAT_DEEP_DIP_DB = 8;
const GUIDED_REPEAT_DEEP_DIP_CLARITY = 0.97;
const TRANSIENT_BREAK_RISE_DB = 6;
const TRANSIENT_BREAK_MAX_CLARITY = 0.985;
const WEAK_REPEAT_DIP_DB = 8;
const WEAK_REPEAT_RISE_DB = 6;
const WEAK_REPEAT_MAX_DROP_DB = 12;
const WEAK_REPEAT_MIN_BREAK_CLARITY = 0.90;
const SUSTAINED_REPEAT_CLARITY = 0.90;
const SUSTAINED_REPEAT_DEEP_DIP_CLARITY = 0.92;
const GUIDED_REPEAT_LATCH_MAX_MS = 135.0;
const GUIDED_REPEAT_BREAK_ATTACK_WINDOW_MS = 120.0;
const GUIDED_MAX_CONTINUOUS_FRAME_GAP_MS = 25.0;
const VOCAL_REPEAT_DIP_DB = 1.8;
const VOCAL_REPEAT_RISE_DB = 1.8;
const VOCAL_REPEAT_PEAK_RECOVERY_MAX_DROP_DB = 12.0;
const VOCAL_BREAK_CONFIDENCE_FLOOR = 0.35;
const VOCAL_BREAK_CONFIDENCE_DROP = 0.35;
const VOCAL_BREAK_MIN_PEAK_CONFIDENCE = 0.55;
const VOCAL_REVOICING_MIN_CONFIDENCE = 0.45;

/** UI の保存値と、単音エンジンの校正値は別のスケール。 */
export type PitchSensitivityScale = 'ui5' | 'mono10';

/** 旧10段階スケールの上限。10 を超える 11/12 は高感度の拡張段階。 */
export const MONO_SENSITIVITY_MAX = 12;

export const normalizeOnsetSensitivity = (value: number, scale: PitchSensitivityScale): number => {
  const safe = Number.isFinite(value) ? Math.round(value) : scale === 'mono10' ? 5 : 3;
  return Math.max(1, Math.min(scale === 'mono10' ? MONO_SENSITIVITY_MAX : 5, safe));
};

/** UI 1..5 -> 旧10段階レベル 2/4/6/8/12。保存値(1..5)は変えず、ここだけで対応づける。 */
const UI5_TO_MONO_LEVEL = [2, 4, 6, 8, 12] as const;

export const monoLevelForUiSensitivity = (ui: number): number =>
  UI5_TO_MONO_LEVEL[normalizeOnsetSensitivity(ui, 'ui5') - 1];

const calibratedOnsetLevel = (
  sensitivity: number,
  scale: PitchSensitivityScale | 'pitchy5',
): number => {
  if (scale === 'mono10') return normalizeOnsetSensitivity(sensitivity, scale);
  if (scale === 'ui5') return monoLevelForUiSensitivity(sensitivity);
  // Pitchy は別エンジンで未再評価のため、従来の校正(UI 1/3/5/6.5/8)を維持する。
  const ui = normalizeOnsetSensitivity(sensitivity, 'ui5');
  return ui <= 3 ? 5 + (ui - 3) * 2 : 5 + (ui - 3) * 1.5;
};

const minConfidenceForSensitivity = (level: number): number => {
  if (level >= 12) return 0.24;
  if (level === 11) return 0.26;
  if (level === 10) return 0.28;
  if (level === 9) return 0.30;
  if (level >= 5) return 0.5 - (level - 5) * 0.03;
  return 0.5 + (5 - level) * 0.0375;
};

export const scaleOnsetConfigForSensitivity = (
  sensitivity: number,
  base: PitchOnsetTrackerConfig = DEFAULT_ONSET_CONFIG,
  scale: PitchSensitivityScale | 'pitchy5' = 'ui5',
): PitchOnsetTrackerConfig => {
  const level = calibratedOnsetLevel(sensitivity, scale);
  const deltaDb = (5 - level) * 1.7;
  // Pitchy uses MPM clarity rather than the neural voicing confidence.
  const clarity = scale === 'pitchy5' ? 0.875 + (5 - level) * 0.01 : undefined;
  const minConfidence = clarity ?? minConfidenceForSensitivity(level);
  return {
    ...base,
    onsetLevelDb: base.onsetLevelDb + deltaDb,
    releaseLevelDb: base.releaseLevelDb + deltaDb,
    minConfidence,
    expectedAssistConfidence: clarity ?? Math.min(base.expectedAssistConfidence, minConfidence),
  };
};

export interface PitchFrame {
  /** セミトーン (MIDI 番号の実数) */
  prediction: number;
  confidence: number;
  /** 線形エネルギー */
  volume: number;
  /** Goertzel 包絡 dB。未指定時は volume 由来 dB にフォールバック。 */
  attackDb?: number;
  /** attackDb の測定音。帯域変更時は比較基準を作り直す。 */
  attackMidi?: number;
  /** Hann 窓の広帯域 RMS (dB)。未指定時は releaseRawDropDb を使わない。 */
  rawLevelDb?: number;
  /** 48kHz 1次ハイパス 5ms RMS の背景フロアからの立ち上がり量 (dB)。 */
  transientRiseDb?: number;
  /** 48 kHz 原音の直近 MKL 候補から窓末までの時間。候補なしは Infinity。 */
  mklOnsetAgeMs?: number;
  /** Unshifted PESTO only. Borrowed until processFrame returns. */
  periodicity?: { readonly midi: number; readonly clarity: number; readonly upperHarmonicsDominate: boolean };
}

export type PitchInputEvent =
  | { type: 'noteOn'; note: number; frameIndex: number; onsetFrameIndex: number }
  | { type: 'noteOff'; note: number; frameIndex: number };

const volumeToDb = (volume: number): number =>
  10 * Math.log10(Math.max(volume, 1e-12));

const quantizeMidi = (semitone: number): number => Math.round(semitone);

const pitchMatch = (a: number, b: number, centsTolerance: number): boolean => {
  const diffCents = Math.abs(a - b) * 100;
  return diffCents <= centsTolerance;
};

export class PitchOnsetTracker {
  private config: PitchOnsetTrackerConfig;
  private currentNote = -1;
  private noteOnFrame = -1;
  private lastNoteOnFrame = -1;
  private lastNoteOnsetFrame = -1;
  private pitchStableCount = 0;
  private pitchStableStartFrame = -1;
  private lastStableNote = -1;
  private releaseCount = 0;
  private recentLevelDbRing: number[] = [];
  private pendingOff = false;
  private pendingOffFrame = -1;
  /** 直近 3 フレームの量子化 MIDI。未使用は -1。 */
  private legatoHitNotes: number[] = [-1, -1, -1];
  private legatoHitIndex = 0;
  /** pitch class のビットマスク。0 は補助なし。 */
  private expectedPitchMask = 0;
  /** オクターブ判定用の実音 MIDI 候補。 */
  private expectedPitchMidis: number[] = [];
  /** noteOff 後、立ち上がりなしで戻った同音を noteOn にしないための保留音。 */
  private suspendedNote = -1;
  /** suspendedNote を設定した noteOff の frameIndex。 */
  private suspendedNoteOffFrame = -1;
  /** noteOff 後の無音連続フレーム数（休符・お手本音後の残留リセット用）。 */
  private unvoicedAfterOffFrames = 0;
  /** 同音連打待ち pitch class マスク。0 で無効。 */
  private repeatPitchClassMask = 0;
  /** 持続中ノートのピーク dB（同音待ちモード用）。 */
  private notePeakDb = -Infinity;
  /** ピークから repeatDipDb 以上下がった。 */
  private dippedFromPeak = false;
  /** 周期乱れ時の緩和谷閾値（2.5 dB）以上下がった。 */
  private guidedDippedFromPeak = false;
  /** 声の浅い谷閾値（1.8 dB）以上下がった。 */
  private vocalDippedFromPeak = false;
  /** 持続中ノートのピーク confidence。 */
  private notePeakConfidence = 0;
  /** 谷候補以降の最小 dB。 */
  private noteTroughDb = Infinity;
  /** 谷候補を更新した frameIndex。 */
  private noteTroughFrame = -1;
  /** 同音待ち: attackDb ピーク（再発音検出用）。 */
  private notePeakAttackDb = -Infinity;
  /** attackDb 谷候補。 */
  private noteTroughAttackDb = Infinity;
  /** attackDb 谷候補 frameIndex。 */
  private noteTroughAttackFrame = -1;
  /** attackDb 直近リング。 */
  private recentAttackDbRing: number[] = [];
  private recentFrameRing: number[] = [];
  private attackMidi = -1;
  private processingFrameIndex = 0;
  private periodFrame = -1;
  private lastClearFrame = -1;
  private lastBreakFrame = -1;
  private minBreakClarity = 1;
  private modelSupportFrame = -1;
  private rawTroughDb = 0;
  private rawTroughFrame = -1;
  private rawAttackFrame = -1;
  private lastJumpFrame = -1;
  private slowRecovery = false;
  private previousRawDb = 0;
  private smoothedRawDb = 0;
  private levelVariationDb = 0;
  private riseThresholdDb = 0;
  private riseFrame = -1;
  private lowestPeriodMidi = 0;
  private highestPeriodMidi = 0;
  private clearestPeriodMidi = 0;
  private peakClarity = 0;
  private previousPeriodMidi = 0;
  /** 期待音経路で周期が乱れた直近フレーム。周期情報が無いときは -1。 */
  private guidedBreakFrame = -1;
  /** 期待音経路で声のブレーク（無声・confidence低下）が起きた直近フレーム。 */
  private guidedVoicingBreakFrame = -1;
  /** 期待音経路で直前に処理した frameIndex。PCM欠落ギャップ判定用。 */
  private guidedLastProcessedFrame = -1;
  private mklBlockedFrame = -1;
  private mklSnappedFrames = 0;
  private guidedPeriodicitySeen = false;
  private guidedPrevRawDb: number | null = null;
  private guidedRiseFrame = -1;
  private steadyPeriodSteps = 0;
  private risePeakDb = -Infinity;
  private steadyBackground = true;
  /** ノート中の生 RMS ピーク (dB)。 */
  private noteRawPeakDb = -Infinity;
  /** 直近のレガート遷移で離れた音。 */
  private legatoFromNote = -1;
  private readonly recentReleasedNotes: number[] = [-1, -1, -1];
  private readonly recentReleasedFrames: number[] = [-1, -1, -1];
  private readonly recentReleasedExpectedAtOnset: boolean[] = [false, false, false];
  /** 現在音が noteOn 時に期待ピッチクラスだったか（無音復帰のみの音は false）。 */
  private currentNoteExpectedAtOnset = false;
  private suspendedNoteExpectedAtOnset = false;
  private legatoFromNoteExpectedAtOnset = false;

  constructor(config: Partial<PitchOnsetTrackerConfig> = DEFAULT_ONSET_CONFIG) {
    this.config = { ...DEFAULT_ONSET_CONFIG, ...config };
  }

  setConfig(config: Partial<PitchOnsetTrackerConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /** Phrase Defense 以外は 0。通常の自由演奏には使わない。 */
  setExpectedPitchMask(mask: number): void {
    this.setExpectedPitchCandidates(mask, []);
  }

  setExpectedPitchCandidates(
    mask: number,
    midis: readonly number[],
    repeatPitchClassMask = 0,
  ): void {
    this.expectedPitchMask = mask & 0xfff;
    this.expectedPitchMidis = midis.map((midi) => Math.round(midi));
    this.repeatPitchClassMask = repeatPitchClassMask & 0xfff;
  }

  reset(): void {
    this.resetPeriodEvidence();
    this.currentNote = -1;
    this.noteOnFrame = -1;
    this.lastNoteOnFrame = -1;
    this.lastNoteOnsetFrame = -1;
    this.releaseCount = 0;
    this.recentLevelDbRing.length = 0;
    this.pendingOff = false;
    this.pendingOffFrame = -1;
    this.legatoHitNotes[0] = -1;
    this.legatoHitNotes[1] = -1;
    this.legatoHitNotes[2] = -1;
    this.legatoHitIndex = 0;
    this.suspendedNote = -1;
    this.suspendedNoteOffFrame = -1;
    this.unvoicedAfterOffFrames = 0;
    this.resetRepeatPeakState();
    this.recentFrameRing.length = 0;
    this.attackMidi = -1;
    this.noteRawPeakDb = -Infinity;
    this.legatoFromNote = -1;
    this.recentReleasedNotes[0] = -1;
    this.recentReleasedNotes[1] = -1;
    this.recentReleasedNotes[2] = -1;
    this.recentReleasedFrames[0] = -1;
    this.recentReleasedFrames[1] = -1;
    this.recentReleasedFrames[2] = -1;
    this.recentReleasedExpectedAtOnset[0] = false;
    this.recentReleasedExpectedAtOnset[1] = false;
    this.recentReleasedExpectedAtOnset[2] = false;
    this.currentNoteExpectedAtOnset = false;
    this.suspendedNoteExpectedAtOnset = false;
    this.legatoFromNoteExpectedAtOnset = false;
    this.guidedBreakFrame = -1;
    this.guidedVoicingBreakFrame = -1;
    this.guidedLastProcessedFrame = -1;
    this.mklBlockedFrame = -1;
    this.mklSnappedFrames = 0;
    this.guidedPeriodicitySeen = false;
    this.guidedPrevRawDb = null;
    this.guidedRiseFrame = -1;
  }

  private resetRepeatPeakState(): void {
    this.notePeakDb = -Infinity;
    this.dippedFromPeak = false;
    this.guidedDippedFromPeak = false;
    this.vocalDippedFromPeak = false;
    this.notePeakConfidence = 0;
    this.guidedBreakFrame = -1;
    this.guidedVoicingBreakFrame = -1;
    this.noteTroughDb = Infinity;
    this.noteTroughFrame = -1;
    this.notePeakAttackDb = -Infinity;
    this.noteTroughAttackDb = Infinity;
    this.noteTroughAttackFrame = -1;
    this.recentAttackDbRing.length = 0;
  }

  private resolveAttackLevelDb(frame: PitchFrame, levelDb: number): number {
    if (frame.attackDb !== undefined && Number.isFinite(frame.attackDb)) {
      return frame.attackDb;
    }
    return levelDb;
  }

  /** 低音シフト切替などで推論状態を捨てる前に noteOff を返す。 */
  flushActiveNote(frameIndex: number, preserveRepeatGate = false): PitchInputEvent[] {
    const note = this.currentNote >= 0 ? this.currentNote : this.suspendedNote;
    const keepRepeatNote = preserveRepeatGate && this.isRepeatPitchClassActive(note);
    const events: PitchInputEvent[] = this.currentNote >= 0
      ? [{ type: 'noteOff', note: this.currentNote, frameIndex }]
      : [];
    this.reset();
    // 音声欠落は発音ではない。フレーム時計を捨てても同音待ちは残す。
    if (keepRepeatNote) {
      this.suspendedNote = note;
      this.suspendedNoteExpectedAtOnset = true;
    }
    return events;
  }

  /** 1 フレーム処理。発生したイベントのみ返す（割当最小化）。 */
  processFrame(frame: PitchFrame, frameIndex: number): PitchInputEvent[] {
    this.processingFrameIndex = frameIndex;
    const events: PitchInputEvent[] = [];
    if (!Number.isFinite(frame.confidence) || !Number.isFinite(frame.volume) || frame.volume < 0) {
      this.resetPeriodEvidence();
      this.flushPendingOff(events, frameIndex);
      return events;
    }
    const levelDb = volumeToDb(frame.volume);
    if (
      frame.rawLevelDb !== undefined
      && Number.isFinite(frame.rawLevelDb)
      && this.currentNote >= 0
      && frame.rawLevelDb > this.noteRawPeakDb
    ) {
      this.noteRawPeakDb = frame.rawLevelDb;
    }
    if (frame.periodicity && frame.rawLevelDb !== undefined && Number.isFinite(frame.rawLevelDb)
      && this.config.frameDurationMs === 5 && this.expectedPitchMask === 0 && this.repeatPitchClassMask === 0) {
      this.processPeriodicFrame(events, frame, frameIndex, frame.periodicity, frame.rawLevelDb, levelDb);
      this.flushPendingOff(events, frameIndex);
      return events;
    }
    if (this.periodFrame >= 0) this.resetPeriodEvidence();
    if (
      this.guidedLastProcessedFrame >= 0
      && (frameIndex - this.guidedLastProcessedFrame) * this.config.frameDurationMs > GUIDED_MAX_CONTINUOUS_FRAME_GAP_MS
    ) {
      this.guidedBreakFrame = -1;
      this.guidedVoicingBreakFrame = -1;
    }
    let quantized = frame.prediction > 0 ? quantizeMidi(frame.prediction) : -1;
    let snappedToHeld = false;
    if (this.expectedPitchMask !== 0 && this.config.frameDurationMs === 5
      && quantized >= 0 && quantized !== this.currentNote
      && frame.confidence >= this.config.expectedAssistConfidence
      && frame.periodicity && frame.periodicity.clarity >= 0.7) {
      const target = quantized + (frame.prediction > quantized ? 1 : -1);
      if (frame.prediction >= target - 0.7 && frame.prediction <= target + 0.7
        && frame.periodicity.midi >= target - 0.7 && frame.periodicity.midi <= target + 0.7
        && (this.expectedPitchMidis.length > 0
          ? !this.expectedPitchMidis.includes(quantized) && this.expectedPitchMidis.includes(target)
          : !this.isExpectedPitchClass(quantized) && this.isExpectedPitchClass(target))) {
        quantized = target;
        snappedToHeld = target === this.currentNote;
      }
    }
    // 欠落前や、別音への遷移中に検出した候補は、同音へ戻っても使わない。
    if (frameIndex !== this.guidedLastProcessedFrame + 1
      || this.blocksMklCandidate(frame, quantized)) {
      this.mklBlockedFrame = frameIndex;
    }
    this.guidedLastProcessedFrame = frameIndex;
    this.trackGuidedPeriodBreak(frame, frameIndex);
    const attackLevelDb = this.resolveAttackLevelDb(frame, levelDb);
    const belowRawRelease = this.isBelowRawRelease(frame.rawLevelDb);
    if (frame.attackMidi !== undefined && frame.attackMidi !== this.attackMidi) {
      // 異なる帯域の dB 差を鍵盤の再アタックとして扱わない。
      this.attackMidi = frame.attackMidi;
      this.resetRepeatPeakState();
      this.notePeakAttackDb = attackLevelDb;
      this.noteTroughAttackDb = attackLevelDb;
      this.recentLevelDbRing.length = 0;
      this.recentFrameRing.length = 0;
    }
    if (this.isSuspendedRepeatWaitActive() && !Number.isFinite(this.notePeakAttackDb)) {
      // 復帰後の最初の包絡は基準値にし、復帰そのものをアタックにしない。
      this.notePeakAttackDb = attackLevelDb;
      this.noteTroughAttackDb = attackLevelDb;
    }
    const expectedAssist = this.isExpectedAssist(quantized, frame.confidence, levelDb);
    const periodicExpectedNote = this.resolvePeriodicExpectedAssistNote(frame, frameIndex, levelDb);
    // 従来の周期補正でも保持音に戻る場合は再打鍵を許可する。
    const bonusOnly = snappedToHeld && periodicExpectedNote !== this.currentNote;
    this.mklSnappedFrames = (this.mklSnappedFrames << 1) | Number(bonusOnly);
    const periodicExpectedAssist = periodicExpectedNote >= 0;
    if (periodicExpectedAssist && !expectedAssist) {
      quantized = periodicExpectedNote;
    }
    const confidenceVoiced = (
      levelDb > this.config.onsetLevelDb
      && frame.confidence >= this.config.minConfidence
      && quantized >= 0
    );
    const sustainingSameNote = (
      this.currentNote >= 0
      && quantized >= 0
      && levelDb >= this.config.releaseLevelDb
      && !belowRawRelease
      && pitchMatch(frame.prediction, this.currentNote, this.config.centsTolerance)
    );
    const voiced = expectedAssist || periodicExpectedAssist || confidenceVoiced || sustainingSameNote;
    this.trackGuidedVoicingBreak(frame, attackLevelDb, voiced, frameIndex);
    this.pushLegatoHit(voiced ? quantized : -1);

    if (voiced) {
      this.unvoicedAfterOffFrames = 0;
      if (
        this.currentNote >= 0
        && (quantized === this.currentNote || this.isSamePitchClass(quantized, this.currentNote))
        && frame.confidence > this.notePeakConfidence
      ) {
        this.notePeakConfidence = frame.confidence;
      }
      if (this.lastStableNote === quantized) {
        this.pitchStableCount += 1;
      } else {
        this.pitchStableCount = 1;
        this.pitchStableStartFrame = frameIndex;
        this.lastStableNote = quantized;
      }

      this.releaseCount = 0;
      this.pendingOff = false;

      if (this.currentNote < 0) {
        const withinRetriggerGuard = (
          this.suspendedNoteOffFrame >= 0
          && frameIndex - this.suspendedNoteOffFrame < this.config.retriggerGuardFrames
        );
        if (
          this.isSamePitchClass(quantized, this.suspendedNote)
          && this.isSuspendedRepeatWaitActive()
        ) {
          const withinRepeatRetriggerGuard = (
            frameIndex - this.lastNoteOnFrame < this.repeatRetriggerGuardFrames()
          );
          if (
            !withinRepeatRetriggerGuard
            && this.hasRepeatModeAttack(
              attackLevelDb,
              false,
              frame.confidence,
            )
          ) {
            this.suspendedNote = -1;
            this.emitNoteOn(
              events,
              quantized,
              frameIndex,
              this.resolveRepeatModeOnsetFrameIndex(frameIndex),
              levelDb,
              attackLevelDb,
              false,
              frame.rawLevelDb,
              frame.confidence,
            );
          } else {
            this.resumeSuspendedNote(this.suspendedNote, frameIndex);
          }
        } else if (
          quantized === this.suspendedNote
          && withinRetriggerGuard
          && this.recentLevelRise(levelDb) < this.config.attackRiseDb
          && (this.expectedPitchMask === 0 || this.suspendedNoteExpectedAtOnset)
        ) {
          this.resumeSuspendedNote(quantized, frameIndex);
        } else if (this.shouldStartNoteOn(expectedAssist, periodicExpectedAssist, frame.confidence, quantized)) {
          this.suspendedNote = -1;
          this.emitNoteOn(
            events,
            quantized,
            frameIndex,
            this.pitchStableStartFrame,
            levelDb,
            attackLevelDb,
            false,
            frame.rawLevelDb,
            frame.confidence,
          );
        }
      } else if (
        quantized !== this.currentNote
        && !pitchMatch(frame.prediction, this.currentNote, this.config.centsTolerance)
      ) {
        if (this.shouldTreatRepeatModePitchWobble(quantized)) {
          if (
            quantized === this.currentNote
            || this.isSamePitchClass(quantized, this.currentNote)
          ) {
            this.updateRepeatPeakAndDip(levelDb, attackLevelDb, frameIndex);
            this.recordLevels(levelDb, attackLevelDb, frameIndex);
            if (this.allowsRepeatRetrigger(confidenceVoiced, expectedAssist)) {
              this.tryRetrigger(events, levelDb, attackLevelDb, frameIndex, frame);
            }
          } else {
            this.updateRepeatTroughOnly(levelDb, attackLevelDb, frameIndex);
            this.recordLevels(levelDb, attackLevelDb, frameIndex);
          }
        } else if (this.shouldHoldRepeatModeUnexpectedPitch(quantized)) {
          this.updateRepeatTroughOnly(levelDb, attackLevelDb, frameIndex);
          this.recordLevels(levelDb, attackLevelDb, frameIndex);
        } else if (
          this.shouldSuppressLegatoReturnToRecentNote(quantized, frameIndex)
          && !this.allowsGuidedReturnAttack(quantized, frame, attackLevelDb)
        ) {
          const wobbleReturn = (
            quantized === this.legatoFromNote
            && Math.abs(quantized - this.currentNote) === 1
          );
          if (wobbleReturn && !this.isExpectedReturnNote(quantized)) {
            const wobbleNote = this.currentNote;
            this.legatoFromNoteExpectedAtOnset = this.currentNoteExpectedAtOnset;
            this.emitNoteOff(events, wobbleNote, frameIndex);
            this.legatoFromNote = wobbleNote;
            this.resumeSuspendedNote(quantized, frameIndex, false);
          } else {
            this.updateRepeatTroughOnly(levelDb, attackLevelDb, frameIndex);
            this.recordLevels(levelDb, attackLevelDb, frameIndex);
          }
        } else {
          const octaveRelated = this.isOctaveRelatedJump(quantized);
          if (octaveRelated && this.isLikelyOctaveJump(quantized, levelDb, attackLevelDb, frame.confidence)) {
            // 倍音由来の ±12/±24 セミトーン飛びは PC 判定に影響しないため無視。
          } else if (this.shouldCommitPitchChange(
            quantized,
            levelDb,
            attackLevelDb,
            frame.confidence,
            octaveRelated,
          )) {
            this.suspendedNote = -1;
            this.legatoFromNoteExpectedAtOnset = this.currentNoteExpectedAtOnset;
            this.legatoFromNote = this.currentNote;
            this.emitNoteOff(events, this.currentNote, frameIndex);
            this.emitNoteOn(
              events,
              quantized,
              frameIndex,
              this.pitchStableStartFrame,
              levelDb,
              attackLevelDb,
              false,
              frame.rawLevelDb,
              frame.confidence,
            );
          }
        }
      } else {
        if (this.isRepeatPitchClassActive(this.currentNote)) {
          if (bonusOnly) {
            this.updateRepeatTroughOnly(levelDb, attackLevelDb, frameIndex);
          } else {
            this.updateRepeatPeakAndDip(levelDb, attackLevelDb, frameIndex);
          }
          this.recordLevels(levelDb, attackLevelDb, frameIndex);
        }
        if (!bonusOnly && this.allowsRepeatRetrigger(confidenceVoiced, expectedAssist)) {
          this.tryRetrigger(events, levelDb, attackLevelDb, frameIndex, frame);
        }
      }
    } else {
      this.pitchStableCount = 0;
      this.pitchStableStartFrame = -1;
      this.lastStableNote = -1;
      if (this.currentNote >= 0 || this.suspendedNote >= 0) {
        this.recordLevels(levelDb, attackLevelDb, frameIndex);
      }
      const repeatNote = this.currentNote >= 0 ? this.currentNote : this.suspendedNote;
      if (repeatNote >= 0 && this.isRepeatPitchClassActive(repeatNote)) {
        this.updateRepeatTroughOnly(levelDb, attackLevelDb, frameIndex);
      }

      if (this.currentNote >= 0) {
        const belowRelease = levelDb < this.config.releaseLevelDb || belowRawRelease;
        if (belowRelease) {
          this.releaseCount += 1;
          if (this.releaseCount >= this.config.releaseFrames) {
            this.scheduleNoteOff(events, this.currentNote, frameIndex);
          }
        } else {
          this.releaseCount = 0;
        }
      } else if (this.suspendedNote >= 0) {
        this.unvoicedAfterOffFrames += 1;
        if (this.unvoicedAfterOffFrames * this.config.frameDurationMs >= 80) {
          this.suspendedNote = -1;
          this.suspendedNoteOffFrame = -1;
          this.suspendedNoteExpectedAtOnset = false;
          this.resetRepeatPeakState();
          this.noteRawPeakDb = -Infinity;
          this.unvoicedAfterOffFrames = 0;
        }
      }
    }

    this.flushPendingOff(events, frameIndex);
    return events;
  }

  /** 期待音あり経路の加算的（OR）周期アシスト。極小音量打鍵を救済する。 */
  private resolvePeriodicExpectedAssistNote(
    frame: PitchFrame,
    frameIndex: number,
    levelDb: number,
  ): number {
    if (this.expectedPitchMask === 0 || this.config.frameDurationMs !== 5) return -1;
    const period = frame.periodicity;
    const rawDb = frame.rawLevelDb;
    if (!period || rawDb === undefined || !Number.isFinite(rawDb)) return -1;
    if (levelDb <= this.config.onsetLevelDb || rawDb <= this.config.onsetLevelDb - 30) return -1;
    if (!(frame.prediction > 0 && frame.prediction < 127.5 && frame.confidence > 0)) return -1;
    if (!(period.clarity >= 0.85 && period.midi > 0 && period.midi < 127.5)) return -1;
    const periodNote = quantizeMidi(period.midi);
    if (!this.isExpectedPitchClass(periodNote)) return -1;
    const distance = Math.abs(periodNote - frame.prediction);
    if (!(distance <= 0.9 || Math.abs(distance - 12) <= 0.9)) return -1;
    if (this.currentNote < 0) {
      const hasRecentRise = this.guidedRiseFrame >= 0
        && (frameIndex - this.guidedRiseFrame) * this.config.frameDurationMs <= START_WINDOW_MS;
      if (!hasRecentRise && frame.confidence < this.config.minConfidence) return -1;
    }
    return periodNote;
  }

  /** 期待音がある 5ms / 10ms(low24k) 経路でも、自由演奏と同じ周期の乱れを記録する。 */
  private trackGuidedPeriodBreak(frame: PitchFrame, frameIndex: number): void {
    const rawDb = frame.rawLevelDb;
    if (rawDb !== undefined && Number.isFinite(rawDb)) {
      if (this.guidedPrevRawDb !== null && rawDb - this.guidedPrevRawDb >= 3) {
        this.guidedRiseFrame = frameIndex;
      }
      this.guidedPrevRawDb = rawDb;
    }
    if (!frame.periodicity) {
      this.guidedPeriodicitySeen = false;
      return;
    }
    this.guidedPeriodicitySeen = true;
    const deepDip = rawDb !== undefined
      && Number.isFinite(rawDb)
      && Number.isFinite(this.noteRawPeakDb)
      && this.noteRawPeakDb - rawDb >= GUIDED_REPEAT_DEEP_DIP_DB;
    const breakThreshold = this.breakClarityThreshold(deepDip);
    const transientRiseDb = frame.transientRiseDb ?? 0;
    const transientBreak = Number.isFinite(transientRiseDb)
      && transientRiseDb >= TRANSIENT_BREAK_RISE_DB
      && frame.periodicity.clarity < TRANSIENT_BREAK_MAX_CLARITY;
    const repeatActive = this.isRepeatPitchClassActive(this.getAttackReferenceNote());
    const repeatGuardFrames = repeatActive
      ? Math.max(7, this.config.minNoteFrames, this.config.retriggerGuardFrames, this.repeatRetriggerGuardFrames())
      : 0;
    const withinRepeatGuard = repeatActive && frameIndex - this.lastNoteOnFrame < repeatGuardFrames;
    if ((frame.periodicity.clarity < breakThreshold || transientBreak) && !withinRepeatGuard) {
      this.guidedBreakFrame = frameIndex;
    }
  }

  private trackGuidedVoicingBreak(
    frame: PitchFrame,
    attackLevelDb: number,
    voiced: boolean,
    frameIndex: number,
  ): void {
    const refNote = this.getAttackReferenceNote();
    if (!this.isRepeatPitchClassActive(refNote) || this.notePeakConfidence < VOCAL_BREAK_MIN_PEAK_CONFIDENCE) {
      return;
    }
    const repeatGuardFrames = Math.max(
      7,
      this.config.minNoteFrames,
      this.config.retriggerGuardFrames,
      this.repeatRetriggerGuardFrames(),
    );
    if (frameIndex - this.lastNoteOnFrame < repeatGuardFrames) {
      return;
    }
    const lowConfidence = frame.confidence < Math.min(VOCAL_BREAK_CONFIDENCE_FLOOR, this.config.minConfidence);
    const confidenceDropWithDip = (
      this.notePeakConfidence - frame.confidence >= VOCAL_BREAK_CONFIDENCE_DROP
      && Number.isFinite(this.notePeakAttackDb)
      && this.notePeakAttackDb - attackLevelDb >= VOCAL_REPEAT_DIP_DB
    );
    if (!voiced || lowConfidence || confidenceDropWithDip) {
      this.guidedVoicingBreakFrame = frameIndex;
    }
  }

  private hasRecentGuidedPeriodBreak(): boolean {
    if (!this.guidedPeriodicitySeen || this.guidedBreakFrame < 0) return false;
    const hopMs = this.config.frameDurationMs;
    if ((this.processingFrameIndex - this.guidedBreakFrame) * hopMs <= GUIDED_REPEAT_BREAK_MS) {
      return true;
    }
    const preTroughFrames = Math.round(30 / Math.max(1, hopMs));
    return (
      (this.guidedDippedFromPeak || this.dippedFromPeak)
      && this.noteTroughAttackFrame >= 0
      && (this.processingFrameIndex - this.noteTroughAttackFrame) * hopMs <= GUIDED_REPEAT_LATCH_MAX_MS
      && this.guidedBreakFrame >= this.noteTroughAttackFrame - preTroughFrames
    );
  }

  private hasRecentGuidedVoicingBreak(frameConfidence: number): boolean {
    if (this.guidedVoicingBreakFrame < 0) return false;
    if (frameConfidence < Math.max(this.config.expectedAssistConfidence, VOCAL_REVOICING_MIN_CONFIDENCE)) {
      return false;
    }
    const hopMs = this.config.frameDurationMs;
    if ((this.processingFrameIndex - this.guidedVoicingBreakFrame) * hopMs <= GUIDED_REPEAT_BREAK_MS) {
      return true;
    }
    const preTroughFrames = Math.round(30 / Math.max(1, hopMs));
    return (
      this.vocalDippedFromPeak
      && this.noteTroughAttackFrame >= 0
      && (this.processingFrameIndex - this.noteTroughAttackFrame) * hopMs <= GUIDED_REPEAT_LATCH_MAX_MS
      && this.guidedVoicingBreakFrame >= this.noteTroughAttackFrame - preTroughFrames
    );
  }

  private resetPeriodEvidence(): void {
    this.periodFrame = -1;
    this.lastClearFrame = -1;
    this.lastBreakFrame = -1;
    this.minBreakClarity = 1;
    this.modelSupportFrame = -1;
    this.rawTroughFrame = -1;
    this.rawAttackFrame = -1;
    this.lastJumpFrame = -1;
    this.slowRecovery = false;
    this.riseFrame = -1;
    this.pitchStableCount = 0;
    this.lastStableNote = -1;
    this.pitchStableStartFrame = -1;
  }

  /** 欠落ギャップ内の 5ms 音声ホップから包絡・周期乱れ証拠だけを更新する（発音はしない）。 */
  observeAudioHop(
    rawDb: number,
    period: NonNullable<PitchFrame['periodicity']> | undefined,
    transientRiseDb: number,
    frameIndex: number,
  ): void {
    if (!Number.isFinite(rawDb) || this.config.frameDurationMs !== 5) return;
    if (this.currentNote >= 0 && rawDb > this.noteRawPeakDb) {
      this.noteRawPeakDb = rawDb;
    }
    if (this.expectedPitchMask !== 0 || this.repeatPitchClassMask !== 0) {
      if (this.guidedPrevRawDb !== null && rawDb - this.guidedPrevRawDb >= 3) {
        this.guidedRiseFrame = frameIndex;
      }
      this.guidedPrevRawDb = rawDb;
      this.guidedPeriodicitySeen = Boolean(period);
      const clarity = period?.clarity ?? 1;
      const deepDip = this.noteRawPeakDb - rawDb >= WEAK_REPEAT_DIP_DB;
      const breakThreshold = this.breakClarityThreshold(deepDip);
      const transientBreak = Number.isFinite(transientRiseDb)
        && transientRiseDb >= TRANSIENT_BREAK_RISE_DB
        && clarity < TRANSIENT_BREAK_MAX_CLARITY;
      const repeatActive = this.isRepeatPitchClassActive(this.getAttackReferenceNote());
      const repeatGuardFrames = repeatActive
        ? Math.max(7, this.config.minNoteFrames, this.config.retriggerGuardFrames, this.repeatRetriggerGuardFrames())
        : 0;
      const withinRepeatGuard = repeatActive && frameIndex - this.lastNoteOnFrame < repeatGuardFrames;
      if ((clarity < breakThreshold || transientBreak) && !withinRepeatGuard) {
        this.guidedBreakFrame = frameIndex;
      }
      return;
    }
    const first = this.periodFrame < 0 || this.periodFrame !== frameIndex - 1;
    if (first) this.resetPeriodEvidence();
    this.periodFrame = frameIndex;
    this.trackPeriodicAttack(rawDb, frameIndex, first);
    const clarity = period?.clarity ?? 1;
    this.updatePeriodicBreakAndAttack(rawDb, clarity, transientRiseDb, frameIndex);
  }

  private breakClarityThreshold(deepDip: boolean): number {
    if (this.config.instrumentFamily === 'sustained') {
      return deepDip ? SUSTAINED_REPEAT_DEEP_DIP_CLARITY : SUSTAINED_REPEAT_CLARITY;
    }
    return deepDip ? GUIDED_REPEAT_DEEP_DIP_CLARITY : GUIDED_REPEAT_CLARITY;
  }

  private updatePeriodicBreakAndAttack(
    rawDb: number,
    clarity: number,
    transientRiseDb: number,
    frameIndex: number,
  ): void {
    const hopMs = this.config.frameDurationMs;
    const previous = this.getAttackReferenceNote();
    const repeatActive = this.isRepeatPitchClassActive(previous);
    const baseGuardFrames = Math.max(7, this.config.minNoteFrames, this.config.retriggerGuardFrames);
    const repeatGuardFrames = repeatActive
      ? Math.max(baseGuardFrames, this.repeatRetriggerGuardFrames())
      : baseGuardFrames;
    const pastAttackGuard = frameIndex - this.lastNoteOnFrame >= repeatGuardFrames;

    const deepDip = this.noteRawPeakDb - rawDb >= WEAK_REPEAT_DIP_DB;
    const breakThreshold = this.breakClarityThreshold(deepDip);
    const transientBreak = Number.isFinite(transientRiseDb)
      && transientRiseDb >= TRANSIENT_BREAK_RISE_DB
      && clarity < TRANSIENT_BREAK_MAX_CLARITY;
    if ((clarity < breakThreshold || transientBreak) && (!repeatActive || pastAttackGuard)) {
      if (this.lastBreakFrame < 0 || (frameIndex - this.lastBreakFrame) * hopMs > GUIDED_REPEAT_BREAK_MS) {
        this.minBreakClarity = clarity;
      } else {
        this.minBreakClarity = Math.min(this.minBreakClarity, clarity);
      }
      this.lastBreakFrame = frameIndex;
    }

    if (this.rawTroughFrame < 0 || rawDb <= this.rawTroughDb
      || (frameIndex - this.rawTroughFrame) * hopMs > this.config.repeatAttackWindowMs) {
      this.rawTroughDb = rawDb;
      this.rawTroughFrame = frameIndex;
    }
    const riseDb = rawDb - this.rawTroughDb;
    const hasBreak = this.lastBreakFrame >= 0 && (frameIndex - this.lastBreakFrame) * hopMs <= GUIDED_REPEAT_BREAK_MS;
    if (previous < 0) {
      if (riseDb >= this.config.attackRiseDb) this.rawAttackFrame = frameIndex;
    } else if (pastAttackGuard && hasBreak
      && this.noteRawPeakDb - this.rawTroughDb >= this.config.repeatDipDb
      && (this.rawAttackFrame < 0 || (frameIndex - this.rawAttackFrame) * hopMs >= 50)) {
      const standardRecovery = riseDb >= REATTACK_RISE_DB
        && ((this.currentNote < 0 && this.riseFrame === frameIndex)
          || rawDb >= this.noteRawPeakDb - this.config.repeatPeakRecoveryMaxDropDb);
      const weakRecovery = this.isRepeatPitchClassActive(previous)
        && this.minBreakClarity < WEAK_REPEAT_MIN_BREAK_CLARITY
        && this.noteRawPeakDb - this.rawTroughDb >= WEAK_REPEAT_DIP_DB
        && riseDb >= WEAK_REPEAT_RISE_DB
        && rawDb >= this.noteRawPeakDb - WEAK_REPEAT_MAX_DROP_DB;
      if (standardRecovery || weakRecovery) {
        this.slowRecovery = this.lastJumpFrame < this.rawTroughFrame && (frameIndex - this.rawTroughFrame) * hopMs > 15;
        this.rawAttackFrame = frameIndex;
      }
    }
  }

  /** Only called on the 5 ms PESTO path. Freeze the pre-attack reference
   * for a window so later hops of the same attack cannot raise its floor. */
  private trackPeriodicAttack(rawDb: number, frameIndex: number, first: boolean): void {
    const hopMs = this.config.frameDurationMs;
    if (first) {
      this.smoothedRawDb = rawDb;
      this.levelVariationDb = 0;
    } else {
      const delta = rawDb - this.previousRawDb;
      if (delta >= REATTACK_RISE_DB) this.lastJumpFrame = frameIndex;
      const steadyBackground = this.levelVariationDb <= 0.5;
      const rise = this.config.attackRiseDb;
      if (delta >= (steadyBackground ? rise / 2 : 5)
        && (this.riseFrame < 0 || (frameIndex - this.riseFrame) * hopMs > ATTACK_PEAK_MS)) {
        this.riseFrame = frameIndex;
        this.steadyBackground = steadyBackground;
        this.risePeakDb = rawDb;
        // A stable background permits a soft key. A changing one needs a
        // stronger contrast against the longer average, even in syllable gaps.
        // Limit carry-over from a loud preceding note after a rest.
        const baseline = Math.min(this.smoothedRawDb, this.previousRawDb + rise);
        this.riseThresholdDb = steadyBackground ? this.previousRawDb + rise : baseline + BACKGROUND_CONTRAST_DB;
      }
      this.levelVariationDb += (Math.abs(delta) - this.levelVariationDb) * 0.125;
      const weight = rawDb > this.smoothedRawDb ? 0.1 : 0.025;
      this.smoothedRawDb += (rawDb - this.smoothedRawDb) * weight;
    }
    if (this.riseFrame >= 0 && (frameIndex - this.riseFrame) * hopMs <= ATTACK_PEAK_MS) {
      this.risePeakDb = Math.max(this.risePeakDb, rawDb);
    }
    this.previousRawDb = rawDb;
  }

  /** Free PESTO input at 5 ms. A stable period and a recent model pitch must agree.
   * The model's voicing confidence alone misses quiet keys and can follow a fading harmonic.
   */
  private processPeriodicFrame(
    events: PitchInputEvent[], frame: PitchFrame, frameIndex: number,
    period: NonNullable<PitchFrame['periodicity']>, rawDb: number, levelDb: number,
  ): void {
    const first = this.periodFrame < 0 || this.periodFrame !== frameIndex - 1;
    if (first) this.resetPeriodEvidence();
    this.periodFrame = frameIndex;
    this.trackPeriodicAttack(rawDb, frameIndex, first);
    const hopMs = this.config.frameDurationMs;
    const rawFloorDb = this.config.onsetLevelDb - 30;
    const previous = this.getAttackReferenceNote();
    // The 25 ms window needs two new 5 ms hops clear of the last strike.
    const guardFrames = Math.max(7, this.config.minNoteFrames, this.config.retriggerGuardFrames);
    const pastGuard = frameIndex - this.lastNoteOnFrame >= guardFrames;
    const pastRepeatGuard = frameIndex - this.lastNoteOnFrame >= Math.max(guardFrames, this.repeatRetriggerGuardFrames());

    this.updatePeriodicBreakAndAttack(rawDb, period.clarity, frame.transientRiseDb ?? 0, frameIndex);

    // Allow a noisier period only after a corroborated re-attack. Wait 20 ms
    // for the new key to displace the old one in the analysis window.
    const attackAgeMs = (frameIndex - this.rawAttackFrame) * hopMs;
    const fresh = this.rawAttackFrame >= 0 && attackAgeMs >= 20 && attackAgeMs <= 60;
    const clarityFloor = previous >= 0 && fresh ? 0.75 : 0.8;
    const clear = period.clarity >= clarityFloor && period.midi > 0 && period.midi < 127.5;
    if (clear) this.lastClearFrame = frameIndex;

    // Weak keys can have a reliable pitch with very low voicing confidence.
    // Never borrow a previous agreement across an invalid/unpitched model frame.
    const validModel = frame.prediction > 0 && frame.prediction < 127.5 && frame.confidence > 0;
    const modelVoiced = validModel && frame.confidence >= this.config.minConfidence;
    const noRecentPeriod = this.lastClearFrame < 0 || (frameIndex - this.lastClearFrame) * hopMs >= 35;
    // Keep the model path for aperiodic attacks and pitches outside the lag range.
    const modelOnly = period.clarity < 0.5 && modelVoiced && noRecentPeriod;
    // A quiet initial note needs an actual attack. Steady fan hum and a late
    // resonance can both have a clear period and a plausible weak prediction.
    const canStart = previous >= 0 || modelVoiced || (this.rawAttackFrame >= 0 && attackAgeMs <= 80);
    const audible = canStart && validModel && rawDb > rawFloorDb && levelDb > this.config.onsetLevelDb;
    const voiceModelMatch = modelVoiced
      && frame.confidence >= Math.max(0.65, this.config.minConfidence)
      && ((period.clarity < 0.5 && noRecentPeriod)
        || (period.midi > 0 && pitchMatch(period.midi, frame.prediction, 75)));
    const note = audible && (clear || modelOnly || voiceModelMatch)
      ? quantizeMidi(clear ? period.midi : frame.prediction) : -1;
    // A short dropout inside a phrase still uses the legato/repeat path.
    const starting = previous < 0 || (this.currentNote < 0
      && (frameIndex - this.suspendedNoteOffFrame) * hopMs >= 80);
    // A new attack must not inherit a stable candidate from a fading tail.
    // Limit the observation window so an initially unstable pitch can settle.
    const allowLongSustain = modelVoiced && frame.confidence >= Math.max(0.75, this.config.minConfidence);
    const startWindowLimitMs = allowLongSustain ? 100 : START_WINDOW_MS;
    const restart = starting && (this.riseFrame === frameIndex || this.pitchStableCount * hopMs >= startWindowLimitMs);
    if (note !== this.lastStableNote || note <= 0 || restart) {
      this.pitchStableCount = 0;
      this.pitchStableStartFrame = frameIndex;
      this.lastStableNote = note;
      this.modelSupportFrame = -1;
      this.lowestPeriodMidi = period.midi;
      this.highestPeriodMidi = period.midi;
      this.clearestPeriodMidi = period.midi;
      this.peakClarity = period.clarity;
      this.steadyPeriodSteps = 0;
    } else if (starting && clear) {
      if (period.clarity > this.peakClarity) {
        this.clearestPeriodMidi = period.midi;
        this.peakClarity = period.clarity;
      }
      this.lowestPeriodMidi = Math.min(this.lowestPeriodMidi, period.midi);
      this.highestPeriodMidi = Math.max(this.highestPeriodMidi, period.midi);
      this.steadyPeriodSteps = Math.abs(period.midi - this.previousPeriodMidi) <= 0.05
        ? this.steadyPeriodSteps + 1 : 0;
    }
    this.previousPeriodMidi = period.midi;
    const distance = Math.abs(note - frame.prediction);
    const agrees = distance <= 0.9 || Math.abs(distance - 12) <= 0.9;
    if (note > 0 && agrees) {
      this.modelSupportFrame = frameIndex;
    }
    this.pitchStableCount += 1;
    // A click can give one or two confident predictions without a period.
    // Retain immediate recovery when gaps leave only one observation.
    const immediate = first && modelOnly && this.currentNote < 0 && this.config.allowImmediateFirstFrame
      && frame.confidence >= this.config.onsetImmediateConfidence;
    const strong = agrees && modelVoiced && period.clarity >= 0.9;
    const required = strong ? Math.max(2, this.config.pitchStableFrames - 1)
      : Math.max(4, this.config.pitchStableFrames);
    const same = this.isSamePitchClass(note, previous);
    const repeatActive = this.isRepeatPitchClassActive(previous);
    const repeatHold = this.currentNote >= 0
      && note > 0
      && note !== this.currentNote
      && !this.isSamePitchClass(note, this.currentNote)
      && this.isRepeatWaitActive(this.currentNote)
      && (this.shouldTreatRepeatModePitchWobble(note) || this.shouldHoldRepeatModeUnexpectedPitch(note));
    const fastLegatoSwitch = this.config.fastResponse
      && !same
      && !repeatHold
      && this.currentNote >= 0
      && frame.confidence >= this.config.fastLegatoConfidence
      && agrees
      && this.isExpectedPitchClass(note);
    const fastGuidedRepeat = same && repeatActive && fresh && agrees;
    const confirmed = note > 0 && note < 128 && this.modelSupportFrame >= 0
      && (frameIndex - this.modelSupportFrame) * hopMs <= 20
      && (immediate || fastGuidedRepeat || fastLegatoSwitch || this.pitchStableCount >= required);
    const riseAgeMs = this.riseFrame < 0 ? Infinity : (frameIndex - this.riseFrame) * hopMs;
    const passesGuard = previous < 0 || (same && repeatActive ? pastRepeatGuard : pastGuard);
    // A transient can briefly land on the adjacent semitone. Also reject
    // pitch drift on a fading tail unless the model or a new rise supports it.
    if (confirmed && passesGuard && !repeatHold
      && (previous < 0 || this.rawAttackFrame < 0 || attackAgeMs >= 20 || period.clarity >= 0.9)
      && (starting || fresh || modelVoiced || rawDb >= this.noteRawPeakDb - 12 || riseAgeMs <= START_WINDOW_MS)
      && (!starting || immediate || this.canStartPeriodicNote(period, rawDb, riseAgeMs, modelVoiced, frame.confidence, agrees))
      // Beating can recover slowly to an almost perfectly periodic waveform.
      && (!same || !this.slowRecovery || period.clarity < 0.98)
      && (fresh || (!same && !this.isRecentlyReleased(note, frameIndex)))) {
      // Never backdate a newly corroborated pitch through a long disagreement.
      const onset = same ? this.rawAttackFrame : Math.max(this.pitchStableStartFrame, frameIndex - required + 1);
      if (this.currentNote >= 0) this.emitNoteOff(events, this.currentNote, frameIndex);
      this.emitNoteOn(events, note, frameIndex, Math.max(onset, this.lastNoteOnFrame + 1),
        levelDb, frame.attackDb, false, rawDb, frame.confidence);
      this.rawAttackFrame = -1;
      this.rawTroughFrame = -1;
      this.minBreakClarity = 1;
      return;
    }

    const fading = rawDb <= rawFloorDb || this.isBelowRawRelease(rawDb) || levelDb < this.config.releaseLevelDb;
    const lost = !modelVoiced && noRecentPeriod;
    if (fading || lost) {
      this.releaseCount += 1;
      if (this.currentNote >= 0 && this.releaseCount >= this.config.releaseFrames) {
        this.scheduleNoteOff(events, this.currentNote, frameIndex);
      }
      if (this.currentNote < 0 && this.suspendedNote >= 0 && this.releaseCount * hopMs >= 80) {
        this.suspendedNote = -1;
        this.rawAttackFrame = -1;
        this.noteRawPeakDb = -Infinity;
      }
    } else {
      this.releaseCount = 0;
      this.pendingOff = false;
    }
  }

  private canStartPeriodicNote(
    period: NonNullable<PitchFrame['periodicity']>, rawDb: number, riseAgeMs: number, modelVoiced: boolean,
    confidence: number, agrees: boolean,
  ): boolean {
    const durationMs = this.pitchStableCount * this.config.frameDurationMs;
    const clarity = period.clarity;
    // Outside the lag range, accept a sustained voiced prediction after a
    // full window even if the level was already high when tracking resumed.
    if (clarity < 0.5) return durationMs >= (riseAgeMs <= 80 ? 40 : START_WINDOW_MS);
    const spreadCents = (this.highestPeriodMidi - this.lowestPeriodMidi) * 100;
    const steady = clarity >= 0.95 && spreadCents <= 10;
    const centered = pitchMatch(this.clearestPeriodMidi, this.lastStableNote, 30);
    // A key can peak before its pitch settles. Keep that peak for the start
    // window, but never use it to validate a quiet tail or a later syllable.
    if (riseAgeMs <= START_WINDOW_MS && this.risePeakDb >= this.riseThresholdDb && rawDb >= this.riseThresholdDb - 4) {
      if (this.steadyBackground) {
        if (pitchMatch(period.midi, this.lastStableNote, this.config.centsTolerance)
          && (steady || this.steadyPeriodSteps >= 2)
          && (spreadCents <= this.config.centsTolerance || (clarity >= 0.95 && this.steadyPeriodSteps >= 3))) return true;
      } else {
        // In changing noise, wait two hops past the peak window and reject
        // swelling vowels or a glide hidden by rounding to one MIDI note.
        const strongRise = this.risePeakDb - this.riseThresholdDb >= BACKGROUND_CONTRAST_DB;
        if (riseAgeMs >= 35 && rawDb <= this.risePeakDb + 1 && this.pitchStableCount >= (strongRise ? 3 : 5)
          && this.steadyPeriodSteps >= 2 && centered && pitchMatch(period.midi, this.lastStableNote, 30)
          && pitchMatch(period.midi, this.clearestPeriodMidi, 10) && !period.upperHarmonicsDominate) return true;
      }
    }
    // Sustained singing / slow attack route (high model confidence with modest vibrato).
    if (modelVoiced
      && agrees
      && confidence >= Math.max(0.82, this.config.minConfidence)
      && durationMs >= 75
      && spreadCents <= 45
      && pitchMatch(period.midi, this.lastStableNote, this.config.centsTolerance)) {
      return true;
    }
    // A slow attack or an already sounding key needs independent voicing.
    return modelVoiced && steady && centered && durationMs >= START_WINDOW_MS;
  }

  private shouldStartNoteOn(
    expectedAssist: boolean,
    periodicExpectedAssist: boolean,
    confidence: number,
    quantized: number,
  ): boolean {
    if (expectedAssist) {
      return this.legatoHitCount(quantized) >= 2;
    }
    if (periodicExpectedAssist) {
      return this.pitchStableCount >= 3;
    }
    return this.shouldEmitNoteOn(confidence, true);
  }

  private shouldEmitNoteOn(confidence: number, allowImmediate: boolean): boolean {
    if (this.pitchStableCount >= this.config.pitchStableFrames) return true;
    if (
      allowImmediate
      && this.config.allowImmediateFirstFrame
      && this.pitchStableCount === 1
      && confidence >= this.config.onsetImmediateConfidence
    ) {
      return true;
    }
    return false;
  }

  /**
   * 高速反応かつ超高確信は 1 フレーム。それ以外は直近 3 フレーム中 2 ヒット。
   * 無音からの noteOn には使わない。
   */
  private isOctaveRelatedJump(quantized: number): boolean {
    if (this.currentNote < 0) return false;
    const diff = Math.abs(quantized - this.currentNote);
    return diff === 12 || diff === 24;
  }

  private shouldCommitPitchChange(
    quantized: number,
    levelDb: number,
    attackLevelDb: number,
    confidence: number,
    octaveRelated: boolean,
  ): boolean {
    if (octaveRelated) {
      const samePitchClass = this.isSamePitchClass(quantized, this.currentNote);
      if (samePitchClass && this.isRepeatPitchClassActive(this.currentNote)) {
        if (
          this.processingFrameIndex - this.lastNoteOnFrame
          < this.repeatRetriggerGuardFrames()
        ) {
          return false;
        }
        return this.hasRepeatModeAttack(
          attackLevelDb,
          quantized === this.currentNote,
          confidence,
        );
      }
      if (this.expectedPitchMidis.includes(quantized)) {
        if (this.recentLevelRise(levelDb) >= this.config.attackRiseDb) return true;
        return this.legatoHitCount(quantized) >= 2;
      }
    }
    return this.shouldEmitLegatoSwitch(quantized, confidence);
  }

  private shouldEmitLegatoSwitch(quantized: number, confidence: number): boolean {
    if (this.expectedPitchMask !== 0 && !this.isExpectedPitchClass(quantized)) {
      return this.pitchStableCount >= Math.max(2, this.config.pitchStableFrames);
    }
    if (
      !this.isOctaveRelatedJump(quantized)
      && this.config.fastResponse
      && confidence >= this.config.fastLegatoConfidence
    ) {
      return true;
    }
    return this.legatoHitCount(quantized) >= 2;
  }

  private isExpectedAssist(quantized: number, confidence: number, levelDb: number): boolean {
    if (this.expectedPitchMask === 0 || quantized < 0) return false;
    if (levelDb <= this.config.onsetLevelDb) return false;
    if (confidence < this.config.expectedAssistConfidence) return false;
    const pitchClass = ((quantized % 12) + 12) % 12;
    return (this.expectedPitchMask & (1 << pitchClass)) !== 0;
  }

  private pushLegatoHit(note: number): void {
    this.legatoHitNotes[this.legatoHitIndex] = note;
    this.legatoHitIndex = (this.legatoHitIndex + 1) % 3;
  }

  private legatoHitCount(note: number): number {
    let count = 0;
    if (this.legatoHitNotes[0] === note) count += 1;
    if (this.legatoHitNotes[1] === note) count += 1;
    if (this.legatoHitNotes[2] === note) count += 1;
    return count;
  }

  /** 設定上の安定待ち時間 (ms)。 */
  getPitchStableDurationMs(): number {
    return this.config.pitchStableFrames * this.config.frameDurationMs;
  }

  private isLikelyOctaveJump(
    quantized: number,
    levelDb: number,
    attackLevelDb: number,
    confidence: number,
  ): boolean {
    if (this.currentNote < 0) return false;
    const diff = Math.abs(quantized - this.currentNote);
    if (diff !== 12 && diff !== 24) return false;

    const rise = this.recentLevelRise(levelDb);
    if (this.isSamePitchClass(quantized, this.currentNote)
      && this.isRepeatPitchClassActive(this.currentNote)) {
      if (
        this.processingFrameIndex - this.lastNoteOnFrame
        < this.repeatRetriggerGuardFrames()
      ) {
        return true;
      }
      if (
        quantized > this.currentNote
        && !this.expectedPitchMidis.includes(quantized)
      ) {
        return true;
      }
      return !this.hasRepeatModeAttack(attackLevelDb, false, confidence);
    }

    if (this.expectedPitchMidis.includes(quantized)) {
      if (rise >= this.config.attackRiseDb) return false;
      if (this.shouldEmitLegatoSwitch(quantized, confidence)) return false;
      return true;
    }

    return rise < this.config.attackRiseDb;
  }

  private resumeSuspendedNote(
    note: number,
    frameIndex: number,
    restoreExpectedAtOnset = true,
  ): void {
    this.currentNote = note;
    this.noteOnFrame = frameIndex;
    this.releaseCount = 0;
    this.pendingOff = false;
    this.suspendedNote = -1;
    this.unvoicedAfterOffFrames = 0;
    if (restoreExpectedAtOnset) {
      this.currentNoteExpectedAtOnset = this.suspendedNoteExpectedAtOnset;
      this.suspendedNoteExpectedAtOnset = false;
    } else {
      this.currentNoteExpectedAtOnset = false;
    }
  }

  private allowsRepeatRetrigger(confidenceVoiced: boolean, expectedAssist: boolean): boolean {
    return confidenceVoiced || expectedAssist;
  }

  private emitNoteOn(
    events: PitchInputEvent[],
    note: number,
    frameIndex: number,
    onsetFrameIndex: number,
    levelDb?: number,
    attackLevelDb?: number,
    preserveAttackPeakReference = false,
    rawLevelDb?: number,
    frameConfidence?: number,
  ): void {
    const prevPeakAttackDb = this.notePeakAttackDb;
    const pitchClass = ((note % 12) + 12) % 12;
    this.currentNoteExpectedAtOnset = (
      this.expectedPitchMask !== 0
      && (this.expectedPitchMask & (1 << pitchClass)) !== 0
    );
    this.currentNote = note;
    this.noteOnFrame = frameIndex;
    this.lastNoteOnFrame = frameIndex;
    this.lastNoteOnsetFrame = onsetFrameIndex;
    this.releaseCount = 0;
    this.pendingOff = false;
    this.recentLevelDbRing.length = 0;
    this.recentFrameRing.length = 0;
    this.suspendedNote = -1;
    this.suspendedNoteOffFrame = -1;
    this.resetRepeatPeakState();
    if (frameConfidence !== undefined && Number.isFinite(frameConfidence) && frameConfidence > 0) {
      this.notePeakConfidence = frameConfidence;
    }
    if (levelDb !== undefined && Number.isFinite(levelDb)) {
      this.notePeakDb = levelDb;
      this.noteTroughDb = levelDb;
    }
    if (attackLevelDb !== undefined && Number.isFinite(attackLevelDb)) {
      if (
        preserveAttackPeakReference
        && Number.isFinite(prevPeakAttackDb)
      ) {
        const floor = prevPeakAttackDb - this.config.repeatPeakRecoveryMaxDropDb;
        this.notePeakAttackDb = Math.max(attackLevelDb, floor);
      } else {
        this.notePeakAttackDb = attackLevelDb;
      }
      this.noteTroughAttackDb = attackLevelDb;
    }
    if (rawLevelDb !== undefined && Number.isFinite(rawLevelDb)) {
      this.noteRawPeakDb = rawLevelDb;
    } else {
      this.noteRawPeakDb = -Infinity;
    }
    events.push({ type: 'noteOn', note, frameIndex, onsetFrameIndex });
  }

  private isBelowRawRelease(rawLevelDb: number | undefined): boolean {
    if (rawLevelDb === undefined || !Number.isFinite(rawLevelDb)) return false;
    if (!Number.isFinite(this.noteRawPeakDb)) return false;
    return rawLevelDb < this.noteRawPeakDb - this.config.releaseRawDropDb;
  }

  private repeatRetriggerGuardFrames(): number {
    const frameMs = Math.max(1, this.config.frameDurationMs);
    return Math.max(
      this.config.retriggerGuardFrames,
      Math.round(this.config.repeatRetriggerGuardMs / frameMs),
    );
  }

  private legatoReturnGuardFrames(): number {
    const frameMs = Math.max(1, this.config.frameDurationMs);
    if (this.config.legatoReturnGuardMs <= 0) {
      return 0;
    }
    return Math.round(this.config.legatoReturnGuardMs / frameMs);
  }

  private pushRecentRelease(
    note: number,
    frameIndex: number,
    expectedAtOnset: boolean,
  ): void {
    this.recentReleasedNotes[0] = this.recentReleasedNotes[1];
    this.recentReleasedNotes[1] = this.recentReleasedNotes[2];
    this.recentReleasedNotes[2] = note;
    this.recentReleasedFrames[0] = this.recentReleasedFrames[1];
    this.recentReleasedFrames[1] = this.recentReleasedFrames[2];
    this.recentReleasedFrames[2] = frameIndex;
    this.recentReleasedExpectedAtOnset[0] = this.recentReleasedExpectedAtOnset[1];
    this.recentReleasedExpectedAtOnset[1] = this.recentReleasedExpectedAtOnset[2];
    this.recentReleasedExpectedAtOnset[2] = expectedAtOnset;
  }

  private isExpectedPitchClass(note: number): boolean {
    if (this.expectedPitchMask === 0 || note < 0) {
      return false;
    }
    const pitchClass = ((note % 12) + 12) % 12;
    return (this.expectedPitchMask & (1 << pitchClass)) !== 0;
  }

  private isRecentlyReleased(quantized: number, frameIndex: number): boolean {
    const guardFrames = this.legatoReturnGuardFrames();
    if (guardFrames <= 0) {
      return false;
    }
    for (let index = 0; index < this.recentReleasedNotes.length; index += 1) {
      const releasedNote = this.recentReleasedNotes[index];
      const releasedFrame = this.recentReleasedFrames[index];
      if (releasedNote !== quantized || releasedFrame < 0) {
        continue;
      }
      if (frameIndex - releasedFrame >= guardFrames) {
        continue;
      }
      if (
        !this.recentReleasedExpectedAtOnset[index]
        && this.isExpectedPitchClass(quantized)
      ) {
        continue;
      }
      return true;
    }
    return false;
  }

  private shouldSuppressLegatoReturnToRecentNote(
    quantized: number,
    frameIndex: number,
  ): boolean {
    if (this.currentNote < 0) {
      return false;
    }
    return this.isRecentlyReleased(quantized, frameIndex);
  }

  private isExpectedReturnNote(quantized: number): boolean {
    if (this.expectedPitchMask === 0 || quantized < 0) {
      return false;
    }
    return this.expectedPitchMidis.length > 0
      ? this.expectedPitchMidis.includes(quantized)
      : this.isExpectedPitchClass(quantized);
  }

  /** 譜面が求める折り返しは、残響ではなく新しい打鍵があるときだけ通す。 */
  private allowsGuidedReturnAttack(
    quantized: number,
    frame: PitchFrame,
    attackLevelDb: number,
  ): boolean {
    if (!this.isExpectedReturnNote(quantized)) {
      return false;
    }
    const transientRiseDb = frame.transientRiseDb ?? 0;
    if (Number.isFinite(transientRiseDb) && transientRiseDb >= TRANSIENT_BREAK_RISE_DB) {
      return true;
    }
    if (this.hasRecentGuidedPeriodBreak()) {
      return true;
    }
    return this.recentAttackRiseWithinLookback(
      attackLevelDb,
      this.repeatAttackLookbackFrames(),
    ) >= GUIDED_REPEAT_RISE_DB;
  }

  private isSamePitchClass(a: number, b: number): boolean {
    if (a < 0 || b < 0) return false;
    const pcA = ((a % 12) + 12) % 12;
    const pcB = ((b % 12) + 12) % 12;
    return pcA === pcB;
  }

  private isRepeatPitchClassActive(note: number): boolean {
    if (note < 0) return false;
    const pitchClass = ((note % 12) + 12) % 12;
    // 譜面の期待音も再アタックを要求する。正解後のマスク更新を待たない。
    const mask = this.repeatPitchClassMask
      | (this.expectedPitchMidis.length > 0 ? this.expectedPitchMask : 0);
    return (mask & (1 << pitchClass)) !== 0;
  }

  /** 休符・お手本音後の誤ブロックを防ぐため、期待音あり時は期待音由来のみ同音待ちとする。 */
  private isSuspendedRepeatWaitActive(): boolean {
    return this.isRepeatPitchClassActive(this.suspendedNote)
      && (this.expectedPitchMask === 0 || this.suspendedNoteExpectedAtOnset);
  }

  /** 受理済み同音待ちまたは repeat マスクのみでホールド・半音揺れ抑制を有効化。 */
  private isRepeatWaitActive(note: number): boolean {
    if (!this.isRepeatPitchClassActive(note)) {
      return false;
    }
    const pitchClass = ((note % 12) + 12) % 12;
    if ((this.repeatPitchClassMask & (1 << pitchClass)) !== 0) {
      return true;
    }
    return this.currentNoteExpectedAtOnset;
  }

  /** 同音待ち中に期待実音以外へ逸れた誤検出はレガート切替しない。 */
  private shouldHoldRepeatModeUnexpectedPitch(quantized: number): boolean {
    if (this.currentNote < 0 || !this.isRepeatWaitActive(this.currentNote)) {
      return false;
    }
    if (this.shouldTreatRepeatModePitchWobble(quantized)) {
      return false;
    }
    if (this.isOctaveRelatedJump(quantized)) {
      return false;
    }
    if (this.expectedPitchMidis.includes(quantized)) {
      return false;
    }
    if (this.expectedPitchMask !== 0) {
      const pitchClass = ((quantized % 12) + 12) % 12;
      if ((this.expectedPitchMask & (1 << pitchClass)) !== 0) {
        return false;
      }
    }
    return true;
  }

  /** 同音・オクターブ・期待されていない半音揺れは再発音にしない。 */
  private shouldTreatRepeatModePitchWobble(quantized: number): boolean {
    if (this.currentNote < 0 || !this.isRepeatPitchClassActive(this.currentNote)) {
      return false;
    }
    if (quantized === this.currentNote) {
      return true;
    }
    if (this.isSamePitchClass(quantized, this.currentNote)) {
      if (
        quantized !== this.currentNote
        && this.isOctaveRelatedJump(quantized)
        && quantized > this.currentNote
        && !this.expectedPitchMidis.includes(quantized)
      ) {
        return true;
      }
      if (quantized !== this.currentNote && this.isOctaveRelatedJump(quantized)) {
        return false;
      }
      return true;
    }
    if (!this.isRepeatWaitActive(this.currentNote)) {
      return false;
    }
    // 楽譜が実際に半音進行を要求している場合はレガート遷移を許す。
    const nextPc = ((quantized % 12) + 12) % 12;
    if ((this.expectedPitchMask & (1 << nextPc)) !== 0) return false;
    return Math.abs(quantized - this.currentNote) === 1;
  }

  private updateRepeatPeakAndDip(
    levelDb: number,
    attackLevelDb: number,
    frameIndex: number,
  ): void {
    if (levelDb > this.notePeakDb) {
      this.notePeakDb = levelDb;
    }
    if (attackLevelDb > this.notePeakAttackDb) {
      this.notePeakAttackDb = attackLevelDb;
    }
    this.updateRepeatTroughOnly(levelDb, attackLevelDb, frameIndex);
  }

  private updateRepeatTroughOnly(
    levelDb: number,
    attackLevelDb: number,
    frameIndex: number,
  ): void {
    const dipDb = this.notePeakAttackDb - attackLevelDb;
    if (dipDb >= VOCAL_REPEAT_DIP_DB) {
      this.vocalDippedFromPeak = true;
    }
    if (dipDb >= Math.min(this.config.repeatDipDb, GUIDED_REPEAT_DIP_DB)) {
      this.guidedDippedFromPeak = true;
    }
    if (dipDb >= this.config.repeatDipDb) {
      this.dippedFromPeak = true;
    }
    if ((this.dippedFromPeak || this.guidedDippedFromPeak || this.vocalDippedFromPeak) && attackLevelDb <= this.noteTroughAttackDb) {
      this.noteTroughAttackDb = attackLevelDb;
      this.noteTroughAttackFrame = frameIndex;
    }
  }

  private repeatAttackLookbackFrames(): number {
    const frameMs = Math.max(1, this.config.frameDurationMs);
    return Math.max(
      this.config.retriggerLookbackFrames,
      Math.round(this.config.repeatAttackWindowMs / frameMs),
    );
  }

  private guidedBreakAttackLookbackFrames(): number {
    return Math.max(
      this.repeatAttackLookbackFrames(),
      Math.round(GUIDED_REPEAT_BREAK_ATTACK_WINDOW_MS / Math.max(1, this.config.frameDurationMs)),
    );
  }

  private recentLookbackStart(lookbackFrames: number): number {
    const latestFrame = this.processingFrameIndex;
    const earliestFrame = latestFrame - lookbackFrames + 1;
    let start = 0;
    while (start < this.recentFrameRing.length && this.recentFrameRing[start] < earliestFrame) {
      start += 1;
    }
    return start;
  }

  private hasRepeatModeAttack(
    attackLevelDb: number,
    requirePeakRecovery = false,
    frameConfidence = 0,
  ): boolean {
    const periodBreak = this.hasRecentGuidedPeriodBreak();
    const vocalBreak = this.hasRecentGuidedVoicingBreak(frameConfidence);
    // 周期情報がある同音待ちでは、音量だけの揺れを再発音にしない。
    if (this.guidedPeriodicitySeen && !periodBreak && !vocalBreak) return false;
    const hasDip = vocalBreak
      ? this.vocalDippedFromPeak
      : periodBreak
        ? this.guidedDippedFromPeak
        : this.dippedFromPeak;
    if (!hasDip) return false;
    const riseDb = vocalBreak
      ? VOCAL_REPEAT_RISE_DB
      : periodBreak
        ? GUIDED_REPEAT_RISE_DB
        : this.config.repeatRiseDb;
    const peakDropDb = vocalBreak
      ? VOCAL_REPEAT_PEAK_RECOVERY_MAX_DROP_DB
      : periodBreak
        ? GUIDED_REPEAT_PEAK_RECOVERY_MAX_DROP_DB
        : this.config.repeatPeakRecoveryMaxDropDb;
    if (attackLevelDb - this.noteTroughAttackDb < riseDb) return false;
    if (
      requirePeakRecovery
      && Number.isFinite(this.notePeakAttackDb)
      && attackLevelDb < this.notePeakAttackDb - peakDropDb
    ) {
      return false;
    }
    const lookbackFrames = (periodBreak || vocalBreak)
      ? this.guidedBreakAttackLookbackFrames()
      : this.repeatAttackLookbackFrames();
    return this.recentAttackRiseWithinLookback(
      attackLevelDb,
      lookbackFrames,
    ) >= riseDb;
  }

  private recentAttackRiseWithinLookback(attackLevelDb: number, lookbackFrames: number): number {
    const start = this.recentLookbackStart(lookbackFrames);
    let minRecent = attackLevelDb;
    for (let i = start; i < this.recentAttackDbRing.length; i += 1) {
      minRecent = Math.min(minRecent, this.recentAttackDbRing[i] ?? attackLevelDb);
    }
    return attackLevelDb - minRecent;
  }

  private emitNoteOff(
    events: PitchInputEvent[],
    note: number,
    frameIndex: number,
  ): void {
    if (this.currentNote !== note) return;
    this.suspendedNoteExpectedAtOnset = this.currentNoteExpectedAtOnset;
    this.suspendedNote = note;
    this.suspendedNoteOffFrame = frameIndex;
    this.unvoicedAfterOffFrames = 0;
    this.currentNote = -1;
    this.noteOnFrame = -1;
    this.releaseCount = 0;
    this.pendingOff = false;
    this.pushRecentRelease(note, frameIndex, this.currentNoteExpectedAtOnset);
    events.push({ type: 'noteOff', note, frameIndex });
  }

  private scheduleNoteOff(
    events: PitchInputEvent[],
    note: number,
    frameIndex: number,
  ): void {
    const noteDuration = frameIndex - this.noteOnFrame;
    if (noteDuration < this.config.minNoteFrames) {
      this.pendingOff = true;
      this.pendingOffFrame = frameIndex;
      return;
    }
    this.emitNoteOff(events, note, frameIndex);
  }

  private flushPendingOff(events: PitchInputEvent[], frameIndex: number): void {
    if (!this.pendingOff || this.currentNote < 0) return;
    const noteDuration = frameIndex - this.noteOnFrame;
    if (noteDuration >= this.config.minNoteFrames) {
      this.emitNoteOff(events, this.currentNote, frameIndex);
    }
  }

  private recordLevels(
    levelDb: number,
    attackLevelDb: number,
    frameIndex: number,
  ): void {
    this.recentFrameRing.push(frameIndex);
    this.recentLevelDbRing.push(levelDb);
    this.recentAttackDbRing.push(attackLevelDb);
    const maxRing = Math.max(
      this.config.retriggerLookbackFrames,
      this.config.retriggerGuardFrames,
      this.repeatRetriggerGuardFrames(),
      this.repeatAttackLookbackFrames(),
      this.guidedBreakAttackLookbackFrames(),
    );
    if (this.recentFrameRing.length > maxRing) {
      this.recentFrameRing.shift();
    }
    if (this.recentLevelDbRing.length > maxRing) {
      this.recentLevelDbRing.shift();
    }
    if (this.recentAttackDbRing.length > maxRing) {
      this.recentAttackDbRing.shift();
    }
  }

  private recentTroughIndex(): number {
    const start = this.recentLookbackStart(this.config.retriggerLookbackFrames);
    let trough = -1;
    for (let i = start; i < this.recentLevelDbRing.length; i += 1) {
      if (trough < 0 || this.recentLevelDbRing[i] <= this.recentLevelDbRing[trough]) trough = i;
    }
    return trough;
  }

  private recentLevelRise(levelDb: number): number {
    const trough = this.recentTroughIndex();
    return trough < 0 ? 0 : Math.max(0, levelDb - this.recentLevelDbRing[trough]);
  }

  private resolveRepeatModeOnsetFrameIndex(frameIndex: number): number {
    const lookbackStart = frameIndex - this.repeatAttackLookbackFrames();
    let onsetFrameIndex = Math.max(this.lastNoteOnFrame + 1, lookbackStart);
    const troughFrame = this.noteTroughAttackFrame >= 0
      ? this.noteTroughAttackFrame
      : this.noteTroughFrame;
    if (troughFrame >= 0) {
      onsetFrameIndex = Math.max(onsetFrameIndex, troughFrame + 1);
    }
    return onsetFrameIndex;
  }

  private blocksMklCandidate(frame: PitchFrame, predicted: number): boolean {
    if (frame.confidence < this.config.minConfidence || !(frame.prediction > 0)) return false;
    const held = this.getAttackReferenceNote();
    if (predicted === held) return false;
    // 周期は同音のまま、モデルだけが半音揺れた場合は最大 2 観測まで候補を保留。
    // 譜面上の半音進行は保留しない。確定にはモデルも同音に戻る必要がある。
    return Math.abs(predicted - held) !== 1 || this.isExpectedPitchClass(predicted)
      || (this.lastStableNote === predicted && this.pitchStableCount >= 2)
      || !frame.periodicity
      || quantizeMidi(frame.periodicity.midi) !== held;
  }

  /** 短いスペクトル変化を、同音の周期復帰とその帯域の再上昇で確認する。 */
  private mklRepeatOnset(frame: PitchFrame, frameIndex: number, attackLevelDb: number): number {
    const age = frame.mklOnsetAgeMs ?? Infinity;
    if (!(age >= 10 && age <= 40) || this.config.frameDurationMs !== 5
      || this.config.instrumentFamily === 'sustained') return -1;
    const onset = frameIndex - Math.round(age / 5);
    if ((this.mklSnappedFrames & (1 << (frameIndex - onset))) !== 0) return -1;
    // 前回の確定後に起きた新しい候補のみ。間隔は確定時刻ではなく前回の発音位置から測る。
    if (onset <= this.mklBlockedFrame || onset <= this.lastNoteOnFrame
      || onset - this.lastNoteOnsetFrame < 6
      || frameIndex - this.lastNoteOnFrame < 10) return -1;
    if (frame.attackMidi !== this.currentNote || frame.attackDb === undefined
      || !Number.isFinite(frame.attackDb) || frame.confidence < this.config.minConfidence
      || quantizeMidi(frame.prediction) !== this.currentNote
      || !frame.periodicity || !(frame.periodicity.clarity >= 0.85)
      || quantizeMidi(frame.periodicity.midi) !== this.currentNote) return -1;
    const dip = this.notePeakAttackDb - this.noteTroughAttackDb;
    const weakStrike = dip >= 8 && frame.periodicity.clarity >= 0.9 && frame.confidence >= 0.85;
    return dip >= 3 && this.notePeakAttackDb - attackLevelDb <= 15
      && this.recentAttackRiseWithinLookback(attackLevelDb, 7) >= (weakStrike ? 1.5 : 2.5)
      ? onset : -1;
  }

  private tryRetrigger(
    events: PitchInputEvent[],
    levelDb: number,
    attackLevelDb: number,
    frameIndex: number,
    frame: PitchFrame,
  ): void {
    const frameConfidence = frame.confidence;
    if (this.currentNote < 0) return;
    if (frameIndex - this.lastNoteOnFrame < this.config.retriggerGuardFrames) {
      if (!this.isRepeatPitchClassActive(this.currentNote)) {
        this.recordLevels(levelDb, attackLevelDb, frameIndex);
      }
      return;
    }

    if (this.isRepeatWaitActive(this.currentNote)) {
      const mklOnset = this.mklRepeatOnset(frame, frameIndex, attackLevelDb);
      if (mklOnset < 0 && frameIndex - this.lastNoteOnFrame < this.repeatRetriggerGuardFrames()) {
        this.recordLevels(levelDb, attackLevelDb, frameIndex);
        return;
      }
      if (mklOnset >= 0 || this.hasRepeatModeAttack(attackLevelDb, true, frameConfidence)) {
        const note = this.currentNote;
        const onsetFrameIndex = mklOnset >= 0 ? mklOnset : this.resolveRepeatModeOnsetFrameIndex(frameIndex);
        this.emitNoteOff(events, note, frameIndex);
        this.emitNoteOn(
          events,
          note,
          frameIndex,
          onsetFrameIndex,
          levelDb,
          attackLevelDb,
          true,
          mklOnset >= 0 ? frame.rawLevelDb : undefined,
          frameConfidence,
        );
      }
      return;
    }

    this.recordLevels(levelDb, attackLevelDb, frameIndex);
    if (this.guidedPeriodicitySeen && !this.hasRecentGuidedPeriodBreak()) {
      return;
    }
    const trough = this.recentTroughIndex();
    if (trough >= 0 && levelDb - this.recentLevelDbRing[trough] >= this.config.attackRiseDb
      && (!this.config.retriggerRequiresPitchBandRise
        || this.recentAttackRiseWithinLookback(attackLevelDb, this.config.retriggerLookbackFrames)
          >= this.config.attackRiseDb)) {
      const note = this.currentNote;
      const onsetFrameIndex = Math.max(
        this.lastNoteOnFrame + 1,
        Math.min(frameIndex, this.recentFrameRing[trough] + 1),
      );
      this.emitNoteOff(events, note, frameIndex);
      this.emitNoteOn(events, note, frameIndex, onsetFrameIndex, levelDb, attackLevelDb, false, undefined, frameConfidence);
    }
  }

  /** 正解待ちの音やオクターブ誤検出が変わっても測定帯域を保持する。 */
  getAttackReferenceNote(): number {
    return this.currentNote >= 0 ? this.currentNote : this.suspendedNote;
  }

  getCurrentNote(): number {
    return this.currentNote;
  }
}
