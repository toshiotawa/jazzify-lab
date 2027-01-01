import { useGameStore } from '@/stores/gameStore';
import {
  isIOSVoiceCapture,
  isVoiceDeviceNotFoundConstraintError,
  voiceMicrophoneConstraints,
} from './voiceMicrophoneSupport';

export const CAPTURE_WORKLET_URL = '/js/audio/pesto-capture-worklet.js?v=ios-capture-4';

// Keep the audio session while a stream is cached or another engine is acquiring its mic.
// Defense's playback unlock respects play-and-record.
const recordingStreams = new WeakSet<MediaStream>();
let recordingCount = 0;
let previousType: string | undefined;

const beginRecording = (): boolean => {
  if (!isIOSVoiceCapture()) return false;
  try {
    const session = navigator.audioSession;
    if (!session) return false;
    if (recordingCount === 0) {
      const previous = session.type;
      if (previous !== 'play-and-record') session.type = 'play-and-record';
      previousType = previous;
    }
    recordingCount += 1;
    return true;
  } catch {
    return false;
  }
};

const endRecording = (): void => {
  recordingCount -= 1;
  if (recordingCount > 0) return;
  const previous = previousType;
  previousType = undefined;
  try {
    const session = navigator.audioSession;
    if (session?.type === 'play-and-record' && previous && previous !== session.type) {
      session.type = previous;
    }
  } catch {
    // The browser may stop exposing the Audio Session API during navigation.
  }
};

export const stopVoiceStream = (stream: MediaStream): void => {
  stream.getTracks().forEach((track) => track.stop());
  if (recordingStreams.delete(stream)) endRecording();
};

export const acquireMicrophoneStream = async (
  deviceId: string | undefined,
  inputChannel: number,
  echoCancellation: boolean,
  allowDeviceFallback = true,
): Promise<{ stream: MediaStream; echoCancellation: boolean }> => {
  const recording = beginRecording();
  const open = (device: string | undefined, echo: boolean) => navigator.mediaDevices.getUserMedia({
    audio: voiceMicrophoneConstraints(device, inputChannel, echo),
    video: false,
  });
  try {
    let stream: MediaStream;
    try {
      stream = await open(deviceId, echoCancellation);
    } catch (error) {
      const missingDevice = allowDeviceFallback && deviceId && isVoiceDeviceNotFoundConstraintError(error);
      const retryWithoutEcho = echoCancellation && isIOSVoiceCapture()
        && typeof error === 'object' && error !== null && 'name' in error
        && (error.name === 'OverconstrainedError' || error.name === 'NotReadableError' || error.name === 'AbortError');
      if (!missingDevice && !retryWithoutEcho) throw error;
      // Do not carry speaker processing over to a different interface or retry permission denials.
      useGameStore.getState().setVoiceEchoCancellation(false);
      echoCancellation = false;
      stream = await open(missingDevice ? undefined : deviceId, false);
    }
    if (recording) recordingStreams.add(stream);
    return { stream, echoCancellation };
  } catch (error) {
    if (recording) endRecording();
    throw error;
  }
};

const resumeVoiceContext = async (ctx: AudioContext): Promise<void> => {
  const state: string = ctx.state;
  if (state === 'suspended' || state === 'interrupted') await ctx.resume();
};

export const watchVoiceContext = (ctx: AudioContext, track: MediaStreamTrack | null): (() => void) => {
  const resume = (): void => {
    if (!document.hidden) void resumeVoiceContext(ctx).catch(() => undefined);
  };
  ctx.addEventListener('statechange', resume);
  track?.addEventListener?.('unmute', resume);
  document.addEventListener('visibilitychange', resume);
  resume();
  return () => {
    ctx.removeEventListener('statechange', resume);
    track?.removeEventListener?.('unmute', resume);
    document.removeEventListener('visibilitychange', resume);
  };
};

export const createAudioContextForStream = async (
  AudioContextClass: typeof AudioContext,
  stream: MediaStream,
): Promise<{ audioContext: AudioContext; sourceNode: MediaStreamAudioSourceNode }> => {
  const attempt = async (options: AudioContextOptions): Promise<{
    audioContext: AudioContext;
    sourceNode: MediaStreamAudioSourceNode;
  }> => {
    const audioContext = new AudioContextClass(options);
    try {
      await resumeVoiceContext(audioContext);
      const sourceNode = audioContext.createMediaStreamSource(stream);
      sourceNode.channelCountMode = 'max';
      sourceNode.channelInterpretation = 'discrete';
      return { audioContext, sourceNode };
    } catch (error) {
      await audioContext.close().catch(() => undefined);
      throw error;
    }
  };

  // The capture worklet already resamples to 48 kHz. Follow the current iOS route.
  if (isIOSVoiceCapture()) return attempt({ latencyHint: 'interactive' });
  try {
    return await attempt({ sampleRate: 48_000, latencyHint: 'interactive' });
  } catch {
    // 44.1kHz / 96kHz / 192kHz 固定のオーディオインターフェースや Firefox では
    // sampleRate: 48000 指定で createMediaStreamSource が失敗する場合があるためネイティブレートへフォールバック。
    return attempt({ latencyHint: 'interactive' });
  }
};
