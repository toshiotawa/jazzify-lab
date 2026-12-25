import { useEffect, useState } from 'react';

interface AppInitializationState {
  isInitialized: boolean;
  initError: string | null;
  initProgress: number;
  retry: () => void;
}

export const useAppInitialization = (): AppInitializationState => {
  const [isInitialized, setIsInitialized] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [initProgress] = useState(1);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    if (
      typeof AudioContext === 'undefined'
      && typeof (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        === 'undefined'
    ) {
      console.warn('⚠️ Web Audio API not supported');
    }
    if (typeof navigator !== 'undefined' && navigator.requestMIDIAccess === undefined) {
      console.warn('⚠️ Web MIDI API not supported');
    }
    setIsInitialized(true);
  }, []);

  const retry = (): void => {
    setInitError(null);
    setTimeout(() => {
      window.location.reload();
    }, 100);
  };

  return { isInitialized, initError, initProgress, retry };
};
