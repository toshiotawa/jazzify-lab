let lickDemoAudioContext: AudioContext | null = null;

const audioContextConstructor = (): typeof AudioContext | null => {
  if (typeof window === 'undefined') {
    return null;
  }
  if (typeof window.AudioContext === 'function') {
    return window.AudioContext;
  }
  const webkit = Reflect.get(window, 'webkitAudioContext');
  return typeof webkit === 'function' ? webkit : null;
};

/** 再生ボタンのクリック中に呼び、あとから読み込むデモでも音を出せるようにする。 */
export const unlockLickDemoAudioContext = (): AudioContext | null => {
  const Ctor = audioContextConstructor();
  if (!Ctor) {
    return null;
  }
  try {
    if (!lickDemoAudioContext || lickDemoAudioContext.state === 'closed') {
      lickDemoAudioContext = new Ctor({ latencyHint: 'interactive' });
    }
    if (lickDemoAudioContext.state !== 'running') {
      void lickDemoAudioContext.resume();
    }
    return lickDemoAudioContext;
  } catch {
    return null;
  }
};

export const getLickDemoAudioContext = (): AudioContext | null => (
  lickDemoAudioContext && lickDemoAudioContext.state !== 'closed' ? lickDemoAudioContext : null
);
