/** Low-frequency HUD snapshot passed to the defense canvas draw call. */
export interface DefenseSceneHud {
  readonly playerHp: number;
  readonly playerMaxHp: number;
  readonly remainSec: number;
  /** When > 0, center timer shows KO progress (call-and-response kill clear). */
  readonly targetEnemiesDefeated: number;
  readonly enemiesDefeated: number;
  readonly coverageCompleted?: number | null;
  readonly coverageTotal?: number | null;
  /** 1-based wave number; 0 hides wave UI (practice mode). */
  readonly wave: number;
  readonly practiceMode: boolean;
  readonly endlessMode: boolean;
  readonly weakReviewRemaining?: number | null;
  readonly weakReviewTotal?: number | null;
  readonly isEnglishCopy?: boolean;
}

export type MutableDefenseSceneHud = {
  -readonly [K in keyof DefenseSceneHud]: DefenseSceneHud[K];
};
