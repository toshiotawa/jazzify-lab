import workletUrl from 'virtual:balloon-capture-worklet-url';

interface PitchFrame {
  pitch: number | null;
  rms: number;
}

interface BalloonAudio {
  start: () => Promise<void>;
  stop: () => void;
  suspend: () => Promise<void>;
  resume: () => Promise<void>;
  latest: () => PitchFrame;
  clearLatest: () => void;
}

const emptyFrame = (): PitchFrame => ({ pitch: null, rms: 0 });

export const createBalloonAudio = (onEnded: () => void): BalloonAudio => {
  let stream: MediaStream | null = null;
  let audio: AudioContext | null = null;
  let worker: Worker | null = null;
  let node: AudioWorkletNode | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let frame = emptyFrame();
  let generation = 0;

  const stop = (): void => {
    generation += 1;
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
  };

  const start = async (): Promise<void> => {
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
      return;
    }
    stream = mic;
    await ready;
    if (id !== generation) return;
    await context.audioWorklet.addModule(workletUrl);
    if (id !== generation) return;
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
    };
    source = context.createMediaStreamSource(mic);
    source.connect(capture);
    const mute = context.createGain();
    mute.gain.value = 0;
    capture.connect(mute);
    mute.connect(context.destination);
    mic.getAudioTracks()[0]?.addEventListener('ended', () => {
      if (id !== generation) return;
      stop();
      onEnded();
    }, { once: true });
  };

  return {
    start,
    stop,
    suspend: async () => {
      if (audio && audio.state === 'running') await audio.suspend();
    },
    resume: async () => {
      if (audio && audio.state === 'suspended') await audio.resume();
    },
    latest: () => frame,
    clearLatest: () => {
      frame = emptyFrame();
    },
  };
};
