/**
 * アプリケーション全体の型定義
 */

import type { CompositePhraseDefinition } from '@/utils/compositePhraseEngine';
import type { AdlibPattern } from '@/utils/earTrainingPhrasePairEngine';
import type { EarTrainingPhrasePairAdlibStep } from '@/utils/earTrainingPhrasePairAdlibAdapter';

// ===== 基本的なゲーム状態 =====

export type GameMode = 'practice' | 'performance';
export type InstrumentMode = 'piano' | 'guitar';
export type InputMethod = 'midi' | 'voice' | 'touch';
import type { AppLocale, LocalizedI18nMap } from '@/i18n/locales';
import type { NotationInstrumentClef, NotationInstrumentId } from '@/utils/notationInstrument';

// ===== コードネーム表示システム =====

export interface ChordSymbol {
  id: string;           // ユニークID
  root: string;         // ルート音名（例: "C", "F#", "Bb"）
  kind: string;         // コードタイプ（例: "major-seventh", "minor-seventh", "diminished-seventh"）
  displayText: string;  // 表示用テキスト（例: "CM7", "Fm7", "Bdim7"）
  measureNumber: number; // 小節番号
  timeOffset: number;   // 小節内での時間オフセット（0-1）
}

export interface ChordInfo {
  startTime: number;    // 開始時刻（秒）
  endTime?: number;     // 終了時刻（秒、次のコードまで）
  symbol: ChordSymbol;  // コードシンボル情報
  originalSymbol: ChordSymbol; // 移調前の元のシンボル（移調表示用）
}

// ===== ノーツデータ =====

export type NoteHand = 'right' | 'left' | 'both';

export interface NoteData {
  id: string;
  time: number;      // 秒単位での時間
  pitch: number;     // MIDIノート番号 (21-108)
  duration?: number;  // 秒単位での音価（MusicXMLから取得、オートプレイ用）
  appearTime?: number; // ノーツが表示される時間（計算で設定）
  noteName?: string;  // MusicXMLから取得した音名（例: "C", "D#", "Eb"）
  hand?: NoteHand;   // 右手(staff=1) / 左手(staff=2) / 両手ユニゾン
}

// ===== Phase 2: ゲームエンジン型定義 =====

export type NoteState = 'waiting' | 'visible' | 'hit' | 'good' | 'perfect' | 'missed' | 'completed';

export interface ActiveNote extends NoteData {
  state: NoteState;
  hitTime?: number;
  timingError?: number;
  y?: number; // 描画用Y座標（PIXI.js用）
  previousY?: number; // 前フレームのY座標（判定ライン通過検出用）
  _lastLogicY?: number; // ロジック更新時のY座標（フレームスキップ耐性のある通過検出用）
  judged?: boolean; // Miss判定の重複を防ぐフラグ
  crossingLogged?: boolean; // 判定ライン通過ログの重複を防ぐフラグ
  /** 音源なしBGM合成ガイド音を既に再生したか（幾何検出を逃した場合の時刻フォールバック用） */
  bgmSynthLogged?: boolean;
}

export interface JudgmentTiming {
  perfectMs: number;  // ±50ms
  goodMs: number;     // ±300ms
  missMs: number;     // それ以外
}

export interface NoteHit {
  noteId: string;
  inputNote: number;
  timingError: number;
  judgment: 'perfect' | 'good' | 'miss';
  timestamp: number;
}

export interface MusicalTiming {
  currentTime: number;
  audioTime: number;
  latencyOffset: number;
  beatTime?: number;
  measureTime?: number;
}

export interface NotesCollection {
  notes: NoteData[];
  metadata: {
    totalNotes: number;
    duration: number;
    minPitch: number;
    maxPitch: number;
  };
}

// ===== 楽曲データ =====

export interface SongMetadata {
  id: string;
  title: string;
  artist: string;
  bpm?: number;
  difficulty: number; // 1-5
  duration: number;   // 秒
  audioFile: string;
  notesFile: string;
  musicXmlFile?: string; // MusicXMLファイルのパス
  genreCategory: string;
  previewStart?: number; // プレビュー開始時間
  tags?: string[];
  /** MusicXMLがあっても譜面を表示しない */
  hide_sheet_music?: boolean;
  /** リズム譜モード - 符頭の高さを一定にして表示 */
  use_rhythm_notation?: boolean;
  /** 範囲複製: 元曲ID */
  source_song_id?: string | null;
  /** 範囲指定方式: measure=小節, time=時間 */
  range_type?: 'measure' | 'time' | null;
  range_start_measure?: number | null;
  range_end_measure?: number | null;
  range_start_time?: number | null;
  range_end_time?: number | null;
  audio_start_time?: number | null;
  audio_end_time?: number | null;
  audio_padding_measures?: number | null;
  audio_padding_seconds?: number | null;
  /** 手フィルタ: 'right'=右手のみ, 'left'=左手のみ, null/undefined=両手 */
  hand_filter?: 'right' | 'left' | null;
  /** レッスン課題の表示名（lesson_songs）。設定時はリザルトで songs.title より優先 */
  lesson_display_title?: string | null;
  lesson_display_title_en?: string | null;
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  bpm?: number;
  difficulty: number; // 1-5
  duration: number;   // 秒
  audioFile: string;
  notesFile: string;
  musicXmlFile?: string; // MusicXMLファイルのパス
  genreCategory: string;
  previewStart?: number; // プレビュー開始時間
  tags?: string[];
  json_url?: string;
  usage_type?: 'general' | 'lesson';
  /** MusicXMLがあっても譜面を表示しない */
  hide_sheet_music?: boolean;
  /** リズム譜モード - 符頭の高さを一定にして表示 */
  use_rhythm_notation?: boolean;
  /** 手フィルタ: 'right'=右手のみ, 'left'=左手のみ, null/undefined=両手 */
  hand_filter?: 'right' | 'left' | null;
}

// ===== ゲーム設定 =====

export interface GameSettings {
  // 音量設定
  masterVolume: number;        // 0-1
  musicVolume: number;         // 0-1
  midiVolume: number;          // 0-1
  soundEffectVolume: number;   // 0-1 (ファンタジーモード効果音音量)
  bgmVolume: number;           // 0-1 (ファンタジーモードBGM音量)
  
  // ファンタジーモード設定
  playRootSound?: boolean;      // ルート音を鳴らすか
  rootSoundVolume?: number;     // ルート音量(0-1)
  
  // ゲーム設定
  notesSpeed: number;          // 0.5-3.0
  playbackSpeed: number;       // 0.25-2.0
  instrumentMode: InstrumentMode;
  
  // 判定設定
  /** 記譜表示の追加オクターブシフト（-3〜+3、表示のみ。gameSettings に永続化） */
  notationOctaveShift: number;
  
  // タイミング調整設定
  /** 楽譜データの時間調整 (ms) - ノーツタイミングを±400msまで補正 */
  timingAdjustment: number;    // -400 to +400 (ms)
  
  // 表示設定
  showNoteNames: boolean; // (deprecated) True if legacy for note names
  /** 統一された音名表示モード（鍵盤・ノーツ共通）: off | abc | solfege */
  noteNameStyle: 'off' | 'abc' | 'solfege';
  /** 簡易表示モード: 複雑な音名を基本音名に変換 */
  simpleDisplayMode: boolean;
  /** 楽譜表示のオン/オフ設定 */
  showSheetMusic: boolean;
  /** 楽譜をコードネームのみ表示 */
  sheetMusicChordsOnly: boolean;
  showFPS: boolean;
  /** シークバーの表示/非表示 */
  showSeekbar: boolean;
  /** ヘッダーの表示/非表示 */
  showHeader: boolean;
  
  // ビューポート設定（動的レイアウト対応）
  /** ゲームエリア（ノーツ降下領域を含むキャンバス）の高さ(px) */
  viewportHeight: number;
  /** ピアノ鍵盤エリアの高さ(px) */
  pianoHeight: number;
  
  // 入力デバイス
  inputMethod: InputMethod;          // 入力方式（MIDI / 音声）
  selectedMidiDevice: string | null;
  selectedAudioDevice: string | null; // 音声入力デバイス
  /** 再生（プレイバック）出力デバイス。対応ブラウザのみ反映される */
  selectedAudioOutputDevice: string | null;
  
  // キー設定
  transpose: number;           // -6 to +6 (半音)
  
  /** 記譜楽器プリセット ID */
  notationInstrumentId: NotationInstrumentId;
  
  /** 追加レイテンシ補正（秒）。正の値で描画/判定を遅らせる、負で早める */
  latencyAdjustment?: number;
  
  /** 練習モードのガイド設定: off | key | key_auto */
  practiceGuide?: 'off' | 'key' | 'key_auto';
  
  /** パフォーマンスモード（軽量化） */
  performanceMode: 'standard' | 'lightweight' | 'ultra_light';
  
  /** 音声認識の感度 (1-5, デフォルト3) */
  voiceSensitivity: number;

  /** マイク認識。single は PESTO、chord は PitchPlease。未指定は chord。 */
  voiceRecognitionMode?: import('@/utils/pitchInput/voiceRecognitionMode').VoiceRecognitionMode;

  /** Webマイクのエコーキャンセル。falseで演奏音の抑制を切り分ける。未指定はtrue。 */
  voiceEchoCancellation?: boolean;

  /** OSMD マイク時の再生経路。speaker は伴奏を一段下げ、headphones は通常音量。未指定は speaker。 */
  voiceOutputRoute?: import('@/utils/voiceOutputRoute').VoiceOutputRoute;

  /** Webマイクの取得チャンネル（1始まり。2以上はマルチチャンネル取得・AEC自動OFF）。 */
  voiceInputChannel?: number;

  /** 低音読み取り: ON で認識入力を +12 半音してから実音へ戻す */
  voiceLowRegister?: boolean;

  /** 記譜クレフ override（null=楽器プリセット） */
  notationClefOverride?: NotationInstrumentClef | null;

  /** 記譜移調 override 半音（null=楽器プリセット） */
  notationTranspositionOverride?: number | null;

  /** 鍵盤表示: 出題音域フィット / 88鍵盤（全モード共通） */
  webKeyboardDisplayMode?: 'questionRangeFit' | 'full88';
}

// ===== 採点システム =====

export interface JudgmentResult {
  type: 'good' | 'miss';
  timingError: number;         // ms
  noteId: string;
  timestamp: number;
}

export interface GameScore {
  totalNotes: number;
  goodCount: number;
  missCount: number;
  combo: number;
  maxCombo: number;
  accuracy: number;            // 0-1
  score: number;               // 0-1000
  rank: ScoreRank;
}

export type ScoreRank = 'S' | 'A' | 'B' | 'C' | 'D';

// ===== ゲーム状態 =====

export interface GameState {
  // ゲーム基本状態
  mode: GameMode;
  isPlaying: boolean;
  isPaused: boolean;
  currentTime: number;         // 秒
  
  // 楽曲情報
  currentSong: SongMetadata | null;
  notes: NoteData[];
  rawNotes: NoteData[]; // <--- 追加: 加工前のノートデータ
  musicXml: string | null; // <--- 追加: 移調済みMusicXML
  chords: ChordInfo[]; // <--- 追加: コードネーム情報
  activeNotes: Set<string>;    // 現在表示中のノートID
  
  // ABリピート（練習モード）
  abRepeat: {
    enabled: boolean;
    startTime: number | null;
    endTime: number | null;
  };
  
  // スコア情報
  score: GameScore;
  judgmentHistory: JudgmentResult[];
  
  // 設定
  settings: GameSettings;
  
  // UI状態
  isSettingsOpen: boolean;
  currentTab: 'practice' | 'performance' | 'songs';
  /** リザルトモーダル表示 */
  resultModalOpen: boolean;
  
  // デバッグ情報
  debug: {
    fps: number;
    renderTime: number;
    audioLatency: number;
  };
  
  // レッスン情報（レッスンから起動した場合）
  lessonContext?: {
    lessonId: string;
    clearConditions: ClearConditions;
    /** lesson_songs の表示名（リザルト等。未設定時は songs.title） */
    lessonSongTitle?: string | null;
    lessonSongTitleEn?: string | null;
  };
  
  // ミッション情報（ミッションから起動した場合）
  missionContext?: {
    missionId: string;
    songId: string;
    clearConditions?: ClearConditions;
  };
}

// ===== 入力システム =====

export interface InputEvent {
  type: 'noteOn' | 'noteOff';
  note: number;
  velocity?: number;
  timestamp: number;
  source: 'midi';
}

export interface MidiDevice {
  id: string;
  name: string;
  manufacturer?: string;
  connected: boolean;
}

// ===== 描画システム =====

export interface RenderData {
  notes: NoteData[];
  currentTime: number;
  viewportWidth: number;
  viewportHeight: number;
  notesSpeed: number;
  instrumentMode: InstrumentMode;
}

export interface PIXIRendererConfig {
  width: number;
  height: number;
  backgroundColor: number;
  transparent: boolean;
  antialias: boolean;
  powerPreference: 'default' | 'high-performance' | 'low-power';
}

// ===== エフェクトシステム =====

export interface Effect {
  id: string;
  type: 'hit' | 'miss' | 'combo' | 'perfect';
  x: number;
  y: number;
  startTime: number;
  duration: number;
  data?: any;
}

// ===== 設定パネル =====

export interface SettingsSection {
  id: string;
  title: string;
  icon?: string;
  items: SettingsItem[];
}

export interface SettingsItem {
  id: string;
  type: 'slider' | 'select' | 'toggle' | 'button';
  label: string;
  value: any;
  options?: Array<{ label: string; value: any }>;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: any) => void;
}

// ===== エラーハンドリング =====

export interface GameError {
  code: string;
  message: string;
  details?: any;
  timestamp: number;
  recoverable: boolean;
}

export type ErrorType = 
  | 'AUDIO_INIT_FAILED'
  | 'MIDI_CONNECTION_FAILED'
  | 'SONG_LOAD_FAILED'
  | 'RENDER_ERROR'
  | 'AUDIO_CONTEXT_ERROR';

// ===== API/データローディング =====

export interface LoadingState {
  isLoading: boolean;
  progress: number;        // 0-1
  currentStep: string;
  error: GameError | null;
}

export interface SongLibrary {
  categories: Array<{
    id: string;
    name: string;
    songs: SongMetadata[];
  }>;
  featured: SongMetadata[];
  recent: SongMetadata[];
}

// ===== ユーティリティ型 =====

export type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};

export type RequiredFields<T, K extends keyof T> = T & Required<Pick<T, K>>;

export type EventCallback<T = any> = (data: T) => void;

export interface EventBus {
  on<T>(event: string, callback: EventCallback<T>): void;
  off<T>(event: string, callback: EventCallback<T>): void;
  emit<T>(event: string, data: T): void;
  clear(): void;
}

// ===== レスポンシブ設計 =====

export type ScreenSize = 'mobile' | 'tablet' | 'desktop';

export interface ViewportInfo {
  width: number;
  height: number;
  screenSize: ScreenSize;
  isPortrait: boolean;
  devicePixelRatio: number;
}

// ===== パフォーマンス監視 =====

export interface PerformanceMetrics {
  fps: number;
  frameTime: number;
  renderTime: number;
  updateTime: number;
  memoryUsage?: number;
  activeNotes: number;
  totalNotes: number;
}

// ===== 既存システム統合用 =====

export interface LegacyGameInstance {
  lastSeekTime: number;
  seekCooldownTime: number;
  isJustAfterSeek: boolean;
  isInLoop: boolean;
  isSkipping: boolean;
  setAutoPlayMode?: (enabled: boolean) => void;
  getNoteNameFromPitch?: (pitch: number) => string;
  state?: {
    noteNames?: {
      display: boolean;
    };
  };
}

// 既存のインターフェースとの互換性
export interface CompatibilityLayer {
  audioController: any;
  midiController: any;
  piano: any;
  guitar: any;
}

export type JudgmentEvent = JudgmentResult;

// ===== MIDI関連の型定義 =====

export interface MidiMessage {
  data: Uint8Array;
  timeStamp: number;
}

export interface MidiInput {
  id: string;
  name: string;
  manufacturer?: string;
  state: string;
  connection: string;
  addEventListener: (type: string, listener: (event: any) => void) => void;
  removeEventListener: (type: string, listener: (event: any) => void) => void;
  onmidimessage: ((event: { data: Uint8Array }) => void) | null;
}

export interface MidiAccess {
  inputs: Map<string, MidiInput>;
  outputs: Map<string, any>;
  onstatechange: ((event: any) => void) | null;
  sysexEnabled: boolean;
}

export interface ToneSampler {
  toDestination(): ToneSampler;
  triggerAttack(note: string | number, time?: number, velocity?: number): void;
  triggerRelease(note: string | number, time?: number): void;
  connect(destination: any): void;
  dispose(): void;
}

export interface ToneFrequency {
  toFrequency(): number;
}

export interface ToneStatic {
  Sampler: new (options: any) => ToneSampler;
  Frequency: new (note: string | number) => ToneFrequency;
  context: any;
}

export interface MidiControllerOptions {
  onNoteOn: (note: number, velocity?: number, domTimeStampMs?: number) => void;
  onNoteOff: (note: number) => void;
  onConnectionChange?: (connected: boolean) => void;
  playMidiSound?: boolean; // 音声再生の有効/無効（デフォルト: true）
}

export interface ClearConditions {
  key?: number;
  speed?: number;
  rank?: string;
  count?: number;  // requires_days が true の場合は日数、false の場合は総回数
  notation_setting?: 'notes_chords' | 'chords_only' | 'both';
  requires_days?: boolean;  // 日数条件かどうか（true: 日数でカウント、false: 回数でカウント）
  daily_count?: number;  // 1日あたりの必要クリア回数（requires_days が true の場合に使用）
}

// ファンタジーモード関連の型定義
export type FantasyStageUsageType = 'fantasy' | 'lesson' | 'both';

// ファンタジーモードのランク（S/A/B/C/D）
export type FantasyRank = 'S' | 'A' | 'B' | 'C' | 'D';

// リピート転調設定の型
export type RepeatTranspositionMode = 'off' | '+1' | '+5' | '-1' | '-5' | 'random';

export interface FantasyStage {
  id: string;
  stage_number: string | null;  // レッスン専用ステージではnull可
  name: string;
  name_en?: string;
  description: string;
  description_en?: string;
  i18n?: LocalizedI18nMap | null;
  max_hp: number;
  enemy_gauge_seconds: number;
  enemy_count: number;
  enemy_hp: number;
  min_damage: number;
  max_damage: number;
  mode: 'single' | 'single_order' | 'progression' | 'progression_order' | 'progression_random' | 'progression_timing' | 'timing_combining';
  allowed_chords: string[];
  chord_progression?: string[];
  show_guide: boolean;
  simultaneous_monster_count?: number;
  bgm_url?: string;
  mp3_url?: string;
  bpm?: number;
  measure_count?: number;
  time_signature?: number;
  count_in_measures?: number;
  // 追加: 拍間隔（DBとクライアント両方のキーを許容）
  note_interval_beats?: number;
  noteIntervalBeats?: number;
  // 新規: 正解時にルート音を鳴らす
  play_root_on_correct?: boolean;
  // 新規: ステージ種別（Basic/Advanced）
  stage_tier?: 'basic' | 'advanced';
  // 新規: 使用タイプ（fantasy=ファンタジーモード専用, lesson=レッスンモード専用, both=両方）
  usage_type?: FantasyStageUsageType;
  // 楽譜モード: true の場合、敵のアイコンを楽譜画像に置き換え
  is_sheet_music_mode?: boolean;
  // 新規: 次ステージ開放に必要なクリア換算回数（Sランク=10回換算、それ以外=1回）
  required_clears_for_next?: number;
  // MusicXML（OSMD楽譜表示用）
  music_xml?: string;
  // 本番モード用の転調設定（timingモード専用）
  production_repeat_transposition_mode?: RepeatTranspositionMode;
  production_start_key?: number;
  // timing_combining モード用: 結合する子ステージIDの順序付き配列
  combined_stage_ids?: string[];
  // timing_combining モード用: 各セクションのリピート回数（例: [1, 2, 1]）
  combined_section_repeats?: number[];
  // timing_combining モード用: 各セクションの小節数制限（null=制限なし, 例: [4, null, 8]）
  combined_section_measure_limits?: (number | null)[];
  // アウフタクト（弱起）: trueの場合、1回目のループでカウントイン小節にもノーツを生成
  is_auftakt?: boolean;
  // コールアンドレスポンス（progression_timing用）
  call_response_enabled?: boolean;
  call_response_mode?: 'manual' | 'alternating'; // manual=手動設定, alternating=交互(奇数Listen/偶数Play)
  call_response_listen_bars?: [number, number]; // [startBar, endBar] リスニング小節範囲
  call_response_play_bars?: [number, number];   // [startBar, endBar] 演奏小節範囲
  // コールアンドレスポンス（timing_combining用: セクション別）
  combined_section_listen_bars?: ([number, number] | null)[];
  combined_section_play_bars?: ([number, number] | null)[];
  combined_section_cr_modes?: ('off' | 'manual' | 'alternating')[];
  // リズム譜表示モード
  use_rhythm_notation?: boolean;
}

// ファンタジーステージクリア記録
export interface FantasyStageClear {
  id: string;
  user_id: string;
  stage_id: string;
  cleared_at: string;
  score: number;
  clear_type: 'clear' | 'gameover';
  remaining_hp: number;
  max_hp: number | null;
  total_questions: number;
  correct_answers: number;
  // ランクシステム関連
  rank?: FantasyRank | null;
  best_rank?: FantasyRank | null;
  total_clear_credit?: number;
  clear_count?: number;
}

// ===== デイリーチャレンジ（日次記録） =====

export type DailyChallengeDifficulty = 'super_beginner' | 'beginner' | 'intermediate' | 'advanced' | 'super_advanced';

export interface DailyChallengeRecord {
  id: string;
  user_id: string;
  played_on: string; // YYYY-MM-DD
  difficulty: DailyChallengeDifficulty;
  score: number;
  created_at: string;
}

export interface LessonContext {
  lessonId: string;
  lessonSongId: string; // lesson_songs.id（進捗記録用）
  clearConditions: ClearConditions;
  sourceType: 'song' | 'fantasy' | 'ear_training' | 'survival' | 'balloon_rush' | 'video_lesson' | 'defense' | 'training';
}

export type EarTrainingGameState =
  | 'idle'
  | 'countIn'
  | 'playingPhrase'
  | 'phraseComplete'
  | 'phraseFail'
  | 'transitionToNextPhrase'
  | 'stageClear'
  | 'gameOver';

export type EarTrainingRank = 'Perfect' | 'Great' | 'Good' | 'Fail';

export interface EarTrainingPhraseNote {
  id: string;
  phrase_id: string;
  note_index: number;
  pitch_midi: number;
  pitch_class: number;
  note_name: string;
  octave?: number | null;
  measure_number?: number | null;
  beat_offset?: number | null;
  tied_from_previous?: boolean;
  created_at?: string;
}

export interface EarTrainingPhraseChordQuote {
  id: string;
  phrase_chord_id: string;
  text: string;
  created_at?: string;
  updated_at?: string;
}

export interface EarTrainingPhraseChord {
  id: string;
  phrase_id: string;
  order_index: number;
  chord_name: string;
  measure_number?: number | null;
  beat_offset?: number | null;
  duration_beats?: number | null;
  start_time_sec?: number | null;
  end_time_sec?: number | null;
  voicing?: string[] | null;
  voicing_staves?: number[] | null;
  /** コード演奏バトル吹き出し（`ear_training_phrase_chord_quotes`、0..1） */
  quote?: EarTrainingPhraseChordQuote | null;
  /** true のとき入力は判定されない（発音のみ）。アドリブ等。 */
  input_disabled?: boolean;
  created_at?: string;
}

export type EarTrainingMode =
  | 'phrase'
  | 'chord_voicing'
  | 'chord_quiz'
  | 'chord_osmd'
  | 'chord_precision'
  | 'adlib'
  | 'phrase_pair_adlib'
  | 'adlib_call_response';

/** 精密モード(chord_precision)の5段階ランク */
export type PrecisionLessonRank = 'D' | 'C' | 'B' | 'A' | 'S';

/** chord_quiz モードの出題行（ステージ直下） */
export interface EarTrainingChordQuizItem {
  id: string;
  stage_id: string;
  order_index: number;
  measure_number?: number | null;
  beat_offset?: number | null;
  duration_beats?: number | null;
  chord_name: string;
  voicing: string[];
  voicing_staves: number[];
  key_fifths?: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface EarTrainingPhraseDemoLoop {
  phrase_id: string;
  loop_number: number;
  created_at?: string;
}

/** `enrichEarTrainingStageWithComposite` が付与するランタイムデータ */
export interface EarTrainingCompositePhraseBootstrap {
  readonly bgmUrl: string;
  readonly keyFifths: number;
  readonly sourcePhraseIds: readonly string[];
  readonly definitions: readonly CompositePhraseDefinition[];
}

/** `enrichEarTrainingStageWithPhrasePairAdlib` が付与するランタイムデータ */
export interface EarTrainingPhrasePairAdlibBootstrap {
  readonly bgmUrl: string;
  readonly keyFifths: number;
  readonly loopDurationSec: number;
  readonly steps: readonly EarTrainingPhrasePairAdlibStep[];
  readonly patternsByGroupId: Readonly<Record<string, readonly AdlibPattern[]>>;
}

export interface EarTrainingPhrase {
  id: string;
  stage_id: string;
  order_index: number;
  key_fifths?: number | null;
  title?: string | null;
  title_en?: string | null;
  i18n?: LocalizedI18nMap | null;
  music_xml_url?: string | null;
  midi_url?: string | null;
  audio_url: string;
  /** フレーズ MP3 の先頭無音・エンコード遅延補正（ms）。正本 startSec に加算。 */
  audio_anchor_ms?: number | null;
  loop_duration_sec: number;
  audio_duration_sec: number;
  note_count: number;
  created_at?: string;
  updated_at?: string;
  notes?: EarTrainingPhraseNote[];
  chords?: EarTrainingPhraseChord[];
  demo_loops?: EarTrainingPhraseDemoLoop[];
}

export interface EarTrainingStage {
  id: string;
  slug: string;
  title: string;
  title_en?: string | null;
  description?: string | null;
  description_en?: string | null;
  i18n?: LocalizedI18nMap | null;
  bpm: number;
  key_fifths?: number | null;
  beats_per_measure: number;
  beat_type: number;
  loop_measures: number;
  max_loops_per_phrase: number;
  count_in_beats: number;
  time_limit_sec: number;
  player_hp: number;
  enemy_hp: number;
  per_correct_note_damage: number;
  good_completion_damage: number;
  great_completion_damage: number;
  perfect_completion_damage: number;
  miss_damage: number;
  fail_damage: number;
  perfect_max_misses: number;
  great_max_misses: number;
  background_theme: string;
  is_active: boolean;
  is_demo?: boolean;
  /** chord_voicing: 時間で進行せず正解で次コードへ（無音カウントイン省略） */
  chord_voicing_self_paced?: boolean;
  /** chord_voicing: 複合フレーズ（並列ロック・逐次入力） */
  chord_voicing_composite_phrase?: boolean;
  /** 複合モードの BGM URL・ソースフレーズ定義（一覧取得後に付与） */
  compositePhraseBootstrap?: EarTrainingCompositePhraseBootstrap;
  /** フレーズペアアドリブの BGM・コード進行ステップ・パターン群（一覧取得後に付与） */
  phrasePairAdlibBootstrap?: EarTrainingPhrasePairAdlibBootstrap;
  mode: EarTrainingMode;
  /** chord_quiz: 制限時間（秒） */
  quiz_duration_seconds?: number;
  /** chord_quiz: 出題順 */
  quiz_question_order?: 'random' | 'sequential';
  /** chord_quiz: バトル本番で五線の音符を表示する（false=未押下音を隠す） */
  quiz_show_notation_in_battle?: boolean;
  /** chord_quiz: コード名を隠し、譜面の音符だけで出題する */
  hide_chord_names_in_battle?: boolean;
  /** chord_quiz: クリアに必要な正答数（UI 分母・成否判定） */
  quiz_required_correct_count?: number;
  /** chord_voicing/chord_quiz/chord_osmd: 本番モードでも鍵盤上に正解候補をハイライトする */
  show_keyboard_hints_in_battle?: boolean;
  /** chord_osmd: MusicXML の音符アタックから判定ターゲットを生成する（省略時は chord_osmd で true） */
  osmd_targets_from_score?: boolean;
  /** chord_osmd: 練習モードで±6半音移調 UI を有効化 */
  practice_transpose?: boolean;
  /** chord_precision/chord_osmd: 譜面上に OSMD 標準歌詞を描画する（false=ノーツ部テキストのみ）。既定 false */
  show_score_lyrics_in_battle?: boolean;
  /** chord_osmd/chord_precision: MusicXML イーブン記譜をスイング（2:1）タイミングでノーツ/ハンマー生成 */
  is_swing?: boolean;
  /** chord_osmd: ハンマー投擲を何小節前から開始するか（既定 1 = beats_per_measure 拍前） */
  hammer_lead_measures?: number;
  /**
   * chord_osmd: 敵HPの周回数。NULL は現行（ターゲット数×100 ≒ 2周）。
   * 1以上のとき敵HP = round(ターゲット数 × 50 × この値)。クリアは敵HP 0。
   */
  osmd_hp_passes?: number | null;
  created_at?: string;
  updated_at?: string;
  phrases?: EarTrainingPhrase[];
  chord_quiz_items?: EarTrainingChordQuizItem[];
}

export interface EarTrainingPhraseAttempt {
  phraseId: string;
  currentNoteIndex: number;
  revealedNotes: string[];
  missedNoteCounts: Map<number, number>;
  startedAtAudioTime: number;
  completed: boolean;
  failed: boolean;
}

export interface EarTrainingChordVoicingAttempt {
  phraseId: string;
  pressedByChord: Map<string, Set<number>>;
  missByChord: Map<string, number>;
  completedChordIds: Set<string>;
  awardedChordIds: Set<string>;
  failedChordIds: Set<string>;
}

export interface SurvivalLessonCompositeDamageOverrides {
  note?: number;
  measureRange?: number;
  finishPrimary?: number;
  finishRepeat?: number;
}

/** レッスン Random 課題用カスタムコード（`lesson_songs.survival_random_chords`） */
export interface SurvivalLessonRandomChordEntry {
  /** 出題コード ID（例: Dm7, CM7(9)） */
  name: string;
  /** 演奏・正解判定用 MIDI（mod 12） */
  voicing: readonly number[];
  /** 五線譜用オクターブ付き音名（voicing と同順） */
  voicingNames?: readonly string[];
  /** 1=ト音 / 2=ヘ音（voicingNames または voicing と同順） */
  voicingStaves?: readonly (1 | 2)[];
  keyFifths?: number;
}

export interface SurvivalLessonCompositeConfig {
  bossType?: 'A' | 'B' | 'C';
  keyFifths?: number;
  phrases: readonly {
    title?: string;
    chords: readonly {
      chordName: string;
      measureNumber?: number;
      noteNames: readonly string[];
      noteStaves?: readonly (1 | 2)[];
    }[];
  }[];
}

/** 本番モード: 譜面未正解ヒント / 鍵盤 HINT ハイライトの表示方針 */
export type ProductionHintMode = 'fade_15s' | 'always' | 'hidden_until_pressed';

export interface ResolvedProductionHintModes {
  staffHintMode: ProductionHintMode;
  keyboardHintMode: ProductionHintMode;
}

export interface SurvivalLessonOverrides {
  bossMaxHp?: number;
  playerMaxHp?: number;
  bgmUrl?: string;
  timeLimitSec?: number;
  killQuota?: number;
  enemyStatMultiplier?: number;
  playerStatMultiplier?: number;
  compositeDamage?: SurvivalLessonCompositeDamageOverrides;
}

/** `lesson_songs` からネスト取得する `balloon_rush_stages` 行（一覧・詳細表示用） */
export interface BalloonRushStageRow {
  id: string;
  slug: string;
  title: string;
  title_en?: string | null;
  i18n?: LocalizedI18nMap | null;
  time_limit_sec?: number;
  pop_quota?: number;
  stage_type?: 'random' | 'progression';
  production_staff_hint_mode?: ProductionHintMode;
  production_keyboard_hint_mode?: ProductionHintMode;
  hide_chord_names_in_battle?: boolean;
}

/** 動画視聴課題ステージ（同一行に ja/en の R2 mp4 URL） */
export interface VideoLessonStage {
  id: string;
  slug: string;
  title: string;
  title_en?: string | null;
  description?: string | null;
  description_en?: string | null;
  i18n?: LocalizedI18nMap | null;
  video_url: string;
  video_url_en?: string | null;
  duration_sec?: number | null;
  duration_en_sec?: number | null;
  thumbnail_url?: string | null;
  thumbnail_url_en?: string | null;
  required_watch_ratio: number;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

/** `lesson_songs` からネスト取得する `video_lesson_stages` 行（一覧・詳細表示用） */
export interface VideoLessonStageRow {
  id: string;
  slug: string;
  title: string;
  title_en?: string | null;
  i18n?: LocalizedI18nMap | null;
  video_url?: string;
  video_url_en?: string | null;
  duration_sec?: number | null;
  duration_en_sec?: number | null;
  thumbnail_url?: string | null;
  thumbnail_url_en?: string | null;
  required_watch_ratio?: number;
}

/** `lesson_songs` からネスト取得する `defense_stages` 行（一覧・詳細表示用） */
export interface DefenseStageRow {
  id: string;
  slug: string;
  title: string;
  title_en?: string | null;
  i18n?: LocalizedI18nMap | null;
  survive_seconds?: number;
  difficulty_level?: number;
}

/** `lesson_songs` からネスト取得する `trainings` 行（一覧・詳細表示用） */
export interface TrainingStageRow {
  id: string;
  slug: string;
  title_ja: string;
  title_en?: string | null;
  i18n?: LocalizedI18nMap | null;
}

/** `lesson_songs` からネスト取得する `training_goal_set_items` 行 */
export interface TrainingGoalSetItemRow {
  training_id: string;
  target_rank: string;
  sort_order: number;
}

/** `lesson_songs` からネスト取得する `training_goal_sets` 行（一覧・詳細表示用） */
export interface TrainingGoalSetRow {
  id: string;
  slug: string;
  title_ja: string;
  title_en?: string | null;
  i18n?: LocalizedI18nMap | null;
  training_goal_set_items?: TrainingGoalSetItemRow[] | null;
}

export interface LessonSong {
  id: string;
  lesson_id: string;
  song_id: string | null;
  fantasy_stage_id: string | null;
  ear_training_stage_id?: string | null;
  is_balloon_rush?: boolean;
  balloon_rush_stage_id?: string | null;
  balloon_rush_stage?: BalloonRushStageRow | null;
  is_video_lesson?: boolean;
  video_lesson_stage_id?: string | null;
  video_lesson_stage?: VideoLessonStageRow | null;
  is_defense?: boolean;
  is_input_tutorial?: boolean;
  defense_stage_id?: string | null;
  defense_stage?: DefenseStageRow | null;
  is_training?: boolean;
  training_id?: string | null;
  training?: TrainingStageRow | null;
  training_lesson_config?: Record<string, unknown> | null;
  is_training_goal_set?: boolean;
  training_goal_set_id?: string | null;
  training_goal_set?: TrainingGoalSetRow | null;
  is_fantasy: boolean;
  is_survival?: boolean;
  is_survival_tutorial?: boolean;
  survival_tutorial_script_id?: string | null;
  is_ear_training?: boolean;
  is_ear_training_tutorial?: boolean;
  ear_training_tutorial_script_id?: string | null;
  /** Random モード課題のカスタムコード池（指定時はステージ既定プールを置き換え） */
  survival_random_chords?: SurvivalLessonRandomChordEntry[] | null;
  survival_stage_number?: number;
  /** survival_stages と組み合わせてステージを一意に特定（NULL は basic とみなす） */
  survival_map_category?: 'basic' | 'songs' | 'phrases' | 'lesson' | null;
  /** レッスン専用インライン複合フレーズ（音名登録） */
  survival_composite_config?: SurvivalLessonCompositeConfig | null;
  /** 課題ごとの HP / 与ダメ / BGM / ステージルール上書き */
  survival_lesson_overrides?: SurvivalLessonOverrides | null;
  /** 本番譜面ヒント上書き（NULL = ステージ既定） */
  override_production_staff_hint_mode?: ProductionHintMode | null;
  /** 本番鍵盤ヒント上書き（NULL = ステージ既定） */
  override_production_keyboard_hint_mode?: ProductionHintMode | null;
  clear_conditions?: ClearConditions;
  /** false のとき任意課題（課題詳細に注意書きを表示。クエスト完了判定からは除外される） */
  is_clear_required?: boolean;
  order_index?: number;
  title?: string | null;
  title_en?: string | null;
  i18n?: LocalizedI18nMap | null;
  created_at: string;
  songs?: Pick<Song, 'id' | 'title' | 'artist'>;
  fantasy_stage?: FantasyStage;
  ear_training_stage?: EarTrainingStage;
  override_repeat_transposition_mode?: RepeatTranspositionMode | null;
  override_start_key?: number | null;
}

export type NavLinkKey = 'dashboard' | 'legend' | 'lesson' | 'fantasy' | 'survival' | 'ranking' | 'mission' | 'diary' | 'information';

export interface Lesson {
  id: string;
  course_id: string;
  title: string;
  title_en?: string | null;
  description: string;
  description_en?: string | null;
  assignment_description?: string;
  assignment_description_en?: string | null;
  order_index: number;
  block_number?: number;
  block_name?: string | null;
  block_name_en?: string | null;
  /** ブロック説明（日本語）。同一ブロック内で block_name と同様に同一値を想定 */
  block_description?: string | null;
  block_description_en?: string | null;
  i18n?: LocalizedI18nMap | null;
  nav_links?: NavLinkKey[];
  created_at: string;
  updated_at: string;
  videos?: LessonVideo[];
  songs?: LessonSong[];
  lesson_songs?: LessonSong[];
}

/** レッスン動画・添付の表示言語（アカウント表示言語との組み合わせでフィルタ） */
export type LessonMediaLocaleScope = 'ja_only' | 'en_only' | 'both';

export interface LessonVideo {
  id: string;
  lesson_id: string;
  vimeo_url: string; // 既存の列名（Bunny等のIDが入る後方互換フィールド）
  order_index: number;
  // R2拡張
  video_url?: string;
  r2_key?: string;
  content_type?: string;
  locale_scope?: LessonMediaLocaleScope;
  created_at?: string;
  updated_at?: string;
}

export type CourseAudience = 'global' | 'japan' | 'both';

export type CourseDifficultyTier = 'tutorial' | 'beginner' | 'intermediate' | 'advanced';

export interface Course {
  id: string;
  title: string;
  title_en?: string | null;
  description?: string;
  description_en?: string | null;
  i18n?: LocalizedI18nMap | null;
  created_at: string;
  updated_at: string;
  lessons: Lesson[];
  order_index: number;
  premium_only?: boolean;
  is_tutorial?: boolean;
  /** レッスン一覧の難易度セクション（DB: difficulty_tier） */
  difficulty_tier?: CourseDifficultyTier | null;
  min_rank?: 'free' | 'standard' | 'standard_global' | 'premium' | 'platinum' | 'black' | 'coaching';
  audience?: CourseAudience;
  /** レッスン一覧に表示するか（DB 既定 true。未設定は表示扱い） */
  is_visible?: boolean;
  /** 開発者向けテストコース（本番クライアントでは一覧から除外） */
  is_developer_only?: boolean;
  /** メインクエスト用コース（サブクエストと区別。DB: is_main_course） */
  is_main_course?: boolean;
  /** メインクエストの楽器向け（piano / all）。DB: main_quest_instrument */
  main_quest_instrument?: 'piano' | 'all' | null;
  /** ソフトランディング対象の提示順（NULL は対象外） */
  soft_landing_order?: number | null;
  /** 日本のコーチングプラン専用。Stripe の rank は premium のままなので min_rank では判定しない */
  coaching_only?: boolean;
  prerequisites?: CoursePrerequisite[];
}

export interface CoursePrerequisite {
  prerequisite_course_id: string;
  prerequisite_course: Course;
}

export interface Profile {
  id: string; // uuid
  updated_at?: string; // timestamp with time zone
  username?: string; // text
  avatar_url?: string; // text
  website?: string; // text
  nickname?: string; // text
  is_admin?: boolean; // boolean
  bio?: string; // text
  email?: string; // text
  twitter_handle?: string;
  next_season_xp_multiplier?: number;
  preferred_locale?: AppLocale | null;
  /** IANA timezone (e.g. Asia/Tokyo). NULL = derive from country/browser. */
  timezone?: string | null;
  billing_currency?: 'JPY' | 'USD' | null;
  country?: string | null;
  signup_platform?: 'web' | 'ios' | null;
  signup_device_category?: 'desktop' | 'mobile' | 'tablet' | null;
  signup_os?: 'ios' | 'android' | 'windows' | 'macos' | 'other' | null;
  signup_browser?: 'safari' | 'chrome' | 'firefox' | 'edge' | 'other' | null;
  // Stripe subscription fields
  stripe_customer_id?: string;
  rank?: 'free' | 'standard' | 'standard_global' | 'premium' | 'platinum' | 'black' | 'coaching';
  will_cancel?: boolean;
  cancel_date?: string;
  downgrade_to?: 'free' | 'standard' | 'standard_global' | 'premium' | 'platinum' | 'black' | 'coaching';
  downgrade_date?: string;
  stripe_trial_start?: string;
  stripe_trial_end?: string;
  level?: number;
  xp?: number;
  /** サバイバル・クエスト経路のプレイヤー用レベル（日記ランキング用 level/xp とは別） */
  player_level?: number;
  player_xp?: number;
  selected_title?: string;
  instrument?: string | null;
  notation_instrument?: string | null;
  simple_enharmonic_display?: boolean | null;
}

export interface LessonProgress {
  id: string;
  user_id: string;
  lesson_id: string;
  course_id: string;
  completed: boolean;
  is_unlocked?: boolean;
  completion_date?: string;
  unlock_date?: string;
  created_at: string;
  updated_at: string;
}

export interface RankingEntry {
  id: string;
  user_id: string;
  score: number;
  rank: number;
  song_id: string;
  created_at: string;
  updated_at: string;
  twitter_handle?: string;
}
