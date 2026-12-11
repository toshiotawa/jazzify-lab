/**
 * Pure state-reset helpers for in-place Training restarts (reusing AudioContext / decoded BGM buffer).
 */
import { createInitialTrainingRuntime } from '@/game/training/trainingQuestionBuilder';
import type { MutableTrainingSceneHud } from '@/game/training/trainingSceneHud';
import {
  TRAINING_COUNTDOWN_SEC,
  TRAINING_GAME_DURATION_SEC,
  type TrainingRuntime,
} from '@/game/training/trainingTypes';

export const resolveTrainingRestartPracticeMode = (
  requestedPracticeMode: boolean | undefined,
  currentPracticeMode: boolean,
): boolean => requestedPracticeMode ?? currentPracticeMode;

export const createTrainingRestartRuntime = (
  practiceMode: boolean,
  isWeakReview = false,
): TrainingRuntime => {
  const runtime = createInitialTrainingRuntime();
  if (practiceMode || isWeakReview) {
    runtime.durationSec = Number.POSITIVE_INFINITY;
  }
  return runtime;
};

export const createTrainingRestartHud = (
  practiceMode: boolean,
  weakReviewTotal: number | null = null,
  isEnglishCopy = false,
): MutableTrainingSceneHud => ({
  phase: 'countdown',
  countdownSec: TRAINING_COUNTDOWN_SEC,
  remainSec: practiceMode || weakReviewTotal != null ? 0 : TRAINING_GAME_DURATION_SEC,
  score: 0,
  endless: practiceMode || weakReviewTotal != null,
  weakReviewRemaining: weakReviewTotal,
  weakReviewTotal,
  isEnglishCopy,
});
