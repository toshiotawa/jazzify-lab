import {
  barSeconds,
  barSecondsFromLoop,
  beatSeconds,
  nextSwitchTime,
  planDefenseCallResponsePhraseSwitch,
  planDefenseNextBarSwitch,
  planDefenseSwitch,
  rebaseTransportStart,
  scheduleDeadlineSec,
} from '@/game/defense/defenseTransport';

describe('defenseTransport', () => {
  it('barSeconds at 120 BPM 4/4', () => {
    expect(barSeconds(120, 4)).toBeCloseTo(2);
  });

  it('beatSeconds at 160 BPM', () => {
    expect(beatSeconds(160, 1)).toBeCloseTo(0.375);
  });

  it('nextSwitchTime targets next bar head', () => {
    const transportStart = 10;
    const barSec = 2;
    expect(nextSwitchTime(11.2, transportStart, barSec, 0.1, 0.5)).toBeCloseTo(12);
  });

  it('nextSwitchTime keeps upcoming bar even inside old lead window', () => {
    const transportStart = 10;
    const barSec = 2;
    expect(nextSwitchTime(11.95, transportStart, barSec, 0.1, 0.5)).toBeCloseTo(12);
  });

  it('planDefenseSwitch immediate within one beat after cut', () => {
    const transportStart = 10;
    const barSec = 2;
    const beatSec = 0.5;
    const plan = planDefenseSwitch({
      now: 12.2,
      transportStart,
      cutIntervalSec: barSec,
      beatSec,
    });
    expect(plan.immediate).toBe(true);
    expect(plan.switchAt).toBeCloseTo(12.2);
    expect(plan.cutAt).toBeCloseTo(12);
    expect(plan.switchAt - plan.cutAt).toBeCloseTo(0.2);
  });

  it('planDefenseSwitch targets next cut after one beat overshoot at 160 BPM', () => {
    const transportStart = 0;
    const barSec = 1.5;
    const beatSec = 0.375;
    const plan = planDefenseSwitch({
      now: 0.5,
      transportStart,
      cutIntervalSec: barSec,
      beatSec,
    });
    expect(plan.immediate).toBe(false);
    expect(plan.switchAt).toBeCloseTo(1.5);
  });

  it('planDefenseSwitch targets sixteenth-note lead at 160 BPM', () => {
    const transportStart = 0;
    const barSec = 1.5;
    const beatSec = 0.375;
    const sixteenthBeforeCut = 1.5 - 0.09375;
    const plan = planDefenseSwitch({
      now: sixteenthBeforeCut,
      transportStart,
      cutIntervalSec: barSec,
      beatSec,
    });
    expect(plan.immediate).toBe(false);
    expect(plan.switchAt).toBeCloseTo(1.5);
    expect(plan.cutAt).toBeCloseTo(1.5);
  });

  it('barSecondsFromLoop uses the actual loop length', () => {
    expect(barSecondsFromLoop(0, 8, 4)).toBeCloseTo(2);
    expect(barSecondsFromLoop(8, 16, 4)).toBeCloseTo(2);
  });

  it('rebaseTransportStart keeps the current bar fraction', () => {
    expect(rebaseTransportStart(11.5, 10, 2, 4)).toBeCloseTo(8.5);
  });

  it('scheduleDeadlineSec includes base latency', () => {
    expect(scheduleDeadlineSec(0.02)).toBeCloseTo(0.12);
  });

  it('planDefenseNextBarSwitch always targets next bar head', () => {
    const plan = planDefenseNextBarSwitch({
      now: 11.2,
      transportStart: 10,
      barSec: 2,
    });
    expect(plan.immediate).toBe(false);
    expect(plan.switchAt).toBeCloseTo(12);
  });

  it('planDefenseNextBarSwitch skips bar when inside min lead', () => {
    const plan = planDefenseNextBarSwitch({
      now: 5.14,
      transportStart: 1.15,
      barSec: 2,
      minLeadSec: 0.015,
    });
    expect(plan.immediate).toBe(false);
    expect(plan.switchAt).toBeCloseTo(7.15);
    expect(plan.switchAt).toBeGreaterThan(5.14);
  });

  it('planDefenseCallResponsePhraseSwitch keeps an in-response clear on the next bar', () => {
    const plan = planDefenseCallResponsePhraseSwitch({
      now: 13,
      transportStart: 10,
      barSec: 2,
      cycleBars: 4,
      callBars: 1,
      minLeadSec: 0.015,
    });
    expect(plan.immediate).toBe(false);
    expect(plan.switchAt).toBeCloseTo(14);
  });

  it('planDefenseCallResponsePhraseSwitch lands on the response boundary when lead allows it', () => {
    const plan = planDefenseCallResponsePhraseSwitch({
      now: 17.85,
      transportStart: 10,
      barSec: 2,
      cycleBars: 4,
      callBars: 1,
      minLeadSec: 0.015,
    });
    expect(plan.immediate).toBe(false);
    expect(plan.switchAt).toBeCloseTo(18);
  });

  it('planDefenseCallResponsePhraseSwitch does not skip into the same phrase call', () => {
    const slipped = planDefenseNextBarSwitch({
      now: 17.99,
      transportStart: 10,
      barSec: 2,
      minLeadSec: 0.015,
    });
    expect(slipped.switchAt).toBeCloseTo(20);

    const plan = planDefenseCallResponsePhraseSwitch({
      now: 17.99,
      transportStart: 10,
      barSec: 2,
      cycleBars: 4,
      callBars: 1,
      minLeadSec: 0.015,
    });
    expect(plan.immediate).toBe(true);
    expect(plan.switchAt).toBeCloseTo(17.99);
  });

  it('planDefenseCallResponsePhraseSwitch cuts immediately after the same phrase call has restarted', () => {
    const plan = planDefenseCallResponsePhraseSwitch({
      now: 18.2,
      transportStart: 10,
      barSec: 2,
      cycleBars: 4,
      callBars: 1,
      minLeadSec: 0.015,
    });
    expect(plan.immediate).toBe(true);
    expect(plan.switchAt).toBeCloseTo(18.2);
  });
});
