/**
 * Phrase Defense playback AudioContext shared by the three backing decks.
 * Microphone capture keeps a separate context.
 */

type AudioSessionLike = {
  type: string;
};

let sharedAudioContext: AudioContext | null = null;
let resumePromise: Promise<AudioContextState | 'none'> | null = null;

const resolveAudioContextConstructor = (): typeof AudioContext | null => {
  if (typeof window === 'undefined') return null;
  return window.AudioContext
    ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    ?? null;
};

const readAudioSession = (): AudioSessionLike | null => {
  if (typeof navigator === 'undefined') return null;
  const session = (navigator as Navigator & { audioSession?: AudioSessionLike }).audioSession;
  if (!session || typeof session.type !== 'string') return null;
  return session;
};

/** Safari の消音スイッチで Web Audio が止まらないよう、マイク権限なしで再生カテゴリを要求する。 */
const requestDefensePlaybackAudioSession = (): void => {
  try {
    const session = readAudioSession();
    if (!session || session.type === 'play-and-record') return;
    session.type = 'playback';
  } catch {
    /* Audio Session API unavailable */
  }
};

export const peekDefensePlaybackAudioContext = (): AudioContext | null => (
  sharedAudioContext && sharedAudioContext.state !== 'closed' ? sharedAudioContext : null
);

export const getDefensePlaybackAudioContext = (): AudioContext => {
  if (sharedAudioContext && sharedAudioContext.state !== 'closed') {
    return sharedAudioContext;
  }
  const Ctor = resolveAudioContextConstructor();
  if (!Ctor) {
    throw new Error('AudioContext is not available');
  }
  sharedAudioContext = new Ctor({ latencyHint: 'interactive' });
  return sharedAudioContext;
};

export const getDefensePlaybackAudioState = (): AudioContextState | 'none' => {
  const ctx = peekDefensePlaybackAudioContext();
  return ctx?.state ?? 'none';
};

/** ユーザ操作の直後に呼ぶ。resume の完了は待たない。 */
export const unlockDefensePlaybackAudio = (): void => {
  requestDefensePlaybackAudioSession();
  try {
    const ctx = getDefensePlaybackAudioContext();
    if (ctx.state !== 'running') {
      void ctx.resume();
    }
  } catch {
    /* AudioContext unavailable; playback is simply skipped */
  }
};

export const ensureDefensePlaybackAudioRunning = async (): Promise<AudioContextState | 'none'> => {
  requestDefensePlaybackAudioSession();
  let ctx: AudioContext;
  try {
    ctx = getDefensePlaybackAudioContext();
  } catch {
    return 'none';
  }
  if (ctx.state === 'running') return 'running';
  if (!resumePromise) {
    resumePromise = ctx.resume()
      .then(() => (ctx.state === 'closed' ? 'none' : ctx.state))
      .catch(() => (ctx.state === 'closed' ? 'none' : ctx.state))
      .finally(() => {
        resumePromise = null;
      });
  }
  return resumePromise;
};
