import { fluteSampleUrl } from './rules';

const NOTE_SECONDS = 0.5;
const NOTE_GAIN = 0.9;

export interface RainbowAudio {
  prepare: (midis: readonly number[]) => Promise<boolean>;
  ready: () => boolean;
  failed: () => boolean;
  play: (midi: number) => boolean;
  stop: () => void;
  suspend: () => Promise<void>;
  resume: () => Promise<void>;
  close: () => void;
}

export const createRainbowAudio = (): RainbowAudio => {
  let audio: AudioContext | null = null;
  let state: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
  let wanted: number[] = [];
  const buffers = new Map<number, AudioBuffer>();
  let voice: AudioBufferSourceNode | null = null;

  const stop = (): void => {
    if (!voice) return;
    try {
      voice.stop();
    } catch {
      // Already stopped.
    }
    voice.disconnect();
    voice = null;
  };

  const ensure = (): AudioContext => {
    if (!audio || audio.state === 'closed') audio = new AudioContext();
    return audio;
  };

  return {
    prepare: async (midis) => {
      wanted = [...midis];
      state = 'loading';
      try {
        const context = ensure();
        if (context.state !== 'running') void context.resume();
        const missing = wanted.filter((midi) => !buffers.has(midi));
        await Promise.all(missing.map(async (midi) => {
          const response = await fetch(fluteSampleUrl(midi));
          if (!response.ok) throw new Error('flute');
          const data = await response.arrayBuffer();
          buffers.set(midi, await context.decodeAudioData(data.slice(0)));
        }));
        state = wanted.every((midi) => buffers.has(midi)) ? 'ready' : 'failed';
        return state === 'ready';
      } catch {
        state = 'failed';
        return false;
      }
    },
    ready: () => state === 'ready' && wanted.every((midi) => buffers.has(midi)),
    failed: () => state === 'failed',
    play: (midi) => {
      if (!audio || audio.state === 'closed' || state !== 'ready') return false;
      const buffer = buffers.get(midi);
      if (!buffer) return false;
      stop();
      const node = audio.createBufferSource();
      node.buffer = buffer;
      const gain = audio.createGain();
      gain.gain.value = NOTE_GAIN;
      node.connect(gain);
      gain.connect(audio.destination);
      const now = audio.currentTime;
      node.start(now);
      node.stop(now + NOTE_SECONDS);
      voice = node;
      node.onended = () => {
        if (voice === node) voice = null;
      };
      return true;
    },
    stop,
    suspend: async () => {
      if (audio && audio.state === 'running') await audio.suspend();
    },
    resume: async () => {
      if (audio && audio.state !== 'running' && audio.state !== 'closed') await audio.resume();
    },
    close: () => {
      stop();
      buffers.clear();
      state = 'idle';
      wanted = [];
      if (audio && audio.state !== 'closed') void audio.close();
      audio = null;
    },
  };
};
