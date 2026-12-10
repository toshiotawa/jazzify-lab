/**
 * Defense mode backing track A/B deck with bar-head scheduled crossfade (Web Audio API).
 *
 * The next phrase is started on the audio clock at the next bar head; the current deck fades
 * out over ~6ms before the boundary and the next deck fades in over ~3ms after it.
 */
import { processOffline } from '@soundtouchjs/audio-worklet';
import soundtouchProcessorUrl from '@soundtouchjs/audio-worklet/processor?url';
import { fetchCachedFullAudioBuffer } from '@/utils/audioFetchCache';
import {
  barSeconds,
  barSecondsFromLoop,
  defenseOutputTime,
  planDefenseCallResponsePhraseSwitch,
  planDefenseNextBarSwitch,
  planDefenseSwitch,
  rebaseTransportStart,
} from '@/game/defense/defenseTransport';
import {
  prepareDefensePhraseBackingPlayback,
  type DefensePhraseBackingPlayback,
} from '@/game/defense/defensePhraseBacking';
import { elapsedSecToBeatInLoop } from '@/game/defense/defenseProgressionTimeline';
import type { DefensePhrase, DefenseStage } from '@/game/defense/defenseTypes';
import { VOICE_INPUT_BGM_DUCK } from '@/utils/voiceInputBgmDuck';

const START_LEAD_SEC = 0.15;
const FADE_OUT_LEAD_SEC = 0.006;
const FADE_IN_SEC = 0.003;
const STOP_AFTER_FADE_SEC = 0.05;

let sharedAudioContext: AudioContext | null = null;

const getSharedAudioContext = (): AudioContext => {
  if (sharedAudioContext && sharedAudioContext.state !== 'closed') {
    return sharedAudioContext;
  }
  const Ctor = window.AudioContext
    ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) {
    throw new Error('AudioContext is not available');
  }
  sharedAudioContext = new Ctor();
  return sharedAudioContext;
};

export const unlockDefenseBackingAudioContext = (): void => {
  try {
    const ctx = getSharedAudioContext();
    if (ctx.state !== 'running') {
      void ctx.resume();
    }
  } catch {
    /* AudioContext unavailable; playback is simply skipped */
  }
};

interface DeckSlot {
  source: AudioBufferSourceNode;
  gain: GainNode;
  startOffset: number;
}

interface DeckGraph {
  ctx: AudioContext;
  masterGain: GainNode;
}

class DefenseBackingDeck {
  private graph: DeckGraph | null = null;
  private slotA: DeckSlot | null = null;
  private slotB: DeckSlot | null = null;
  private activeIsA = true;
  private transportStart = 0;
  private barSec = 2;
  private beatsPerBar = 4;
  private pendingBarSec: number | null = null;
  private pendingPlayback: DefensePhraseBackingPlayback | null = null;
  private pendingSwitchAt: number | null = null;
  private pendingTransportStart: number | null = null;
  private activePlayback: DefensePhraseBackingPlayback | null = null;
  private voiceInputDucking = false;
  private userVolume = 1;
  private readonly rawBufferByUrl = new Map<string, Promise<AudioBuffer>>();
  private readonly processedBufferBySource = new WeakMap<AudioBuffer, Map<string, Promise<AudioBuffer>>>();
  private readonly resolvedPlaybackByKey = new Map<string, DefensePhraseBackingPlayback>();
  private readonly bufferFactoryByUrl = new Map<string, (ctx: AudioContext) => AudioBuffer>();

  private playbackCacheKey(
    stage: DefenseStage,
    phrase: DefensePhrase,
    speedRatio: number,
  ): string {
    const safeRatio = Math.max(0.1, Math.min(8, speedRatio));
    return [
      stage.id,
      stage.audioRegistrationMode,
      stage.bpm,
      stage.beatsPerBar,
      stage.phraseBars,
      stage.audioLoopBars ?? '',
      phrase.id,
      phrase.audioUrl,
      phrase.loopStartMeasure ?? '',
      phrase.loopEndMeasure ?? '',
      safeRatio.toFixed(4),
    ].join('|');
  }

  private clearResolvedPlaybacksForUrl(url: string): void {
    const marker = `|${url}|`;
    for (const key of this.resolvedPlaybackByKey.keys()) {
      if (key.includes(marker)) {
        this.resolvedPlaybackByKey.delete(key);
      }
    }
  }

  private ensureGraph(): DeckGraph {
    if (this.graph) {
      return this.graph;
    }
    const ctx = getSharedAudioContext();
    const masterGain = ctx.createGain();
    masterGain.gain.value = this.userVolume * (this.voiceInputDucking ? VOICE_INPUT_BGM_DUCK : 1);
    masterGain.connect(ctx.destination);
    this.graph = { ctx, masterGain };
    return this.graph;
  }

  setTransportConfig(bpm: number, beatsPerBar: number): void {
    const nextBarSec = barSeconds(Math.max(1, bpm), Math.max(1, beatsPerBar));
    const graph = this.graph;
    if (graph && this.transportStart > 0) {
      this.transportStart = rebaseTransportStart(
        graph.ctx.currentTime,
        this.transportStart,
        this.barSec,
        nextBarSec,
      );
    }
    this.barSec = nextBarSec;
    this.beatsPerBar = Math.max(1, beatsPerBar);
  }

  private barSecFromPlayback(playback: DefensePhraseBackingPlayback): number {
    return barSecondsFromLoop(playback.loopStart, playback.loopEnd, playback.barCount);
  }

  setUserVolume(volume: number): void {
    this.userVolume = Math.max(0, Math.min(1, volume));
    this.applyMasterOutputGain();
  }

  setVoiceInputDucking(enabled: boolean): void {
    if (this.voiceInputDucking === enabled) {
      return;
    }
    this.voiceInputDucking = enabled;
    this.applyMasterOutputGain();
  }

  private applyMasterOutputGain(): void {
    const graph = this.graph;
    if (!graph) {
      return;
    }
    const duck = this.voiceInputDucking ? VOICE_INPUT_BGM_DUCK : 1;
    graph.masterGain.gain.value = this.userVolume * duck;
  }

  getCurrentTime(): number {
    return this.graph?.ctx.currentTime ?? 0;
  }

  getAudioContextState(): AudioContextState | null {
    return this.graph?.ctx.state ?? sharedAudioContext?.state ?? null;
  }

  isPaused(): boolean {
    return this.getAudioContextState() === 'suspended';
  }

  isPlaying(): boolean {
    return (this.slotA !== null || this.slotB !== null) && this.getAudioContextState() === 'running';
  }

  getOutputTime(): number {
    return this.graph ? defenseOutputTime(this.graph.ctx) : 0;
  }

  getElapsedFromTransportStart(): number | null {
    if (!this.graph || this.transportStart <= 0) {
      return null;
    }
    return defenseOutputTime(this.graph.ctx) - this.transportStart;
  }

  getBarSec(): number {
    return this.barSec;
  }

  /** Fractional beat position within the active phrase loop (0 … barCount * beatsPerBar). */
  getBeatInLoop(): number | null {
    const graph = this.graph;
    const playback = this.activePlayback;
    if (!graph || !playback || this.transportStart <= 0 || this.barSec <= 0) {
      return null;
    }
    const elapsed = defenseOutputTime(graph.ctx) - this.transportStart;
    if (elapsed < 0) return null;
    return elapsedSecToBeatInLoop(
      elapsed,
      playback.loopStart,
      playback.loopEnd,
      playback.startOffset,
      this.barSec,
      this.beatsPerBar,
    );
  }

  async preload(urls: readonly string[]): Promise<void> {
    const { ctx } = this.ensureGraph();
    const unique = [...new Set(urls.filter((url) => url.length > 0))];
    await Promise.allSettled(unique.map((url) => this.decodeRawUrl(ctx, url)));
  }

  registerBufferFactory(
    url: string,
    factory: (ctx: AudioContext) => AudioBuffer,
  ): void {
    this.bufferFactoryByUrl.set(url, factory);
    this.rawBufferByUrl.delete(url);
    this.clearResolvedPlaybacksForUrl(url);
  }

  unregisterBufferFactory(url: string): void {
    this.bufferFactoryByUrl.delete(url);
    this.rawBufferByUrl.delete(url);
    this.clearResolvedPlaybacksForUrl(url);
  }

  getCachedPhraseBacking(
    stage: DefenseStage,
    phrase: DefensePhrase,
    speedRatio: number,
  ): DefensePhraseBackingPlayback | null {
    return this.resolvedPlaybackByKey.get(this.playbackCacheKey(stage, phrase, speedRatio)) ?? null;
  }

  preparePhraseBacking(
    stage: DefenseStage,
    phrase: DefensePhrase,
    speedRatio: number,
  ): Promise<DefensePhraseBackingPlayback> {
    const cacheKey = this.playbackCacheKey(stage, phrase, speedRatio);
    const cached = this.resolvedPlaybackByKey.get(cacheKey);
    if (cached) {
      return Promise.resolve(cached);
    }
    const { ctx } = this.ensureGraph();
    return prepareDefensePhraseBackingPlayback(
      ctx,
      stage,
      phrase,
      speedRatio,
      (url) => this.decodeRawUrl(ctx, url),
      (buffer, ratio) => this.applyPlaybackRateInternal(buffer, ratio),
    ).then((playback) => {
      this.resolvedPlaybackByKey.set(cacheKey, playback);
      return playback;
    });
  }

  private decodeRawUrl(ctx: AudioContext, url: string): Promise<AudioBuffer> {
    let promise = this.rawBufferByUrl.get(url);
    if (!promise) {
      promise = (async () => {
        const factory = this.bufferFactoryByUrl.get(url);
        if (factory) {
          return factory(ctx);
        }
        try {
          const arrayBuffer = await fetchCachedFullAudioBuffer(url);
          return ctx.decodeAudioData(arrayBuffer.slice(0));
        } catch (error) {
          const prefix = 'https://jazzify-cdn.com/sozai/defense-call-response/';
          if (url.startsWith(prefix)) {
            try {
              const fileName = url.slice(prefix.length);
              const fallbackUrl = `${import.meta.env.BASE_URL}sozai/defense-call-response/${fileName}`;
              const arrayBuffer = await fetchCachedFullAudioBuffer(fallbackUrl);
              return await ctx.decodeAudioData(arrayBuffer.slice(0));
            } catch (fallbackError) {
              this.rawBufferByUrl.delete(url);
              throw fallbackError;
            }
          }
          this.rawBufferByUrl.delete(url);
          throw error;
        }
      })();
      this.rawBufferByUrl.set(url, promise);
    }
    return promise;
  }

  private applyPlaybackRateInternal(
    buffer: AudioBuffer,
    speedRatio: number,
  ): Promise<AudioBuffer> {
    const safeRatio = Math.max(0.1, Math.min(8, speedRatio));
    if (Math.abs(safeRatio - 1) < 0.0001) {
      return Promise.resolve(buffer);
    }
    const ratioKey = safeRatio.toFixed(4);
    let byRatio = this.processedBufferBySource.get(buffer);
    if (!byRatio) {
      byRatio = new Map<string, Promise<AudioBuffer>>();
      this.processedBufferBySource.set(buffer, byRatio);
    }
    let promise = byRatio.get(ratioKey);
    if (!promise) {
      promise = processOffline({
        input: buffer,
        processorUrl: soundtouchProcessorUrl,
        pitchSemitones: 0,
        playbackRate: safeRatio,
      });
      byRatio.set(ratioKey, promise);
    }
    return promise;
  }

  private createLoopingSlot(
    graph: DeckGraph,
    playback: DefensePhraseBackingPlayback,
  ): DeckSlot {
    const gain = graph.ctx.createGain();
    gain.connect(graph.masterGain);
    const source = graph.ctx.createBufferSource();
    source.buffer = playback.buffer;
    source.loop = true;
    const safeLoopEnd = Math.max(
      playback.loopStart + 1e-6,
      Math.min(playback.loopEnd, playback.buffer.duration),
    );
    source.loopStart = Math.max(0, Math.min(playback.loopStart, safeLoopEnd - 1e-6));
    source.loopEnd = safeLoopEnd;
    source.connect(gain);
    return { source, gain, startOffset: playback.startOffset };
  }

  start(playback: DefensePhraseBackingPlayback): void {
    const graph = this.ensureGraph();
    this.stopInternal(false);
    this.activeIsA = true;
    this.barSec = this.barSecFromPlayback(playback);
    this.pendingBarSec = null;
    this.pendingPlayback = null;
    this.pendingSwitchAt = null;
    this.pendingTransportStart = null;
    this.transportStart = graph.ctx.currentTime + START_LEAD_SEC;
    this.activePlayback = playback;

    const slot = this.createLoopingSlot(graph, playback);
    slot.gain.gain.value = 1;
    slot.source.start(this.transportStart, slot.startOffset);

    this.slotA = slot;
    this.slotB = null;
  }

  private pendingIncomingSlot(): DeckSlot | null {
    if (this.pendingSwitchAt === null) {
      return null;
    }
    return this.activeIsA ? this.slotB : this.slotA;
  }

  cancelPendingSwitch(): void {
    const graph = this.graph;
    const incoming = this.pendingIncomingSlot();
    if (incoming) {
      this.disposeSlot(incoming);
      if (this.activeIsA) {
        this.slotB = null;
      } else {
        this.slotA = null;
      }
    }
    const current = this.activeIsA ? this.slotA : this.slotB;
    if (graph && current && this.pendingSwitchAt !== null) {
      const now = graph.ctx.currentTime;
      try {
        current.gain.gain.cancelScheduledValues(now);
        current.gain.gain.setValueAtTime(1, now);
      } catch {
        /* ignore */
      }
    }
    this.pendingBarSec = null;
    this.pendingPlayback = null;
    this.pendingSwitchAt = null;
    this.pendingTransportStart = null;
  }

  /** 次の小節頭、または 1 拍以内のオーバーなら即時に切替を予約する。 */
  scheduleSwitch(
    nextPlayback: DefensePhraseBackingPlayback,
    options?: {
      readonly forceNextBar?: boolean;
      /** Set for call-and-response so a lead skip cannot replay the same phrase's call. */
      readonly callResponse?: {
        readonly cycleBars: number;
        readonly callBars: number;
      };
    },
  ): number {
    this.cancelPendingSwitch();
    const graph = this.ensureGraph();
    const now = graph.ctx.currentTime;
    const beatSec = this.barSec / Math.max(1, this.beatsPerBar);
    const callResponse = options?.callResponse;
    const plan = options?.forceNextBar
      ? (callResponse != null
        ? planDefenseCallResponsePhraseSwitch({
          now,
          transportStart: this.transportStart,
          barSec: this.barSec,
          cycleBars: callResponse.cycleBars,
          callBars: callResponse.callBars,
        })
        : planDefenseNextBarSwitch({
          now,
          transportStart: this.transportStart,
          barSec: this.barSec,
        }))
      : planDefenseSwitch({
        now,
        transportStart: this.transportStart,
        cutIntervalSec: this.barSec,
        beatSec,
      });
    const switchAt = plan.switchAt;

    const current = this.activeIsA ? this.slotA : this.slotB;
    if (!current) {
      return switchAt;
    }

    this.pendingPlayback = nextPlayback;
    this.pendingSwitchAt = switchAt;
    this.pendingTransportStart = plan.cutAt;

    const loopDur = Math.max(1e-6, nextPlayback.loopEnd - nextPlayback.loopStart);
    const overshootSec = plan.immediate ? Math.max(0, now - plan.cutAt) : 0;
    const startOffset = options?.forceNextBar
      ? nextPlayback.startOffset
      : nextPlayback.startOffset + (overshootSec % loopDur);

    const next = this.createLoopingSlot(graph, nextPlayback);
    next.gain.gain.setValueAtTime(0, switchAt);
    next.gain.gain.linearRampToValueAtTime(1, switchAt + FADE_IN_SEC);
    next.source.start(switchAt, startOffset);

    current.gain.gain.setValueAtTime(1, switchAt - FADE_OUT_LEAD_SEC);
    current.gain.gain.linearRampToValueAtTime(0, switchAt);
    try {
      current.source.stop(switchAt + STOP_AFTER_FADE_SEC);
    } catch {
      /* already stopped */
    }

    if (this.activeIsA) {
      this.slotB = next;
    } else {
      this.slotA = next;
    }
    this.pendingBarSec = this.barSecFromPlayback(nextPlayback);

    return switchAt;
  }

  /** 切替時刻を過ぎた後に呼ぶ。旧デッキを解放して新デッキをアクティブにする。 */
  commitSwitch(): void {
    if (this.pendingBarSec !== null) {
      this.barSec = this.pendingBarSec;
      this.pendingBarSec = null;
    }
    if (this.pendingTransportStart !== null) {
      this.transportStart = this.pendingTransportStart;
      this.pendingTransportStart = null;
    }
    this.pendingSwitchAt = null;
    if (this.pendingPlayback !== null) {
      this.activePlayback = this.pendingPlayback;
      this.pendingPlayback = null;
    }
    this.activeIsA = !this.activeIsA;
    const inactive = this.activeIsA ? this.slotB : this.slotA;
    if (inactive) {
      this.disposeSlot(inactive);
    }
    if (this.activeIsA) {
      this.slotB = null;
    } else {
      this.slotA = null;
    }
  }

  clearTransportForRestart(): void {
    this.stopInternal(false);
    this.transportStart = 0;
  }

  pause(): void {
    const ctx = this.graph?.ctx;
    if (ctx && ctx.state === 'running') {
      void ctx.suspend();
    }
  }

  resume(): void {
    const ctx = this.graph?.ctx ?? sharedAudioContext;
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  }

  /** Resumes a suspended context and returns the audio clock used for transport scheduling. */
  async ensureContextRunning(): Promise<number> {
    const graph = this.ensureGraph();
    const { ctx } = graph;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    return ctx.currentTime;
  }

  stop(): void {
    this.stopInternal(true);
    const ctx = this.graph?.ctx ?? sharedAudioContext;
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  }

  private disposeSlot(slot: DeckSlot): void {
    try {
      slot.source.stop();
    } catch {
      /* already stopped */
    }
    slot.source.disconnect();
    slot.gain.disconnect();
  }

  private stopInternal(clearBuffers: boolean): void {
    if (this.slotA) this.disposeSlot(this.slotA);
    if (this.slotB) this.disposeSlot(this.slotB);
    this.slotA = null;
    this.slotB = null;
    this.pendingBarSec = null;
    this.pendingPlayback = null;
    this.pendingSwitchAt = null;
    this.pendingTransportStart = null;
    this.activePlayback = null;
    if (clearBuffers) {
      this.rawBufferByUrl.clear();
    }
  }
}

export const defenseBackingDeck = new DefenseBackingDeck();
