/// <reference lib="webworker" />

import { createDetector } from './rules';

interface PitchJob {
  slot: number;
  rate: number;
  buffer: ArrayBuffer;
}

let detect: ((samples: Float32Array) => number | null) | null = null;
let detectRate = 0;
let detectSize = 0;

const scope = self as DedicatedWorkerGlobalScope;

scope.onmessage = (event: MessageEvent<PitchJob>) => {
  const { slot, rate, buffer } = event.data;
  const samples = new Float32Array(buffer);
  if (!detect || detectRate !== rate || detectSize !== samples.length) {
    detect = createDetector(rate, samples.length);
    detectRate = rate;
    detectSize = samples.length;
  }
  let energy = 0;
  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i] ?? 0;
    energy += sample * sample;
  }
  const rms = Math.sqrt(energy / Math.max(1, samples.length));
  const pitch = detect(samples);
  scope.postMessage({ slot, pitch, rms, buffer }, [buffer]);
};
