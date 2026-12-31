import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { EarTrainingPhrase } from '@/types';
import { toCdnProxyUrl } from '@/utils/cdnProxy';
import { computeOsmdPhrasePreloadWindowIndices } from '@/utils/earTrainingChordOsmdScoreScroll';
import { resolveChordVoicingSelfPacedPhraseClockUrl } from '@/utils/earTrainingChordVoicingDrumLoop';
import type { EarTrainingChordVoicingPhrasePlayer } from '@/utils/earTrainingChordVoicingPhrasePlayer';
import { applyPracticeTransposeToMusicXml } from '@/utils/earTrainingPracticeTranspose';
import { osmdBattlePhraseXml } from '@/utils/earTrainingChordOsmd';
import { fetchEarTrainingMidi, fetchEarTrainingMusicXml } from '@/utils/prefetchEarTrainingLobbyAssets';

interface WindowOptions {
  phrases: readonly EarTrainingPhrase[];
  activeIndex: number;
  waitOnlyForActive?: boolean;
  transpose: number;
  speed: number;
  selfPaced: boolean;
  countIn: boolean;
  getPlayer: () => EarTrainingChordVoicingPhrasePlayer;
}

interface ScoreRequest {
  index: number;
  xml: string;
  resolve: (success: boolean) => void;
}

interface RenderState {
  xml: string;
  status: 'loading' | 'ready' | 'error';
}

export const useOsmdPhraseWindow = ({
  phrases, activeIndex, waitOnlyForActive = false, transpose, speed, selfPaced, countIn, getPlayer,
}: WindowOptions) => {
  const [attempt, setAttempt] = useState(0);
  const indices = useMemo(
    () => computeOsmdPhrasePreloadWindowIndices(activeIndex, phrases.length),
    [activeIndex, phrases.length],
  );
  const [scores, setScores] = useState<Map<number, string>>(new Map());
  const [renders, setRenders] = useState<Map<number, RenderState>>(new Map());
  const [assetState, setAssetState] = useState<'loading' | 'ready' | 'error'>('loading');
  const scoreCache = useRef(new Map<string, { source: string; base: string; offset: number; xml: string }>());
  const previousWindowIndices = useRef<readonly number[]>([]);
  const prepareScore = useCallback((url: string, source: string, offset: number) => {
    const cached = scoreCache.current.get(url);
    if (cached?.source === source && cached.offset === offset) return cached;
    const base = cached?.source === source ? cached.base : osmdBattlePhraseXml(source);
    const prepared = { source, base, offset, xml: applyPracticeTransposeToMusicXml(base, offset) };
    scoreCache.current.set(url, prepared);
    return prepared;
  }, []);
  const pending = useRef<ScoreRequest | null>(null);
  const [request, setRequest] = useState<ScoreRequest | null>(null);
  const pendingRendered = useRef<ScoreRequest | null>(null);
  const [renderedRequest, setRenderedRequest] = useState<ScoreRequest | null>(null);

  useEffect(() => {
    let cancelled = false;
    setAssetState('loading');
    const player = getPlayer();
    player.setPitchShiftSemitones(transpose);
    player.setPlaybackSpeedPercent(speed);
    const previousIndices = previousWindowIndices.current;
    previousWindowIndices.current = indices;
    const shouldDeferScoreCommit = (index: number): boolean => (
      previousIndices.length > 0
      && !previousIndices.includes(index)
      && index !== activeIndex
    );
    const waitForSwitchPaint = (): Promise<void> => new Promise(resolve => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve());
      });
    });
    const prepare = async (index: number): Promise<void> => {
      const phrase = phrases[index];
      const url = selfPaced
        ? resolveChordVoicingSelfPacedPhraseClockUrl(phrase.audio_url)
        : phrase.audio_url?.trim();
      if (!url) throw new Error('Missing phrase audio');
      const scoreUrl = phrase.music_xml_url?.trim() ?? '';
      const score = fetchEarTrainingMusicXml(scoreUrl).then(async text => {
        if (!text) throw new Error('Missing MusicXML');
        if (cancelled) return;
        const { xml } = prepareScore(scoreUrl, text, transpose);
        if (shouldDeferScoreCommit(index)) {
          await waitForSwitchPaint();
          if (cancelled) return;
        }
        setScores(previous => {
          if (previous.get(index) === xml) return previous;
          return new Map(previous).set(index, xml);
        });
      });
      await Promise.all([
        score,
        phrase.midi_url ? fetchEarTrainingMidi(phrase.midi_url) : null,
        player.prepare(toCdnProxyUrl(url)),
      ]);
    };
    void Promise.all([
      ...indices.map(index => {
        const loading = prepare(index);
        // A speculative failure must not block the current library response.
        if (!waitOnlyForActive || index === activeIndex) return loading;
        // Prefetch the next key, but do not treat a speculative miss as the current-key failure.
        void loading.catch(() => undefined);
        return undefined;
      }),
      countIn && !selfPaced ? player.prepareCountIn() : null,
    ]).then(() => {
      if (!cancelled) setAssetState('ready');
    }).catch(() => {
      if (!cancelled) setAssetState('error');
    });
    return () => { cancelled = true; };
  }, [activeIndex, attempt, countIn, getPlayer, indices, phrases, prepareScore, selfPaced, speed, transpose, waitOnlyForActive]);

  const onRenderState = useCallback((index: number, xml: string, status: RenderState['status']) => {
    setRenders(previous => {
      const next = new Map(previous);
      if (status === 'loading') next.delete(index);
      else next.set(index, { xml, status });
      return next;
    });
  }, []);

  // Resolve only after the intended slot has committed as active, even on a cache hit.
  const waitForScore = useCallback((index: number, xml: string) => new Promise<boolean>(resolve => {
    pending.current?.resolve(false);
    pending.current = { index, xml, resolve };
    setRequest(pending.current);
  }), []);

  // 連結予約用。次譜面が描画済みなら、表示中でなくても先へ進める。
  const waitForScoreRendered = useCallback((index: number, xml: string) => new Promise<boolean>(resolve => {
    pendingRendered.current?.resolve(false);
    pendingRendered.current = { index, xml, resolve };
    setRenderedRequest(pendingRendered.current);
  }), []);

  useLayoutEffect(() => {
    if (!request || request !== pending.current || request.index !== activeIndex) return;
    const rendered = renders.get(activeIndex);
    const matches = rendered?.xml === request.xml;
    if (!matches && assetState !== 'error') return;
    pending.current = null;
    request.resolve(matches && rendered?.status === 'ready');
  }, [activeIndex, assetState, renders, request]);

  useLayoutEffect(() => {
    if (!renderedRequest || renderedRequest !== pendingRendered.current) return;
    const rendered = renders.get(renderedRequest.index);
    const matches = rendered?.xml === renderedRequest.xml;
    if (!matches && assetState !== 'error' && rendered?.status !== 'error') return;
    pendingRendered.current = null;
    renderedRequest.resolve(matches && rendered?.status === 'ready');
  }, [assetState, renderedRequest, renders]);

  useLayoutEffect(() => () => {
    pending.current?.resolve(false);
    pending.current = null;
    pendingRendered.current?.resolve(false);
    pendingRendered.current = null;
  }, []);

  const retry = useCallback(() => {
    setAssetState('loading');
    setRenders(new Map());
    setScores(new Map());
    setAttempt(value => value + 1);
  }, []);
  const required = waitOnlyForActive ? [activeIndex] : indices;
  const failed = assetState === 'error' || required.some(index => renders.get(index)?.status === 'error');
  const ready = assetState === 'ready' && indices.length > 0 && required.every(index => {
    const rendered = renders.get(index);
    return rendered?.status === 'ready' && rendered.xml === scores.get(index);
  });
  return { indices, scores, ready, failed, retry, waitForScore, waitForScoreRendered, onRenderState, prepareScore };
};
