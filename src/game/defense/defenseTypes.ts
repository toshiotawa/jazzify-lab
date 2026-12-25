/**
 * Defense mode domain types.
 */
import type { ProductionHintMode } from '@/types';
import type { LocalizedI18nMap } from '@/i18n/locales';
import type { MajorKey } from '@/utils/twoHandVoicingIntermediateCourse';
import type {
  DefenseCallResponseCue,
  DefenseEnemyBehavior,
} from '@/game/defense/defenseCallResponse';

export type DefenseStaffLayout = 'treble' | 'grand';

/** Backing track registration modes for defense stages. */
export type DefenseAudioRegistrationMode =
  | 'per_phrase'
  | 'single_source'
  | 'shared_progression'
  | 'shared_progression_separate_tracks';

/** When player slash fires: each correct pitch (`note`) or chord/measure complete (`measure`). */
export type DefenseAttackTrigger = 'note' | 'measure';

export type DefensePlayStyle = 'phrase' | 'chord_voicing';

export type DefenseVoicingKeyMode = 'order' | 'random';

export type DefenseVoicingDrill =
  | { readonly mode: 'chords'; readonly rounds: number }
  | { readonly mode: 'keys'; readonly rounds: number; readonly keys: readonly MajorKey[] };

export type DefenseAnswerLayout = 'horizontal_ordered' | 'horizontal_unordered';

export type DefenseTensionDegree = 'b9' | '9' | '#9' | '11' | '#11' | 'b13' | '13';

interface DefenseQuestionSettings {
  readonly targetKos: number;
  readonly sampleSize?: number;
}

export type DefenseQuestionDrill = DefenseQuestionSettings & (
  | { readonly mode: 'authored' }
  | { readonly mode: 'tension'; readonly roots: readonly string[]; readonly degrees: readonly DefenseTensionDegree[] }
);

export interface DefensePhraseChordNote {
  readonly orderIndex: number;
  readonly pitchMidi: number;
  readonly pitchClass: number;
  readonly noteName: string;
  readonly staff: 1 | 2;
  readonly stepIndex?: number;
  /** Optional staff label above this note step (overrides phrase chord_name). */
  readonly staffChordName?: string;
}

export interface DefenseStageProgressionChord {
  readonly orderIndex: number;
  readonly chordName: string;
  readonly measureNumber: number;
  readonly beatOffset: number;
  readonly durationBeats: number;
}

export interface DefensePhraseChord {
  readonly id: string;
  readonly orderIndex: number;
  readonly chordName: string;
  readonly measureNumber: number;
  readonly notes: readonly DefensePhraseChordNote[];
}

export interface DefensePhrase {
  readonly id: string;
  readonly orderIndex: number;
  readonly title: string;
  readonly audioUrl: string;
  /** Inclusive 1-based measure range within the shared stage audio; null for per-phrase files. */
  readonly loopStartMeasure: number | null;
  readonly loopEndMeasure: number | null;
  readonly keyFifths: number | null;
  readonly requiredCompletionCount: number | null;
  readonly chords: readonly DefensePhraseChord[];
}

export interface DefenseStage {
  readonly id: string;
  readonly slug: string;
  readonly stageNumber: number;
  readonly title: string;
  readonly titleEn: string;
  readonly i18n?: LocalizedI18nMap | null;
  readonly bpm: number;
  readonly beatsPerBar: number;
  readonly audioRegistrationMode: DefenseAudioRegistrationMode;
  /** BGM URL for `single_source` and `shared_progression_separate_tracks`. */
  readonly audioUrl: string | null;
  /** Concatenated melody URL for `shared_progression_separate_tracks`. */
  readonly melodyAudioUrl: string | null;
  /** Full progression length in bars for shared progression modes. */
  readonly progressionBars: number | null;
  readonly phraseBars: number;
  readonly audioLoopBars?: number | null;
  readonly callResponseBars?: number | null;
  readonly callResponseResponseBars?: number | null;
  readonly callResponseLaps?: number | null;
  readonly staffLayout: DefenseStaffLayout;
  readonly attackTrigger: DefenseAttackTrigger;
  readonly keyFifths: number;
  readonly requiredCompletionCount: number;
  readonly difficultyLevel: number;
  readonly surviveSeconds: number;
  readonly playerHp: number;
  readonly productionStaffHintMode: ProductionHintMode;
  readonly productionKeyboardHintMode: ProductionHintMode;
  readonly playStyle: DefensePlayStyle;
  readonly voicingKeyMode: DefenseVoicingKeyMode | null;
  readonly voicingDrill?: DefenseVoicingDrill;
  readonly questionDrill?: DefenseQuestionDrill;
  readonly answerLayout?: DefenseAnswerLayout;
  readonly voicingLowestKey: MajorKey | null;
  readonly voicingStartKey: MajorKey | null;
  readonly voicingMinLowestNote: string | null;
  readonly playRootOnChordChange: boolean;
  readonly phrases: readonly DefensePhrase[];
  readonly progressionChords: readonly DefenseStageProgressionChord[];
}

export interface DefenseDifficulty {
  readonly level: number;
  readonly enemyHp: number;
  readonly spawnIntervalSec: number;
  readonly maxEnemies: number;
  readonly enemySpeedPxPerSec: number;
  readonly enemyDamage: number;
  readonly attackIntervalSec: number;
  readonly attackRangePx: number;
}

export type DefenseEnemyType =
  | 'slime'
  | 'bat'
  | 'goblin'
  | 'skeleton'
  | 'ghost'
  | 'mushroom'
  | 'wolf'
  | 'golem'
  | 'mimic'
  | 'dragon';

export interface DefenseEnemy {
  readonly id: string;
  /** Stable pool index (used for animation phase offsets). */
  readonly slotIndex: number;
  active: boolean;
  type: DefenseEnemyType;
  x: number;
  /** Sprite center Y (fixed per type: ground-aligned or hovering). */
  y: number;
  hp: number;
  maxHp: number;
  speedPxPerSec: number;
  damage: number;
  attackIntervalSec: number;
  attackRangePx: number;
  knockbackMult: number;
  knockbackVx: number;
  /** Attack cycle start time (seconds); 0 = never attacked. */
  lastAttackAt: number;
  moving: boolean;
  attackHitPending: boolean;
  /** Elapsed seconds when hit flash started; -1 when inactive. */
  hitFlashAt: number;
}

export interface DefenseDamagePopup {
  targetType: DefenseEnemyType;
  active: boolean;
  x: number;
  y: number;
  value: number;
  spawnedAt: number;
}

export interface DefenseFireball {
  active: boolean;
  x: number;
  y: number;
  /** Bit mask of enemy slot indices already hit by this fireball. */
  hitSlotMask: number;
}

export type DefenseGameResult = 'playing' | 'clear' | 'gameover';

export interface DefenseTutorialOptions {
  readonly key: 'input-setup-v1';
  readonly enemyAttackEnabled: boolean;
  readonly timedClearEnabled: boolean;
  readonly autoAdvancePhrase: boolean;
  readonly initialSpGauge: number;
  readonly maxEnemies?: number;
}

export const DEFENSE_TUTORIAL_INPUT_SETUP_V1: DefenseTutorialOptions = {
  key: 'input-setup-v1',
  enemyAttackEnabled: false,
  timedClearEnabled: false,
  autoAdvancePhrase: false,
  initialSpGauge: 4,
  maxEnemies: 2,
};

export interface DefenseRuntime {
  coverageClearOnly?: boolean;
  elapsedSec: number;
  playerHp: number;
  playerMaxHp: number;
  surviveSeconds: number;
  practiceMode: boolean;
  weakReviewMode: boolean;
  tutorial: DefenseTutorialOptions | null;
  attackTrigger: DefenseAttackTrigger;
  result: DefenseGameResult;
  enemiesDefeated: number;
  /** Kill-count clear (call-and-response stages); 0 = timed survive clear. */
  targetEnemiesDefeated: number;
  callResponseActive: boolean;
  /** When true, kill-clear pauses for endless continue modal (play-map C&R tier). */
  endlessPromptEnabled: boolean;
  /** Stage clear reached; awaiting endless continue choice (C&R only). */
  awaitingEndlessChoice: boolean;
  /** Continued past clear with HP carry-over. */
  endlessMode: boolean;
  /** Seconds spent in response phase during endless (drives accel). */
  endlessElapsedSec: number;
  endlessSpeedMult: number;
  endlessSpawnMult: number;
  endlessHpMult: number;
  spawnTimerSec: number;
  nextEnemyIndex: number;
  /** 0-based wave index; fixed at 0 in practice mode. */
  waveIndex: number;
  waveSpawnCount: number;
  /** Elapsed seconds when the current wave started; -1 when inactive. */
  waveStartedAt: number;
  enemies: DefenseEnemy[];
  activeEnemyCount: number;
  playerX: number;
  playerY: number;
  /** -1 when no active impact effect. */
  impactAt: number;
  impactX: number;
  impactY: number;
  /** -1 when no active slash effect. */
  slashAt: number;
  slashFromX: number;
  slashToX: number;
  slashY: number;
  slashTargetType: DefenseEnemyType;
  /** Elapsed seconds until which GuardD pose is shown; 0 = inactive. */
  guardPoseUntilSec: number;
  /** Elapsed seconds when skill pose sequence started; -1 when inactive. */
  skillPoseStartSec: number;
  /** Elapsed seconds when pending fireball should spawn; -1 when none. */
  fireballSpawnAtSec: number;
  /** 0..DEFENSE_SP_MAX; phrase mode only. */
  spGauge: number;
  damagePopups: DefenseDamagePopup[];
  nextPopupIndex: number;
  fireballs: DefenseFireball[];
  enemyBehavior: DefenseEnemyBehavior;
  callResponseCue: DefenseCallResponseCue;
  danceBeatPhase: number;
}

export const DEFENSE_MAP_WIDTH = 800;
export const DEFENSE_MAP_HEIGHT = 600;
export const DEFENSE_PLAYER_X = 80;
export const DEFENSE_PLAYER_Y = DEFENSE_MAP_HEIGHT / 2;
export const DEFENSE_SPAWN_X = DEFENSE_MAP_WIDTH - 40;
export const DEFENSE_NO_IMPACT = -1;
export const DEFENSE_NO_SLASH = -1;
export const DEFENSE_NO_WAVE_START = -1;
export const DEFENSE_NO_HIT_FLASH = -1;
export const DEFENSE_NO_SKILL_POSE = -1;
export const DEFENSE_NO_PENDING_FIREBALL = -1;

export const DEFENSE_DAMAGE_POPUP_POOL_SIZE = 16;
export const DEFENSE_FIREBALL_POOL_SIZE = 3;

export const createDefenseRuntime = (
  playerMaxHp: number,
  surviveSeconds: number,
  maxEnemies: number,
  practiceMode = false,
  attackTrigger: DefenseAttackTrigger = 'note',
  tutorial: DefenseTutorialOptions | null = null,
  weakReviewMode = false,
): DefenseRuntime => ({
  elapsedSec: 0,
  playerHp: playerMaxHp,
  playerMaxHp,
  surviveSeconds,
  practiceMode,
  weakReviewMode,
  tutorial,
  attackTrigger,
  result: 'playing',
  enemiesDefeated: 0,
  targetEnemiesDefeated: 0,
  callResponseActive: false,
  endlessPromptEnabled: false,
  awaitingEndlessChoice: false,
  endlessMode: false,
  endlessElapsedSec: 0,
  endlessSpeedMult: 1,
  endlessSpawnMult: 1,
  endlessHpMult: 1,
  spawnTimerSec: 0,
  nextEnemyIndex: 0,
  waveIndex: 0,
  waveSpawnCount: 0,
  waveStartedAt: practiceMode || weakReviewMode ? DEFENSE_NO_WAVE_START : 0,
  enemies: Array.from({ length: maxEnemies }, (_, index) => ({
    id: `enemy-slot-${index}`,
    slotIndex: index,
    active: false,
    type: 'slime',
    x: DEFENSE_SPAWN_X,
    y: DEFENSE_PLAYER_Y,
    hp: 1,
    maxHp: 1,
    speedPxPerSec: 40,
    damage: 1,
    attackIntervalSec: 3,
    attackRangePx: 48,
    knockbackMult: 1,
    knockbackVx: 0,
    lastAttackAt: 0,
    moving: false,
    attackHitPending: false,
    hitFlashAt: DEFENSE_NO_HIT_FLASH,
  })),
  activeEnemyCount: 0,
  playerX: DEFENSE_PLAYER_X,
  playerY: DEFENSE_PLAYER_Y,
  impactAt: DEFENSE_NO_IMPACT,
  impactX: DEFENSE_PLAYER_X,
  impactY: DEFENSE_PLAYER_Y,
  slashAt: DEFENSE_NO_SLASH,
  slashFromX: DEFENSE_PLAYER_X,
  slashToX: DEFENSE_PLAYER_X,
  slashY: DEFENSE_PLAYER_Y,
  slashTargetType: 'slime',
  guardPoseUntilSec: 0,
  skillPoseStartSec: DEFENSE_NO_SKILL_POSE,
  fireballSpawnAtSec: DEFENSE_NO_PENDING_FIREBALL,
  spGauge: tutorial?.initialSpGauge ?? 0,
  damagePopups: Array.from({ length: DEFENSE_DAMAGE_POPUP_POOL_SIZE }, () => ({
    active: false,
    x: 0,
    y: 0,
    targetType: 'slime',
    value: 0,
    spawnedAt: 0,
  })),
  nextPopupIndex: 0,
  fireballs: Array.from({ length: DEFENSE_FIREBALL_POOL_SIZE }, () => ({
    active: false,
    x: 0,
    y: 0,
    hitSlotMask: 0,
  })),
  enemyBehavior: 'approach',
  callResponseCue: null,
  danceBeatPhase: 0,
});
