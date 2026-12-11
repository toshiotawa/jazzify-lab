import {
  createTrainingRestartHud,
  createTrainingRestartRuntime,
  resolveTrainingRestartPracticeMode,
} from '@/game/training/trainingRestartState';
import {
  TRAINING_COUNTDOWN_SEC,
  TRAINING_GAME_DURATION_SEC,
} from '@/game/training/trainingTypes';

describe('trainingRestartState', () => {
  it('resolves next practice mode from explicit request or current mode', () => {
    expect(resolveTrainingRestartPracticeMode(undefined, false)).toBe(false);
    expect(resolveTrainingRestartPracticeMode(undefined, true)).toBe(true);
    expect(resolveTrainingRestartPracticeMode(true, false)).toBe(true);
    expect(resolveTrainingRestartPracticeMode(false, true)).toBe(false);
  });

  it('creates production runtime and hud with finite duration', () => {
    const runtime = createTrainingRestartRuntime(false);
    const hud = createTrainingRestartHud(false);

    expect(runtime.result).toBe('playing');
    expect(runtime.score).toBe(0);
    expect(runtime.elapsedSec).toBe(0);
    expect(runtime.durationSec).toBe(TRAINING_GAME_DURATION_SEC);

    expect(hud).toEqual({
      phase: 'countdown',
      countdownSec: TRAINING_COUNTDOWN_SEC,
      remainSec: TRAINING_GAME_DURATION_SEC,
      score: 0,
      endless: false,
      weakReviewRemaining: null,
      weakReviewTotal: null,
      isEnglishCopy: false,
    });
  });

  it('creates practice runtime and hud with infinite duration', () => {
    const runtime = createTrainingRestartRuntime(true);
    const hud = createTrainingRestartHud(true);

    expect(runtime.durationSec).toBe(Number.POSITIVE_INFINITY);
    expect(hud).toEqual({
      phase: 'countdown',
      countdownSec: TRAINING_COUNTDOWN_SEC,
      remainSec: 0,
      score: 0,
      endless: true,
      weakReviewRemaining: null,
      weakReviewTotal: null,
      isEnglishCopy: false,
    });
  });

  it('creates weak review runtime and hud with infinite duration and remaining counters', () => {
    const runtime = createTrainingRestartRuntime(false, true);
    const hud = createTrainingRestartHud(false, 3, true);

    expect(runtime.durationSec).toBe(Number.POSITIVE_INFINITY);
    expect(hud).toEqual({
      phase: 'countdown',
      countdownSec: TRAINING_COUNTDOWN_SEC,
      remainSec: 0,
      score: 0,
      endless: true,
      weakReviewRemaining: 3,
      weakReviewTotal: 3,
      isEnglishCopy: true,
    });
  });
});
