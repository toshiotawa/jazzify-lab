import {
  canStartDoSolPlay,
  resolveDoSolDefaultInputMethod,
} from '@/embed/doSolSetup';

describe('doSol setup', () => {
  it('defaults to the microphone when Web MIDI is unavailable', () => {
    expect(resolveDoSolDefaultInputMethod(false)).toBe('voice');
    expect(resolveDoSolDefaultInputMethod(true)).toBe('midi');
  });

  it('requires a heard note before start', () => {
    expect(canStartDoSolPlay('midi', false, true)).toBe(false);
    expect(canStartDoSolPlay('midi', true, false)).toBe(true);
    expect(canStartDoSolPlay('voice', true, false)).toBe(false);
    expect(canStartDoSolPlay('voice', false, true)).toBe(true);
  });
});
