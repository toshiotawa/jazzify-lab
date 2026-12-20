import { describe, expect, it } from 'vitest';
import {
  createDefenseCallResponsePendingSwitch,
  createDefenseCallResponseSnapshot,
  getDefenseCallResponseConfig,
  resolveDefenseCallResponseState,
  scheduleDefenseCallResponsePendingSwitch,
  shouldCommitDefenseCallResponsePendingSwitch,
  type DefenseCallResponsePendingSwitch,
} from '@/game/defense/defenseCallResponse';

const config8x1 = {
  audioLoopBars: 8,
  callBars: 1,
  responseBars: 1,
  cycleBars: 2,
} as const;
const config4x1x3 = {
  audioLoopBars: 4,
  callBars: 1,
  responseBars: 3,
  cycleBars: 4,
} as const;
const config8x2 = {
  audioLoopBars: 8,
  callBars: 2,
  responseBars: 2,
  cycleBars: 4,
} as const;
const barSec = 2;
const beatsPerBar = 4;

describe('getDefenseCallResponseConfig', () => {
  it('accepts valid loop/call-response sizing', () => {
    expect(getDefenseCallResponseConfig({
      audioLoopBars: 8,
      callResponseBars: 1,
      callResponseResponseBars: null,
    })).toEqual(config8x1);
    expect(getDefenseCallResponseConfig({
      audioLoopBars: 4,
      callResponseBars: 1,
      callResponseResponseBars: 3,
    })).toEqual(config4x1x3);
    expect(getDefenseCallResponseConfig({
      audioLoopBars: 8,
      callResponseBars: 2,
      callResponseResponseBars: null,
    })).toEqual(config8x2);
  });

  it('rejects invalid values', () => {
    expect(getDefenseCallResponseConfig({
      audioLoopBars: null,
      callResponseBars: 1,
      callResponseResponseBars: null,
    })).toBeNull();
    expect(getDefenseCallResponseConfig({
      audioLoopBars: 8,
      callResponseBars: null,
      callResponseResponseBars: null,
    })).toBeNull();
    expect(getDefenseCallResponseConfig({
      audioLoopBars: 7,
      callResponseBars: 1,
      callResponseResponseBars: null,
    })).toBeNull();
    expect(getDefenseCallResponseConfig({
      audioLoopBars: 5,
      callResponseBars: 1,
      callResponseResponseBars: 3,
    })).toBeNull();
  });
});

describe('resolveDefenseCallResponseState', () => {
  it('returns disabled defaults when config is null', () => {
    const snap = resolveDefenseCallResponseState({
      config: null,
      elapsedFromPhraseStartSec: 1,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
    });
    expect(snap.enabled).toBe(false);
    expect(snap.enemyBehavior).toBe('approach');
    expect(snap.judgeActive).toBe(true);
  });

  it('alternates call and response bars in an 8-bar loop (1:1)', () => {
    const call = resolveDefenseCallResponseState({
      config: config8x1,
      elapsedFromPhraseStartSec: 0.5,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
    });
    expect(call.phase).toBe('call');
    expect(call.cue).toBe('listen');
    expect(call.enemyBehavior).toBe('dance');

    const response = resolveDefenseCallResponseState({
      config: config8x1,
      elapsedFromPhraseStartSec: 2.5,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
    });
    expect(response.phase).toBe('response');
    expect(response.cue).toBe('play');
    expect(response.judgeActive).toBe(true);
    expect(response.enemyBehavior).toBe('approach');
  });

  it('uses 1-bar call and 3-bar response in a 4-bar loop', () => {
    const call = resolveDefenseCallResponseState({
      config: config4x1x3,
      elapsedFromPhraseStartSec: 0.5,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
    });
    expect(call.phase).toBe('call');
    expect(call.barIndexInLoop).toBe(0);
    expect(call.loopIndex).toBe(0);

    const responseMid = resolveDefenseCallResponseState({
      config: config4x1x3,
      elapsedFromPhraseStartSec: 4.5,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
    });
    expect(responseMid.phase).toBe('response');
    expect(responseMid.barIndexInLoop).toBe(2);

    const wrap = resolveDefenseCallResponseState({
      config: config4x1x3,
      elapsedFromPhraseStartSec: 8,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
    });
    expect(wrap.loopIndex).toBe(1);
    expect(wrap.phase).toBe('call');
    expect(wrap.barIndexInLoop).toBe(0);
  });

  it('wraps bar index within audioLoopBars', () => {
    const snap = resolveDefenseCallResponseState({
      config: config8x1,
      elapsedFromPhraseStartSec: 17,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
    });
    expect(snap.barIndexInLoop).toBe(0);
    expect(snap.phase).toBe('call');
    expect(snap.loopIndex).toBe(1);
  });

  it('enables judge 30ms before response for 1-bar call', () => {
    const before = resolveDefenseCallResponseState({
      config: config8x1,
      elapsedFromPhraseStartSec: 1.969,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
    });
    expect(before.judgeActive).toBe(false);

    const atLead = resolveDefenseCallResponseState({
      config: config8x1,
      elapsedFromPhraseStartSec: 1.97,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
    });
    expect(atLead.judgeActive).toBe(true);

    const atBarHead = resolveDefenseCallResponseState({
      config: config8x1,
      elapsedFromPhraseStartSec: 2,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
    });
    expect(atBarHead.judgeActive).toBe(true);
    expect(atBarHead.phase).toBe('response');
  });

  it('does not judge mid call bar', () => {
    const mid = resolveDefenseCallResponseState({
      config: config8x1,
      elapsedFromPhraseStartSec: 1,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
    });
    expect(mid.phase).toBe('call');
    expect(mid.judgeActive).toBe(false);
  });

  it('enables judge only on second call bar end for 2-bar call', () => {
    const firstBarEnd = resolveDefenseCallResponseState({
      config: config8x2,
      elapsedFromPhraseStartSec: 1.97,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
    });
    expect(firstBarEnd.phase).toBe('call');
    expect(firstBarEnd.judgeActive).toBe(false);

    const secondBarEnd = resolveDefenseCallResponseState({
      config: config8x2,
      elapsedFromPhraseStartSec: 3.97,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
    });
    expect(secondBarEnd.phase).toBe('call');
    expect(secondBarEnd.judgeActive).toBe(true);
  });

  it('handles transition_wait after phrase success', () => {
    const wait = resolveDefenseCallResponseState({
      config: config8x1,
      elapsedFromPhraseStartSec: 5.5,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: 6,
    });
    expect(wait.phase).toBe('transition_wait');
    expect(wait.enemyBehavior).toBe('pause');
    expect(wait.judgeActive).toBe(false);
    expect(wait.cue).toBeNull();

    const after = resolveDefenseCallResponseState({
      config: config8x1,
      elapsedFromPhraseStartSec: 8,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: 6,
    });
    expect(after.phase).toBe('call');
    expect(after.enemyBehavior).toBe('dance');
  });

  it('treats negative elapsed as call lead-in', () => {
    const snap = resolveDefenseCallResponseState({
      config: config8x1,
      elapsedFromPhraseStartSec: -0.05,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
    });
    expect(snap.phase).toBe('call');
    expect(snap.judgeActive).toBe(false);
    expect(snap.barIndexInLoop).toBe(0);
  });

  it('reuses provided scratch snapshot without allocating a new object', () => {
    const scratch = createDefenseCallResponseSnapshot();
    const first = resolveDefenseCallResponseState({
      config: config8x1,
      elapsedFromPhraseStartSec: 0.5,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
    }, scratch);
    expect(first).toBe(scratch);
    expect(scratch.phase).toBe('call');

    const second = resolveDefenseCallResponseState({
      config: config8x1,
      elapsedFromPhraseStartSec: 2.5,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
    }, scratch);
    expect(second).toBe(scratch);
    expect(scratch.phase).toBe('response');
  });

  it('holds transition_wait across bar boundary when forceTransitionWait is active', () => {
    const atLoopWrap = resolveDefenseCallResponseState({
      config: config4x1x3,
      elapsedFromPhraseStartSec: 8.1,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
      forceTransitionWait: true,
    });
    expect(atLoopWrap.phase).toBe('transition_wait');
    expect(atLoopWrap.enemyBehavior).toBe('pause');
    expect(atLoopWrap.judgeActive).toBe(false);
    expect(atLoopWrap.cue).toBeNull();
  });
});

describe('DefenseCallResponsePendingSwitch', () => {
  it('holds phrase and Listen! in sync on beat-4-and early clear until bar boundary', () => {
    // 120 BPM, 1:3 C&R (4-bar loop = 8s). Cleared on beat 4-and of bar 3 (elapsed = 7.75s, switchAt = 8.0s).
    const transportStart = 10;
    let phraseIndex = 0;
    let pending: DefenseCallResponsePendingSwitch | null = createDefenseCallResponsePendingSwitch(
      1,
      transportStart + 8,
    );

    // Before bar 4 (t = 7.75s..7.99s): phrase stays 0, transition_wait active, no Listen! leak.
    for (const elapsed of [7.75, 7.9, 7.99]) {
      const outputTime = transportStart + elapsed;
      expect(shouldCommitDefenseCallResponsePendingSwitch(pending, outputTime)).toBe(false);
      const snap = resolveDefenseCallResponseState({
        config: config4x1x3,
        elapsedFromPhraseStartSec: elapsed,
        barSec,
        beatsPerBar,
        transitionWaitUntilElapsedSec: null,
        forceTransitionWait: pending !== null,
      });
      expect(phraseIndex).toBe(0);
      expect(snap.phase).toBe('transition_wait');
      expect(snap.judgeActive).toBe(false);
      expect(snap.cue).toBeNull();
    }

    // At bar 4 boundary (outputTime = 18.0): audio, phraseIndex, and Listen! switch together once.
    const commitTime = transportStart + 8;
    expect(shouldCommitDefenseCallResponsePendingSwitch(pending, commitTime)).toBe(true);
    phraseIndex = pending.targetPhraseIndex;
    pending = null;

    const afterCommit = resolveDefenseCallResponseState({
      config: config4x1x3,
      elapsedFromPhraseStartSec: 0,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
      forceTransitionWait: pending !== null,
    });
    expect(phraseIndex).toBe(1);
    expect(afterCommit.phase).toBe('call');
    expect(afterCommit.cue).toBe('listen');
    expect(afterCommit.judgeActive).toBe(false);
  });

  it('prevents premature Listen!/Play! leak when render latency pushes switch to next bar', () => {
    // Player clears at beat 4-and (7.85s audible), but latency + minLead pushes audio switch to bar 5 (10.0s).
    const transportStart = 10;
    let phraseIndex = 0;
    let pending: DefenseCallResponsePendingSwitch | null = createDefenseCallResponsePendingSwitch(
      1,
      transportStart + 10,
    );

    // Across bar 4 (8.0s..9.99s): audio is still phrase 0, phrase stays 0, no Listen! or judgeActive leak.
    for (const elapsed of [7.85, 8.0, 8.5, 9.97, 9.99]) {
      const outputTime = transportStart + elapsed;
      expect(shouldCommitDefenseCallResponsePendingSwitch(pending, outputTime)).toBe(false);
      const snap = resolveDefenseCallResponseState({
        config: config4x1x3,
        elapsedFromPhraseStartSec: elapsed,
        barSec,
        beatsPerBar,
        transitionWaitUntilElapsedSec: null,
        forceTransitionWait: pending !== null,
      });
      expect(phraseIndex).toBe(0);
      expect(snap.phase).toBe('transition_wait');
      expect(snap.judgeActive).toBe(false);
      expect(snap.cue).toBeNull();
    }

    // At bar 5 (10.0s): switches to phrase 1 exactly once.
    expect(shouldCommitDefenseCallResponsePendingSwitch(pending, transportStart + 10)).toBe(true);
    phraseIndex = pending.targetPhraseIndex;
    pending = null;
    expect(phraseIndex).toBe(1);
  });

  it('holds transition_wait on earlier response bar clear (bar 1 / bar 2) without unlocking Play!', () => {
    // 1:3 C&R, cleared mid bar 1 (elapsed = 3.0s) -> scheduled at bar 2 (4.0s).
    const transportStart = 20;
    const pending = createDefenseCallResponsePendingSwitch(1, transportStart + 4);
    const midBar1 = resolveDefenseCallResponseState({
      config: config4x1x3,
      elapsedFromPhraseStartSec: 3.5,
      barSec,
      beatsPerBar,
      transitionWaitUntilElapsedSec: null,
      forceTransitionWait: true,
    });
    expect(midBar1.phase).toBe('transition_wait');
    expect(midBar1.judgeActive).toBe(false);
    expect(midBar1.cue).toBeNull();
    expect(shouldCommitDefenseCallResponsePendingSwitch(pending, transportStart + 3.99)).toBe(false);
    expect(shouldCommitDefenseCallResponsePendingSwitch(pending, transportStart + 4.0)).toBe(true);
  });

  it('never commits while async scheduling is still in flight (switchAtTime is null)', () => {
    const unscheduled = createDefenseCallResponsePendingSwitch(1, null);
    expect(shouldCommitDefenseCallResponsePendingSwitch(unscheduled, 999)).toBe(false);

    // Mismatched target phrase index is ignored.
    const unchanged = scheduleDefenseCallResponsePendingSwitch(unscheduled, 2, 18);
    expect(unchanged?.switchAtTime).toBeNull();

    // Matching target schedules the exact switch time.
    const scheduled = scheduleDefenseCallResponsePendingSwitch(unscheduled, 1, 18);
    expect(scheduled?.switchAtTime).toBe(18);
    expect(shouldCommitDefenseCallResponsePendingSwitch(scheduled, 17.99)).toBe(false);
    expect(shouldCommitDefenseCallResponsePendingSwitch(scheduled, 18)).toBe(true);
  });

  it('gates commit on audioSwitched when audio swap and audible output differ', () => {
    const notSwitched = createDefenseCallResponsePendingSwitch(1, 18, false);
    expect(shouldCommitDefenseCallResponsePendingSwitch(notSwitched, 18.01)).toBe(false);

    const switchedButNotAudible = createDefenseCallResponsePendingSwitch(1, 18, true);
    expect(shouldCommitDefenseCallResponsePendingSwitch(switchedButNotAudible, 17.9)).toBe(false);
    expect(shouldCommitDefenseCallResponsePendingSwitch(switchedButNotAudible, 18)).toBe(true);
  });
});

describe('Listen-only presentation on the existing audio transport', () => {
  const config = { audioLoopBars: 12, callBars: 3, responseBars: 3, cycleBars: 6 };
  const scratch = createDefenseCallResponseSnapshot();

  it('shows one Listen measure for each bar, and counts up 1..beatsPerBar on the final Listen bar', () => {
    const samples = [
      [-0.01, 'listen', null, null],
      [0, 'listen', 1, null],
      [1.999, 'listen', 1, null],
      [2, 'listen', 2, null],
      [3.999, 'listen', 2, null],
      [4, 'listen', 3, 1],
      [4.499, 'listen', 3, 1],
      [4.5, 'listen', 3, 2],
      [5, 'listen', 3, 3],
      [5.5, 'listen', 3, 4],
      [5.99, 'listen', 3, 4],
      [6, 'play', null, null],
      [8, 'play', null, null],
      [12, 'listen', 1, null],
      [16.5, 'listen', 3, 2],
      [24, 'listen', 1, null],
    ] as const;
    for (const [t, cue, measure, beat] of samples) {
      const snapshot = resolveDefenseCallResponseState({
        config, elapsedFromPhraseStartSec: t, barSec: 2, beatsPerBar: 4,
        transitionWaitUntilElapsedSec: null,
      }, scratch);
      expect([snapshot.cue, snapshot.listenMeasure, snapshot.listenBeat]).toEqual([cue, measure, beat]);
    }
  });

  it('uses the stage meter and does not leak a count across transitions or non-call stages', () => {
    const params = {
      config, elapsedFromPhraseStartSec: 3, barSec: 1.5, beatsPerBar: 3,
      transitionWaitUntilElapsedSec: null,
    };
    const beat1 = resolveDefenseCallResponseState(params, scratch);
    expect([beat1.listenMeasure, beat1.listenBeat, beat1.judgeActive]).toEqual([3, 1, false]);
    const beat2 = resolveDefenseCallResponseState({ ...params, elapsedFromPhraseStartSec: 3.5 }, scratch);
    expect([beat2.listenMeasure, beat2.listenBeat, beat2.judgeActive]).toEqual([3, 2, false]);
    const lead = resolveDefenseCallResponseState({ ...params, elapsedFromPhraseStartSec: 4.49 }, scratch);
    expect([lead.cue, lead.listenBeat, lead.judgeActive]).toEqual(['listen', 3, true]);
    const waiting = resolveDefenseCallResponseState({ ...params, forceTransitionWait: true }, scratch);
    expect([waiting.cue, waiting.listenMeasure, waiting.listenBeat, waiting.judgeActive]).toEqual([null, null, null, false]);
    const noCall = resolveDefenseCallResponseState({ ...params, config: null }, scratch);
    expect([noCall.cue, noCall.listenMeasure, noCall.listenBeat, noCall.judgeActive]).toEqual([null, null, null, true]);
  });

  it('counts up 1..beatsPerBar on single-bar call stages and handles non-integer bar durations', () => {
    const singleBarConfig = { audioLoopBars: 8, callBars: 1, responseBars: 1, cycleBars: 2 };
    const fastBarSec = 240 / 137;
    const samples = [
      [0, 1],
      [0.25 * fastBarSec, 2],
      [0.5 * fastBarSec, 3],
      [0.75 * fastBarSec, 4],
    ] as const;
    for (const [t, beat] of samples) {
      const snapshot = resolveDefenseCallResponseState({
        config: singleBarConfig,
        elapsedFromPhraseStartSec: t,
        barSec: fastBarSec,
        beatsPerBar: 4,
        transitionWaitUntilElapsedSec: null,
      }, scratch);
      expect([snapshot.cue, snapshot.listenMeasure, snapshot.listenBeat]).toEqual(['listen', 1, beat]);
    }
  });
});
