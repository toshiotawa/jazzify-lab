import {
  canStartDoSolPlay,
  resolveDoSolDefaultInputMethod,
} from '@/embed/doSolSetup';

describe('doSol setup', () => {
  it('defaults to the microphone whether or not Web MIDI exists', () => {
    expect(resolveDoSolDefaultInputMethod(false)).toBe('voice');
    expect(resolveDoSolDefaultInputMethod(true)).toBe('voice');
  });

  it('requires a heard note before start, except for screen touch', () => {
    expect(canStartDoSolPlay('midi', false, true)).toBe(false);
    expect(canStartDoSolPlay('midi', true, false)).toBe(true);
    expect(canStartDoSolPlay('voice', true, false)).toBe(false);
    expect(canStartDoSolPlay('voice', false, true)).toBe(true);
    expect(canStartDoSolPlay('touch', false, false)).toBe(true);
  });
});
