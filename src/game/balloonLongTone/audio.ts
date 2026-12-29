import workletUrl from 'virtual:balloon-capture-worklet-url';
import { MIC_WAIT_MS } from './mic';
import {
  nearestPianoSample,
  pianoPlaybackRate,
  pianoSampleUrl,
  pianoSamplesForSounding,
} from './piano';

interface PitchFrame {
  pitch: number | null;
  rms: number;
}

interface BalloonAudio {
  prepare: () => Promise<boolean>;
  prepareOutput: () => Promise<boolean>;
  live: () => boolean;
  outputReady: () => boolean;
  stop: () => void;
  suspend: () => Promise<void>;
  resume: () => Promise<void>;
  latest: () => PitchFrame;
  clearLatest: () => void;
  preparePiano: (soundingMidis: readonly number[]) => Promise<boolean>;
  pianoReady: () => boolean;
  pianoFailed: () => boolean;
  playNote: (midi: number) => boolean;
  playKeyNote: (midi: number) => boolean;
  stopNote: () => void;
  listening: () => boolean;
}

const emptyFrame = (): PitchFrame => ({ pitch: null, rms: 0 });
const NOTE_SECONDS = 0.5;
const TAIL_SECONDS = 0.12;
const NOTE_GAIN = 0.9;

export const createBalloonAudio = (
  onEnded: () => void,
  onFrame: (frame: PitchFrame) => void,
): BalloonAudio => {
  let stream: MediaStream | null = null;
  let audio: AudioContext | null = null;
  let worker: Worker | null = null;
  let node: AudioWorkletNode | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let frame = emptyFrame();
  let generation = 0;
  let pianoState: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
  let pianoLoad: Promise<boolean> | null = null;
  let pianoWanted: number[] = [];
  const buffers = new Map<number, AudioBuffer>();
  let voice: AudioBufferSourceNode | null = null;
  let listenUntil = 0;
  let waitTimer: ReturnType<typeof setTimeout> | null = null;
  let waitFinish: ((started: boolean) => void) | null = null;
  let heardFrame = false;
  let held = false;

  const clearWait = (): void => {
    if (waitTimer !== null) {
      clearTimeout(waitTimer);
      waitTimer = null;
    }
    waitFinish = null;
  };

  const trackLive = (): boolean => {
    const track = stream?.getAudioTracks()[0];
    return Boolean(track && track.readyState === 'live');
  };

  const live = (): boolean => Boolean(audio && audio.state !== 'closed' && trackLive());

  const outputReady = (): boolean => Boolean(audio && audio.state !== 'closed');

  const stopNote = (): void => {
    if (voice) {
      try {
        voice.stop();
      } catch {
        // Already stopped.
      }
      voice.disconnect();
      voice = null;
    }
    listenUntil = 0;
  };

  const stop = (): void => {
    generation += 1;
    const finish = waitFinish;
    clearWait();
    finish?.(false);
    stopNote();
    node?.port.close();
    node?.disconnect();
    source?.disconnect();
    stream?.getTracks().forEach((track) => track.stop());
    worker?.terminate();
    if (audio && audio.state !== 'closed') void audio.close();
    stream = null;
    audio = null;
    worker = null;
    node = null;
    source = null;
    frame = emptyFrame();
    buffers.clear();
    pianoState = 'idle';
    pianoLoad = null;
    pianoWanted = [];
    heardFrame = false;
    held = false;
  };

  const waitForMic = (id: number): Promise<boolean> => new Promise((resolve, reject) => {
    heardFrame = false;
    waitFinish = resolve;
    waitTimer = setTimeout(() => {
      if (id !== generation) {
        clearWait();
        resolve(false);
        return;
      }
      if (!trackLive()) {
        stop();
        onEnded();
        return;
      }
      clearWait();
      if (heardFrame) resolve(true);
      else reject(new Error('silent'));
    }, MIC_WAIT_MS);
  });

  const prepare = async (): Promise<boolean> => {
    if (live()) {
      if (audio && audio.state !== 'running' && audio.state !== 'closed') await audio.resume();
      return live();
    }
    stop();
    const id = generation;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('unavailable');
    const context = new AudioContext();
    audio = context;
    const ready = context.resume();
    const mic = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    if (id !== generation) {
      mic.getTracks().forEach((track) => track.stop());
      return false;
    }
    stream = mic;
    await ready;
    if (id !== generation) return false;
    await context.audioWorklet.addModule(workletUrl);
    if (id !== generation) return false;
    const pitchWorker = new Worker(new URL('./pitch.worker.ts', import.meta.url), { type: 'module' });
    worker = pitchWorker;
    const capture = new AudioWorkletNode(context, 'balloon-capture');
    node = capture;
    capture.port.onmessage = (event: MessageEvent<{ slot: number; rate: number; buffer: ArrayBuffer }>) => {
      if (id !== generation || !worker) return;
      worker.postMessage(event.data, [event.data.buffer]);
    };
    pitchWorker.onmessage = (event: MessageEvent<{ slot: number; pitch: number | null; rms: number; buffer: ArrayBuffer }>) => {
      if (id !== generation) return;
      frame = { pitch: event.data.pitch, rms: event.data.rms };
      capture.port.postMessage({ slot: event.data.slot, buffer: event.data.buffer }, [event.data.buffer]);
      heardFrame = true;
      if (!trackLive()) {
        stop();
        onEnded();
        return;
      }
      onFrame(frame);
      if (waitFinish) {
        const finish = waitFinish;
        clearWait();
        finish(true);
      }
    };
    source = context.createMediaStreamSource(mic);
    source.connect(capture);
    const mute = context.createGain();
    mute.gain.value = 0;
    capture.connect(mute);
    mute.connect(context.destination);
    const track = mic.getAudioTracks()[0];
    track?.addEventListener('ended', () => {
      if (id !== generation) return;
      stop();
      onEnded();
    }, { once: true });
    track?.addEventListener('mute', () => {
      if (id !== generation) return;
      frame = emptyFrame();
    });
    context.addEventListener('statechange', () => {
      if (id !== generation || held || context.state === 'closed' || context.state === 'running') return;
      void context.resume();
    });
    return waitForMic(id);
  };

  const prepareOutput = async (): Promise<boolean> => {
    if (audio && audio.state !== 'closed') {
      if (audio.state !== 'running') await audio.resume();
      return outputReady();
    }
    const context = new AudioContext();
    audio = context;
    await context.resume();
    return outputReady();
  };

  const loadWanted = async (context: AudioContext): Promise<boolean> => {
    const missing = pianoWanted.filter((midi) => !buffers.has(midi));
    await Promise.all(missing.map(async (midi) => {
      const response = await fetch(pianoSampleUrl(midi));
      if (!response.ok) throw new Error('piano');
      const data = await response.arrayBuffer();
      const buffer = await context.decodeAudioData(data.slice(0));
      buffers.set(midi, buffer);
    }));
    return audio === context && context.state !== 'closed' && pianoWanted.every((midi) => buffers.has(midi));
  };

  const preparePiano = async (soundingMidis: readonly number[]): Promise<boolean> => {
    const context = audio;
    if (!context || context.state === 'closed') return false;
    pianoWanted = pianoSamplesForSounding(soundingMidis);
    if (pianoState === 'failed') return false;
    if (pianoWanted.every((midi) => buffers.has(midi))) {
      pianoState = 'ready';
      return true;
    }
    pianoState = 'loading';
    const pending = pianoLoad ?? Promise.resolve(true);
    pianoLoad = pending.then(async () => {
      try {
        const loaded = await loadWanted(context);
        if (!loaded) return false;
        pianoState = pianoWanted.every((midi) => buffers.has(midi)) ? 'ready' : 'loading';
        return pianoState === 'ready';
      } catch {
        pianoState = 'failed';
        buffers.clear();
        return false;
      } finally {
        pianoLoad = null;
      }
    });
    return pianoLoad;
  };

  const startVoice = (midi: number, muteJudgment: boolean): boolean => {
    if (!audio || audio.state === 'closed' || pianoState !== 'ready') return false;
    if (muteJudgment && audio.currentTime < listenUntil) return false;
    const loaded = [...buffers.keys()];
    if (loaded.length === 0) return false;
    const sampleMidi = nearestPianoSample(midi, loaded);
    const buffer = buffers.get(sampleMidi);
    if (!buffer) return false;
    stopNote();
    const voiceNode = audio.createBufferSource();
    voiceNode.buffer = buffer;
    voiceNode.playbackRate.value = pianoPlaybackRate(midi, sampleMidi);
    const gain = audio.createGain();
    gain.gain.value = NOTE_GAIN;
    voiceNode.connect(gain);
    gain.connect(audio.destination);
    const now = audio.currentTime;
    voiceNode.start(now);
    if (muteJudgment) {
      voiceNode.stop(now + NOTE_SECONDS);
      listenUntil = now + NOTE_SECONDS + TAIL_SECONDS;
    }
    voice = voiceNode;
    voiceNode.onended = () => {
      if (voice === voiceNode) voice = null;
    };
    return true;
  };

  const playNote = (midi: number): boolean => startVoice(midi, true);

  const playKeyNote = (midi: number): boolean => startVoice(midi, false);

  return {
    prepare,
    prepareOutput,
    live,
    outputReady,
    stop,
    suspend: async () => {
      held = true;
      if (audio && audio.state === 'running') await audio.suspend();
    },
    resume: async () => {
      held = false;
      if (audio && audio.state !== 'running' && audio.state !== 'closed') await audio.resume();
    },
    latest: () => frame,
    clearLatest: () => {
      frame = emptyFrame();
    },
    preparePiano,
    pianoReady: () => pianoState === 'ready' && pianoWanted.every((midi) => buffers.has(midi)),
    pianoFailed: () => pianoState === 'failed',
    playNote,
    playKeyNote,
    stopNote,
    listening: () => Boolean(audio && audio.state !== 'closed' && audio.currentTime < listenUntil),
  };
};
