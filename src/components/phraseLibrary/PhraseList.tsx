import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, Ear, LockKeyhole, Music2, Play, Square, X } from 'lucide-react';
import { fetchCachedFullAudioBuffer } from '@/utils/audioFetchCache';
import { toCdnProxyUrl } from '@/utils/cdnProxy';
import { unlockEarTrainingPhraseAudioContext } from '@/utils/earTrainingChordVoicingPhrasePlayer';
import { libraryListenPlayScore } from './practice';
import { fetchEarTrainingMusicXml } from '@/utils/prefetchEarTrainingLobbyAssets';
import { useTranslation } from '@/i18n/useTranslation';
import type { AppLocale } from '@/i18n/locales';
import { useAuthStore } from '@/stores/authStore';
import { useGameStore } from '@/stores/gameStore';
import { NotationInstrumentSelect } from '@/components/settings/NotationInstrumentSelect';
import {
  clampNotationOctaveShift,
  NOTATION_OCTAVE_SHIFT_MAX,
  NOTATION_OCTAVE_SHIFT_MIN,
} from '@/utils/notationInstrument';
import { trackEvent } from '@/utils/analytics/ga';
import { categoryTitle, loadCategories, loadCategory, loadMaterial, type LibraryCategory } from './material';
import { categoryIndexAtOffset } from './indexRail';
import {
  isAllLibraryPhrase, isPaidLibraryPhrase, libraryListenLoopSec, libraryListenMeasureNumber,
  libraryListenTimelineSec, libraryPhraseInfo, type PhraseId,
} from './practice';
import { highScoreLabel, readLocalHighScore, syncRemoteHighScores } from './highScore';
import type { EarTrainingChordOSMDScoreHandle } from '@/components/earTraining/EarTrainingChordOSMDScore';
import { OSMD_SCROLL_LAYOUT_PRECISION } from '@/utils/earTrainingChordOsmdScoreScroll';

const Score = lazy(() => import('@/components/earTraining/EarTrainingChordOSMDScore'));
const action = 'grid h-12 w-12 place-items-center rounded-full bg-slate-800 text-teal-200 hover:bg-slate-700';
type ScorePreview = {
  xml: string;
  measureDurationSec: number;
  loopMeasures: number;
};

export function Instrument({ locale, octave = false }: { locale: AppLocale; octave?: boolean }) {
  const value = useGameStore(state => state.settings.notationInstrumentId);
  const shift = useGameStore(state => state.settings.notationOctaveShift);
  const update = useGameStore(state => state.updateSettings);
  const { t } = useTranslation(locale, 'settings');
  return <div className="space-y-3">
    <NotationInstrumentSelect value={value} locale={locale} isEnglishCopy={locale !== 'ja'}
      className="max-w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-white"
      onChange={notationInstrumentId => update({ notationInstrumentId })} />
    {octave && <label className="block">
      <div className="mb-1 flex items-center justify-between text-sm text-slate-200">
        <span>{t('notation.octaveShift')}</span>
        <span>{shift > 0 ? '+' : ''}{shift}{t('notation.octUnit')}</span>
      </div>
      <input type="range" min={NOTATION_OCTAVE_SHIFT_MIN} max={NOTATION_OCTAVE_SHIFT_MAX} step={1} value={shift}
        aria-label={t('notation.octaveShift')}
        onChange={event => update({ notationOctaveShift: clampNotationOctaveShift(Number(event.target.value)) })}
        className="range range-primary range-sm w-full" />
    </label>}
  </div>;
}

function PhraseChapter({ category, locale, open, onToggle, renderEntry }: {
  category: LibraryCategory;
  locale: AppLocale;
  open: boolean;
  onToggle: () => void;
  renderEntry: (id: PhraseId) => React.ReactNode;
}) {
  const { t } = useTranslation(locale, 'game');
  const [entries, setEntries] = useState<PhraseId[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const loaded = entries !== null;
  useEffect(() => {
    if (!open || loaded) return;
    const controller = new AbortController();
    setFailed(false);
    void loadCategory(category.id, controller.signal).then(items => {
      if (!controller.signal.aborted) setEntries(items.map(item => item.id));
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [attempt, category.id, loaded, open]);
  const title = category.id === '05-major-7th' ? t('library.category') : categoryTitle(category, locale);
  return <section id={'phrase-category-' + category.id}
    className="min-w-0 flex-1 rounded-2xl border border-slate-700 bg-slate-900"
    aria-label={title}>
    <button aria-expanded={open} onClick={onToggle}
      className="sticky top-0 z-10 flex w-full items-center justify-between rounded-2xl bg-slate-900 p-5 text-left text-xl font-semibold">
      {title} <ChevronDown className={open ? '' : '-rotate-90'} />
    </button>
    {open && (failed ? <div className="p-4">
      <p role="alert">{t('library.error')}</p>
      <button type="button" className="mt-2 min-h-11 text-teal-200" onClick={() => setAttempt(value => value + 1)}>
        {t('library.retry')}
      </button>
    </div> : entries === null ? <p role="status" className="p-4">{t('library.loading')}</p>
      : entries.map(renderEntry))}
  </section>;
}

export function PhraseList({ locale, locked }: { locale: AppLocale; locked: boolean }) {
  const { t } = useTranslation(locale, 'game');
  const session = useAuthStore(state => state.session);
  const [scoreTick, setScoreTick] = useState(0);
  const [open, setOpen] = useState<Set<string>>(() => new Set(['05-major-7th']));
  const [categories, setCategories] = useState<LibraryCategory[] | null>(null);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setCatalogFailed(false);
    void loadCategories(controller.signal).then(data => {
      if (!controller.signal.aborted) setCategories(data);
    }).catch(() => {
      if (!controller.signal.aborted) setCatalogFailed(true);
    });
    return () => controller.abort();
  }, [catalogAttempt]);
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    void syncRemoteHighScores().then(() => {
      if (!cancelled) setScoreTick(value => value + 1);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [session]);
  const [listeningId, setListeningId] = useState<PhraseId | null>(null);
  const [scoreId, setScoreId] = useState<PhraseId | null>(null);
  const [score, setScore] = useState<ScorePreview | null>(null);
  const [activeMeasure, setActiveMeasure] = useState(1);
  const [failure, setFailure] = useState<{ id: PhraseId; kind: 'audio' | 'score' } | null>(null);
  const listenRequest = useRef<AbortController | null>(null);
  const scoreRequest = useRef<AbortController | null>(null);
  const audio = useRef<AudioBufferSourceNode | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const startedAt = useRef(0);
  const loopSec = useRef(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const scoreHandle = useRef<EarTrainingChordOSMDScoreHandle>(null);
  const playheadRaf = useRef<number | null>(null);
  const scoreRef = useRef<ScorePreview | null>(null);
  scoreRef.current = score;

  const stopPlayhead = useCallback(() => {
    if (playheadRaf.current !== null) {
      cancelAnimationFrame(playheadRaf.current);
      playheadRaf.current = null;
    }
  }, []);
  const stopListen = useCallback(() => {
    listenRequest.current?.abort();
    listenRequest.current = null;
    audio.current?.stop();
    audio.current = null;
    audioCtx.current = null;
    loopSec.current = 0;
    setListeningId(null);
  }, []);
  const closeScore = useCallback(() => {
    scoreRequest.current?.abort();
    scoreRequest.current = null;
    stopPlayhead();
    setScoreId(null);
    setScore(null);
    setActiveMeasure(1);
  }, [stopPlayhead]);
  const cancel = useCallback(() => {
    stopListen();
    closeScore();
  }, [closeScore, stopListen]);
  useEffect(() => cancel, [cancel]);
  useEffect(() => {
    const stopIfHidden = () => {
      if (document.hidden) cancel();
    };
    document.addEventListener('visibilitychange', stopIfHidden);
    window.addEventListener('pagehide', cancel);
    return () => {
      document.removeEventListener('visibilitychange', stopIfHidden);
      window.removeEventListener('pagehide', cancel);
    };
  }, [cancel]);
  useEffect(() => {
    if (scoreId) dialog.current?.showModal();
  }, [scoreId]);

  const startListen = async (id: PhraseId) => {
    stopListen();
    setFailure(null);
    const controller = new AbortController();
    listenRequest.current = controller;
    const { signal } = controller;
    setListeningId(id);
    try {
      const ctx = unlockEarTrainingPhraseAudioContext();
      const material = await loadMaterial(id, 160, 'preview', signal);
      if (signal.aborted) return;
      if (!ctx || typeof material === 'string') throw new Error();
      const phrase = material.phrases[0];
      const bytes = await fetchCachedFullAudioBuffer(toCdnProxyUrl(phrase.audio_url));
      if (signal.aborted) return;
      const buffer = await ctx.decodeAudioData(bytes.slice(0));
      if (signal.aborted) return;
      const duration = Math.min(
        buffer.duration,
        libraryListenLoopSec(phrase.loop_duration_sec, material.stage.loop_measures, material.sectionMeasures),
      );
      if (!(duration > 0)) throw new Error();
      const source = ctx.createBufferSource();
      audio.current = source;
      audioCtx.current = ctx;
      loopSec.current = duration;
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = 0;
      source.loopEnd = duration;
      source.connect(ctx.destination);
      startedAt.current = ctx.currentTime;
      source.start(0);
    } catch {
      if (signal.aborted) return;
      stopListen();
      setFailure({ id, kind: 'audio' });
    }
  };

  const openScore = async (id: PhraseId) => {
    setFailure(null);
    if (listeningId !== id) void startListen(id);
    scoreRequest.current?.abort();
    const controller = new AbortController();
    scoreRequest.current = controller;
    const { signal } = controller;
    setScoreId(id);
    setScore(null);
    setActiveMeasure(1);
    try {
      const material = await loadMaterial(id, 160, 'preview', signal);
      if (signal.aborted) return;
      if (typeof material === 'string') throw new Error();
      const phrase = material.phrases[0];
      const xml = await fetchEarTrainingMusicXml(phrase.music_xml_url ?? '');
      if (!xml) throw new Error();
      if (!signal.aborted) {
        const playScore = libraryListenPlayScore(
          xml,
          material.stage.loop_measures,
          material.sectionMeasures,
        );
        setScore({
          xml: playScore.xml,
          measureDurationSec: 60 * material.stage.beats_per_measure / 160,
          loopMeasures: playScore.loopMeasures,
        });
      }
    } catch {
      if (signal.aborted) return;
      closeScore();
      setFailure({ id, kind: 'score' });
    }
  };

  const rendered = useCallback((_index: number, _xml: string, state: string) => {
    if (state === 'error' && scoreId) {
      setFailure({ id: scoreId, kind: 'score' });
      closeScore();
    }
  }, [closeScore, scoreId]);

  useEffect(() => {
    if (!scoreId || !score || listeningId !== scoreId) {
      stopPlayhead();
      return;
    }
    const tick = () => {
      const ctx = audioCtx.current;
      const currentScore = scoreRef.current;
      if (!ctx || !currentScore || loopSec.current <= 0) {
        playheadRaf.current = requestAnimationFrame(tick);
        return;
      }
      const timeline = libraryListenTimelineSec(ctx.currentTime - startedAt.current, loopSec.current);
      const measure = libraryListenMeasureNumber(
        timeline,
        currentScore.measureDurationSec,
        currentScore.loopMeasures,
      );
      setActiveMeasure(current => (current === measure ? current : measure));
      scoreHandle.current?.syncPlayhead({
        phraseTimelineSec: timeline,
        activeMeasureNumber: measure,
        animating: true,
      });
      playheadRaf.current = requestAnimationFrame(tick);
    };
    playheadRaf.current = requestAnimationFrame(tick);
    return stopPlayhead;
  }, [listeningId, score, scoreId, stopPlayhead]);

  const headingFor = (category: LibraryCategory) =>
    category.id === '05-major-7th' ? t('library.category') : categoryTitle(category, locale);
  const jumpToCategory = (categoryId: string) => {
    setOpen(previous => {
      if (previous.has(categoryId)) return previous;
      const next = new Set(previous);
      next.add(categoryId);
      return next;
    });
    document.getElementById('phrase-category-' + categoryId)?.scrollIntoView({ block: 'start' });
  };
  const jumpFromPointer = (event: React.PointerEvent<HTMLElement>) => {
    if (!categories?.length) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const category = categories[categoryIndexAtOffset(event.clientY - rect.top, rect.height, categories.length)];
    if (category) jumpToCategory(category.id);
  };
  const entryLabel = (id: PhraseId) =>
    isAllLibraryPhrase(id) ? 'All' : String(Number(libraryPhraseInfo(id).number));
  const renderEntry = (id: PhraseId) => {
          const label = entryLabel(id);
          const playing = listeningId === id;
          const dim = isPaidLibraryPhrase(id) && locked;
          const best = highScoreLabel(scoreTick >= 0 ? readLocalHighScore(id) : null);
          return <div key={id} className="flex items-center gap-2 border-t border-slate-700 px-3 py-4 sm:px-5">
            <Link className={`flex min-h-12 flex-1 items-center gap-2 font-semibold hover:text-teal-200 ${dim ? 'text-slate-400' : ''}`}
              to={`/main/play/phrases/${id}?lang=${locale}`} onClick={() => {
                cancel();
                trackEvent('library_phrase_select', { phrase: id });
              }}>
              <span className="min-w-0">
                <span className="flex items-center gap-2">{label} {dim ? <LockKeyhole size={15} /> : <ChevronRight size={16} />}</span>
                <span className="mt-1 block text-xs font-medium text-slate-400">
                  {t('library.highScore')} {best.score} · {t('library.rank')} {best.rank}
                </span>
              </span>
            </Link>
            <Link className={action} aria-label={`${t('library.practice')} · ${label}`}
              to={`/main/play/phrases/${id}?lang=${locale}`} onClick={() => {
                cancel();
                trackEvent('library_phrase_select', { phrase: id });
              }}>
              <Play size={20} fill="currentColor" />
            </Link>
            <button className={action} aria-label={`${t(playing ? 'library.stop' : 'library.listen')} · ${label}`}
              onClick={() => {
                if (playing) stopListen();
                else void startListen(id);
              }}>
              {playing ? <Square size={16} fill="currentColor" /> : <Ear size={20} />}
            </button>
            <button className={action} aria-label={`${t('library.score')} · ${label}`}
              onClick={() => void openScore(id)}><Music2 size={20} /></button>
          </div>;
  };

  return <>
    {catalogFailed ? <div role="alert">
      <p>{t('library.error')}</p>
      <button type="button" className="mt-2 min-h-11 text-teal-200"
        onClick={() => setCatalogAttempt(value => value + 1)}>{t('library.retry')}</button>
    </div> : categories === null ? <p role="status">{t('library.loading')}</p> :
    <div className="flex items-start gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {categories.map(category => <PhraseChapter key={category.id} category={category} locale={locale}
          open={open.has(category.id)} onToggle={() => setOpen(previous => {
            const next = new Set(previous);
            if (next.has(category.id)) next.delete(category.id);
            else next.add(category.id);
            return next;
          })} renderEntry={renderEntry} />)}
      </div>
      <nav className="sticky top-0 flex h-[calc(100dvh-8rem)] w-6 shrink-0 touch-none flex-col overflow-hidden"
        aria-label={t('library.plan')}
        onPointerDown={event => {
          event.currentTarget.setPointerCapture(event.pointerId);
          jumpFromPointer(event);
        }}
        onPointerMove={event => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) jumpFromPointer(event);
        }}>
        {categories.map((category, index) =>
          <button key={category.id} type="button" aria-label={headingFor(category)} title={headingFor(category)}
            className="min-h-0 w-6 flex-1 font-bold text-teal-200"
            onClick={() => jumpToCategory(category.id)}>{index + 1}</button>)}
      </nav>
    </div>}
    {failure && <button className="mt-4 rounded-lg border border-amber-300 p-3 text-amber-200" onClick={() => {
      if (failure.kind === 'audio') void startListen(failure.id);
      else void openScore(failure.id);
    }}>
      {t('library.error')} · {t('library.retry')}
    </button>}
    {scoreId && <dialog ref={dialog} onCancel={closeScore} aria-label={t('library.score')}
      className="m-auto w-[94vw] max-w-5xl rounded-2xl bg-slate-900 p-4 text-white backdrop:bg-black/75 scrollbar-hidden">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <strong>{isAllLibraryPhrase(scoreId) ? 'All' : t('library.previewCaption', { id: libraryPhraseInfo(scoreId).number })}</strong>
        <Instrument locale={locale} octave />
        <button className={action} aria-label={`${t(listeningId === scoreId ? 'library.stop' : 'library.listen')} · ${isAllLibraryPhrase(scoreId) ? 'All' : libraryPhraseInfo(scoreId).number}`}
          onClick={() => {
            if (listeningId === scoreId) stopListen();
            else void startListen(scoreId);
          }}>
          {listeningId === scoreId ? <Square size={16} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
        </button>
        <button aria-label={t('library.close')} onClick={closeScore} className={action}><X /></button>
      </div>
      <div className="relative h-[52dvh]">
        {score ? <Suspense fallback={t('library.loading')}>
          <Score ref={scoreHandle} musicXmlText={score.xml} activeMeasureNumber={activeMeasure}
            measureDurationSec={score.measureDurationSec} playheadAnimating={listeningId === scoreId}
            scrollActive renderKeyValue={0} isEnglishCopy={locale !== 'ja'} locale={locale}
            useImperativePlayhead manualScrollEnabled={listeningId !== scoreId}
            scrollLayout={OSMD_SCROLL_LAYOUT_PRECISION}
            fillParent onRenderState={rendered} />
        </Suspense> : t('library.loading')}
      </div>
    </dialog>}
  </>;
}
