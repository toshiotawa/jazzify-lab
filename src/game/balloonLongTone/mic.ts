export const MIC_WAIT_MS = 8000;

type MicStartDecision = 'wait' | 'start' | 'fail';

/** Start once the mic is actually delivering sound. Silent frames still count as a live mic. */
export const micStartDecision = (
  heardSignal: boolean,
  heardFrame: boolean,
  timedOut: boolean,
): MicStartDecision => {
  if (heardSignal) return 'start';
  if (!timedOut) return 'wait';
  return heardFrame ? 'start' : 'fail';
};
