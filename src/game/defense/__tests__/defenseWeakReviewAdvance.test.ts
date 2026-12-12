import { describe, expect, it } from 'vitest';

import { resolveDefenseWeakReviewAdvance } from '@/game/defense/defenseWeakPhrases';

/**
 * 再検証レポート（2026-12-12）優先2:
 * per_phrase の苦手復習（ミ・レ・ファ各 1 音）で、速い入力（120ms 間隔）でも
 * 伴奏切替前に復習位置が進まず、ファを弾くまで完了しないこと。
 * 判定（DefenseGameScreen.handleNoteOn）と同じ規則で、伴奏切替の遅延をモデル化して検証する。
 */

const MI = 64;
const RE = 62;
const FA = 65;
const QUEUE = [MI, RE, FA] as const;

interface SimStep {
  readonly atMs: number;
  readonly note: number;
}

interface SimSnapshot {
  readonly atMs: number;
  readonly note: number;
  readonly remaining: number;
  readonly completed: boolean;
}

const simulate = (steps: readonly SimStep[], switchLatencyMs: number, waitsForBackingSwitch = true): SimSnapshot[] => {
  let cursor = 0;
  let judgeNote: number = QUEUE[0];
  let pendingUntil: number | null = null;
  let completed = false;
  const snapshots: SimSnapshot[] = [];
  for (const step of steps) {
    if (pendingUntil !== null && step.atMs >= pendingUntil) {
      pendingUntil = null; // 伴奏切替の確定（ゲームループの commitScheduledAudioSwitch 相当）
    }
    if (!completed && step.note === judgeNote) {
      const decision = resolveDefenseWeakReviewAdvance({
        queueLength: QUEUE.length,
        cursor,
        waitsForBackingSwitch,
        backingSwitchPending: pendingUntil !== null,
      });
      if (decision.kind === 'finish') {
        completed = true;
      } else if (decision.kind === 'advance') {
        cursor = decision.nextCursor;
        judgeNote = QUEUE[cursor] ?? judgeNote; // 判定は即時に次フレーズへ（applyImmediatePhraseSwitch）
        pendingUntil = step.atMs + switchLatencyMs; // 伴奏は次のループ境界で切替
      }
    }
    snapshots.push({
      atMs: step.atMs,
      note: step.note,
      remaining: completed ? 0 : QUEUE.length - cursor,
      completed,
    });
  }
  return snapshots;
};

const sequence = (intervalMs: number, notes: readonly number[], startMs = 0): SimStep[] => (
  notes.map((note, index) => ({ atMs: startMs + index * intervalMs, note }))
);

describe('resolveDefenseWeakReviewAdvance', () => {
  it('waits while a backing switch is pending (per_phrase / call & response)', () => {
    expect(resolveDefenseWeakReviewAdvance({
      queueLength: 3,
      cursor: 1,
      waitsForBackingSwitch: true,
      backingSwitchPending: true,
    })).toEqual({ kind: 'wait_for_backing_switch' });
  });

  it('also waits on the last item instead of finishing early', () => {
    expect(resolveDefenseWeakReviewAdvance({
      queueLength: 3,
      cursor: 2,
      waitsForBackingSwitch: true,
      backingSwitchPending: true,
    })).toEqual({ kind: 'wait_for_backing_switch' });
    expect(resolveDefenseWeakReviewAdvance({
      queueLength: 3,
      cursor: 2,
      waitsForBackingSwitch: true,
      backingSwitchPending: false,
    })).toEqual({ kind: 'finish' });
  });

  it('does not wait for shared progression / separate tracks / chord voicing', () => {
    expect(resolveDefenseWeakReviewAdvance({
      queueLength: 3,
      cursor: 0,
      waitsForBackingSwitch: false,
      backingSwitchPending: true,
    })).toEqual({ kind: 'advance', nextCursor: 1 });
  });

  it('120ms ミ→レ→レ→ファ: second レ does not complete, ファ during the pending switch does not complete', () => {
    const snaps = simulate(sequence(120, [MI, RE, RE, FA]), 2000);
    expect(snaps.map((s) => s.remaining)).toEqual([2, 2, 2, 2]);
    expect(snaps.every((s) => !s.completed)).toBe(true);
  });

  it('120ms bursts: completes only after レ and then ファ are each played after their backing switch', () => {
    const snaps = simulate([
      ...sequence(120, [MI, RE, RE, FA]),
      ...sequence(120, [RE, RE, FA], 2100),
      ...sequence(120, [FA], 4300),
    ], 2000);
    const afterSecondRe = snaps[2];
    const afterFirstFa = snaps[3];
    expect(afterSecondRe?.completed).toBe(false);
    expect(afterSecondRe?.remaining).toBeGreaterThanOrEqual(1);
    expect(afterFirstFa?.completed).toBe(false);
    // 切替後のレで残り 1、続くレは判定対象外、ファは切替確定前なので待機
    expect(snaps.slice(4, 7).map((s) => [s.remaining, s.completed])).toEqual([
      [1, false],
      [1, false],
      [1, false],
    ]);
    // ファの伴奏切替が確定した後のファで初めて完了
    expect(snaps[7]).toMatchObject({ note: FA, remaining: 0, completed: true });
  });

  it('2,450ms ミ→レ→レ→ファ matches the slow-input behavior (残り1 after レ, 完了 after ファ)', () => {
    const snaps = simulate(sequence(2450, [MI, RE, RE, FA]), 2000);
    expect(snaps.map((s) => [s.remaining, s.completed])).toEqual([
      [2, false],
      [1, false],
      [1, false],
      [0, true],
    ]);
  });

});
