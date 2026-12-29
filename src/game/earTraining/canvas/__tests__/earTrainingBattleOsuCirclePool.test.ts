import {
  burstOsuCircle,
  clearOsuCircles,
  createOsuCirclePool,
  dismissOsuCircle,
  resyncOsuCircleTimings,
  spawnOsuCircle,
} from '@/game/earTraining/canvas/earTrainingBattleOsuCirclePool';
import { resolveOsuApproachCirclePhraseTiming } from '@/game/earTraining/canvas/earTrainingBattleOsuCircleTiming';

describe('resolveOsuApproachCirclePhraseTiming', () => {
  it('calibration 済み judged と approach lead から phrase 基準タイミングを算出する', () => {
    const timing = resolveOsuApproachCirclePhraseTiming(2.04, 0.6);
    expect(timing.judgedPhraseSec).toBe(2.04);
    expect(timing.approachStartPhraseSec).toBeCloseTo(1.44, 5);
  });
});

describe('burstOsuCircle', () => {
  it('正解時にスロットを即座に非アクティブ化し位置を返す', () => {
    const pool = createOsuCirclePool();
    spawnOsuCircle(pool, {
      commandId: 3,
      approachStartPhraseSec: 1.0,
      judgedPhraseSec: 1.5,
      centerX: 180,
      targetY: 320,
    });
    const position = burstOsuCircle(pool, 3);
    expect(position).toEqual({ centerX: 180, targetY: 320, colorIndex: 0 });
    expect(pool[0].active).toBe(false);
    expect(burstOsuCircle(pool, 3)).toBeNull();
  });

  it('同一 commandId が重複しても spawn / burst / dismiss で全スロットを消去する', () => {
    const pool = createOsuCirclePool();
    spawnOsuCircle(pool, {
      commandId: 5,
      approachStartPhraseSec: 1.0,
      judgedPhraseSec: 1.5,
      centerX: 100,
      targetY: 200,
      colorIndex: 3,
      noteLabels: ['G'],
    });
    spawnOsuCircle(pool, {
      commandId: 5,
      approachStartPhraseSec: 2.0,
      judgedPhraseSec: 2.5,
      centerX: 140,
      targetY: 240,
      colorIndex: 3,
      noteLabels: ['C'],
    });
    expect(pool.filter(slot => slot.active && slot.commandId === 5)).toHaveLength(1);
    expect(pool.find(slot => slot.active)?.centerX).toBe(140);

    // Manually duplicate a second active slot to verify burst/dismiss sweep all matches
    pool[1].active = true;
    pool[1].commandId = 5;
    pool[1].dismissed = false;
    pool[1].colorIndex = 3;
    pool[1].centerX = 180;
    pool[1].targetY = 260;

    expect(dismissOsuCircle(pool, 5)).toBe(true);
    expect(pool.filter(slot => slot.active && slot.commandId === 5).every(slot => slot.dismissed)).toBe(true);

    const pos = burstOsuCircle(pool, 5);
    expect(pos).not.toBeNull();
    expect(pool.filter(slot => slot.active && slot.commandId === 5)).toHaveLength(0);
  });
});

describe('clearOsuCircles', () => {
  it('紫サークル（colorIndex: 3）を含む全スロットを即座に破棄する', () => {
    const pool = createOsuCirclePool();
    spawnOsuCircle(pool, {
      commandId: 10,
      approachStartPhraseSec: 1.0,
      judgedPhraseSec: 1.5,
      centerX: 120,
      targetY: 300,
      colorIndex: 3,
      noteLabels: ['C', 'E', 'G'],
    });
    spawnOsuCircle(pool, {
      commandId: 11,
      approachStartPhraseSec: 3.0,
      judgedPhraseSec: 3.6,
      centerX: 200,
      targetY: 300,
      colorIndex: 3,
      noteLabels: ['G'],
    });
    clearOsuCircles(pool);
    expect(pool.every(slot => !slot.active && slot.commandId === -1 && !slot.dismissed && slot.noteLabels.length === 0)).toBe(true);
  });
});

describe('resyncOsuCircleTimings', () => {
  it('表示中スロットの judged / approach を更新する', () => {
    const pool = createOsuCirclePool();
    spawnOsuCircle(pool, {
      commandId: 7,
      approachStartPhraseSec: 1.0,
      judgedPhraseSec: 1.6,
      centerX: 100,
      targetY: 200,
    });
    const resynced = resyncOsuCircleTimings(pool, [{
      commandId: 7,
      approachStartPhraseSec: 1.1,
      judgedPhraseSec: 1.7,
    }]);
    expect(resynced).toBe(1);
    expect(pool[0].approachStartPhraseSec).toBe(1.1);
    expect(pool[0].judgedPhraseSec).toBe(1.7);
  });
});
