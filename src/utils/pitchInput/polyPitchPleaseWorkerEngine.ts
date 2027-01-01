/**
 * PitchPlease piano detector for the polyphonic Web Worker (non-Worklet path).
 */

import {
  createEnhancedPitchPleaseDetector,
  isPitchPleaseParsedWeights,
  normalizePitchSensitivity,
  type EnhancedPitchPleaseDetector,
  wrapPitchDetectorWithCochlear,
} from '@/utils/pitchInput/enhancedPitchPleaseDetector';
import { PITCH_PLEASE_ASSET_BASE } from '@/utils/pitchLab/pitchPleaseLab';

export interface PolyPitchFrame {
  readonly probs: Float32Array | readonly number[];
  readonly t?: number;
  readonly attackMidi?: number;
  readonly repeatMidi?: number;
  readonly clearAttackMidi?: number;
  readonly repeatBlocked?: boolean;
  readonly dominantMidi?: number;
  readonly peakDb?: number;
  readonly riseDb?: number;
  readonly chordAttack?: boolean;
  readonly wideChord?: boolean;
  readonly peakMaskLo?: number;
  readonly peakMaskHi?: number;
  readonly brightMaskLo?: number;
  readonly brightMaskHi?: number;
  readonly riseMaskLo?: number;
  readonly riseMaskHi?: number;
}

export interface PolyPitchDetector {
  push(samples: Float32Array): PolyPitchFrame[];
  setSensitivity?(level: number): void;
}

export interface PolyPitchWorkerEngine {
  readonly detector: PolyPitchDetector;
  readonly kernelId: string;
  readonly inputRate: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null
);

type LoadModelFn = (
  model: 'piano',
  signal: AbortSignal | undefined,
  baseUrl: string,
) => Promise<{ manifest: unknown; weights: ArrayBuffer }>;

type KernelImpl = {
  createDetector: (
    weights: unknown,
    options: { inputRate: number; wasmModule?: WebAssembly.Module | ArrayBuffer },
  ) => PolyPitchDetector;
  createResampler: () => { push(x: Float32Array): Float32Array };
  parseWeights: (manifest: unknown, weights: ArrayBuffer) => unknown;
};

type ResolveKernelFn = (
  preference: 'auto',
  wasmFormat: 'bytes',
  signal: AbortSignal | undefined,
  baseUrl: string,
) => Promise<{
  choice: { id: string };
  impl: KernelImpl;
  wasm?: WebAssembly.Module | ArrayBuffer;
}>;

const isLoadModelFn = (value: unknown): value is LoadModelFn => typeof value === 'function';

const isResolveKernelFn = (value: unknown): value is ResolveKernelFn => typeof value === 'function';

const loadVendorModules = async (baseUrl: string) => {
  const modelsUrl = `${baseUrl}engine/models.js`;
  const kernelUrl = `${baseUrl}engine/kernel-load.js`;
  const [modelsModule, kernelModule] = await Promise.all([
    import(/* @vite-ignore */ modelsUrl),
    import(/* @vite-ignore */ kernelUrl),
  ]);
  if (!isRecord(modelsModule) || !isLoadModelFn(modelsModule.loadModel)) {
    throw new Error('PitchPlease models.js が読み込めません');
  }
  if (!isRecord(kernelModule) || !isResolveKernelFn(kernelModule.resolveKernel)) {
    throw new Error('PitchPlease kernel-load.js が読み込めません');
  }
  return { loadModel: modelsModule.loadModel, resolveKernel: kernelModule.resolveKernel };
};

/** Loads the piano PitchPlease kernel and detector for 48 kHz PCM chunks. */
export const initPolyPitchWorkerEngine = async (
  inputRate = 48_000,
  initialSensitivity = 3,
): Promise<PolyPitchWorkerEngine> => {
  const sensitivity = normalizePitchSensitivity(initialSensitivity);
  // Avoid Vite's ?import transform for already-built modules under public/vendor.
  const baseUrl = import.meta.env.DEV
    ? new URL(PITCH_PLEASE_ASSET_BASE, globalThis.location.origin).href
    : PITCH_PLEASE_ASSET_BASE;
  const { loadModel, resolveKernel } = await loadVendorModules(baseUrl);
  const [loaded, kernel] = await Promise.all([
    loadModel('piano', undefined, baseUrl),
    resolveKernel('auto', 'bytes', undefined, baseUrl),
  ]);
  const parsed = kernel.impl.parseWeights(loaded.manifest, loaded.weights);
  if (!isPitchPleaseParsedWeights(parsed)) {
    throw new Error('PitchPlease 重みのパース結果が不正です');
  }

  let detector: PolyPitchDetector;
  if (kernel.wasm !== undefined) {
    const enhanced: EnhancedPitchPleaseDetector = createEnhancedPitchPleaseDetector(parsed, {
      inputRate,
      wasmModule: kernel.wasm,
      createResampler: kernel.impl.createResampler,
      initialSensitivity: sensitivity,
    });
    detector = {
      push(samples) {
        return enhanced.push(samples);
      },
      setSensitivity(level) {
        enhanced.setSensitivity(normalizePitchSensitivity(level));
      },
    };
  } else {
    const base = kernel.impl.createDetector(parsed, { inputRate });
    const wrapped = wrapPitchDetectorWithCochlear(base, inputRate, sensitivity);
    detector = {
      push(samples) {
        return wrapped.push(samples);
      },
      setSensitivity(level) {
        wrapped.setSensitivity(level);
      },
    };
  }

  return { detector, kernelId: kernel.choice.id, inputRate };
};