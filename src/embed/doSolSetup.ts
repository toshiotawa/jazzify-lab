export type DoSolInputMethod = 'midi' | 'voice';

export const isDoSolWebMidiSupported = (): boolean => (
  typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function'
);

export const resolveDoSolDefaultInputMethod = (midiSupported: boolean): DoSolInputMethod => (
  midiSupported ? 'midi' : 'voice'
);

export const canStartDoSolPlay = (
  inputMethod: DoSolInputMethod,
  midiReady: boolean,
  micReady: boolean,
): boolean => (inputMethod === 'midi' ? midiReady : micReady);
