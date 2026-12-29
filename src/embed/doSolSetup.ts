export type DoSolInputMethod = 'midi' | 'voice' | 'touch';

export const isDoSolWebMidiSupported = (): boolean => (
  typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function'
);

export const resolveDoSolDefaultInputMethod = (_midiSupported: boolean): DoSolInputMethod => 'voice';

export const canStartDoSolPlay = (
  inputMethod: DoSolInputMethod,
  midiReady: boolean,
  micReady: boolean,
): boolean => {
  if (inputMethod === 'touch') {
    return true;
  }
  return inputMethod === 'midi' ? midiReady : micReady;
};
