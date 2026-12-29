import { PESTO_CHUNK_SIZE } from './pitchInputTypes';
import type { PitchFrame } from './pitchOnsetTracker';

export const SIGNALSMITH_MODEL_ID = 'pitchtrack-b7ae4297';

// The WASI reactor has no file descriptors. libc links these even with no I/O.
const badDescriptor = (): number => 8;

export const loadSignalsmith = async () => {
  const response = await fetch('/js/audio/' + SIGNALSMITH_MODEL_ID + '.wasm');
  if (!response.ok) throw new Error('PitchTrack WASM unavailable');
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {
    wasi_snapshot_preview1: { fd_close: badDescriptor, fd_seek: badDescriptor, fd_write: badDescriptor },
  });
  const { memory, _initialize, prepare, reset, estimate, tonality } = instance.exports;
  if (!(memory instanceof WebAssembly.Memory) || typeof _initialize !== 'function'
    || typeof prepare !== 'function' || typeof reset !== 'function'
    || typeof estimate !== 'function' || typeof tonality !== 'function') {
    throw new Error('Invalid PitchTrack module');
  }
  _initialize();
  const address = prepare();
  const input = new Float32Array(memory.buffer, address, PESTO_CHUNK_SIZE);
  const frame: PitchFrame = { prediction: 0, confidence: 0, volume: 0 };
  return {
    reset: (): void => { reset(); },
    process(samples: Float32Array): PitchFrame {
      input.set(samples);
      const hz = estimate();
      const midi = 69 + 12 * Math.log2(hz / 440);
      frame.prediction = midi > 0 && midi < 127.5 ? midi : 0;
      frame.confidence = frame.prediction ? tonality() : 0;
      // Avoid holding a key down on the resonator tail after a release.
      let power = 0;
      for (let i = 0; i < samples.length; i++) power += samples[i] * samples[i];
      // The shared onset gate expects model power, not PCM power. +20 dB
      // puts its UI3 threshold at -56.7 dBFS. This never changes microphone gain.
      frame.volume = 100 * power / samples.length;
      return frame;
    },
  };
};
