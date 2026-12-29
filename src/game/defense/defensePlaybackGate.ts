export type DefensePlaybackGate = 'ready' | 'blocked';

export const resolveDefensePlaybackGate = (
  state: AudioContextState | 'none',
): DefensePlaybackGate => (state === 'running' ? 'ready' : 'blocked');
