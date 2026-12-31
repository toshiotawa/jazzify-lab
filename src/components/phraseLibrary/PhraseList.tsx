import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, Ear, LockKeyhole, Music2, Play, Square, X } from 'lucide-react';
import { fetchCachedFullAudioBuffer } from '@/utils/audioFetchCache';
import { toCdnProxyUrl } from '@/utils/cdnProxy';
import { unlockEarTrainingPhraseAudioContext } from '@/utils/earTrainingChordVoicingPhrasePlayer';
import { osmdBattlePhraseXml } from '@/utils/earTrainingChordOsmd';
import { fetchEarTrainingMusicXml } from '@/utils/prefetchEarTrainingLobbyAssets';
import { useTranslation } from '@/i18n/useTranslation';
import type { AppLocale } from '@/i18n/locales';
import { useGameStore } from '@/stores/gameStore';
import { NotationInstrumentSelect } from '@/components/settings/NotationInstrumentSelect';
import {
  clampNotationOctaveShift,
  NOTATION_OCTAVE_SHIFT_MAX,
  NOTATION_OCTAVE_SHIFT_MIN,
} from '@/utils/notationInstrument';
import { trackEvent } from '@/utils/analytics/ga';
import { categoryTitle, loadCategories, loadCategory, loadMaterial, type LibraryCategory } from './material';
import { isPaidLibraryPhrase, libraryPhraseInfo, type PhraseId } from './practice';

const Score = lazy(() => import('@/components/earTraining/EarTrainingChordOSMDScore'));
const action = 'grid h-12 w-12 place-items-center rounded-full bg-slate-800 text-teal-200 hover:bg-slate-700';
type Preview = { id: PhraseId; kind: 'audio' | 'score' };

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
  const [preview, setPreview] = useState<Preview | null>(null);
  const [score, setScore] = useState<{ xml: string; duration: number } | null>(null);
  const [failure, setFailure] = useState<Preview | null>(null);
  const request = useRef<AbortController | null>(null);
  const audio = useRef<AudioBufferSourceNode | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const cancel = useCallback(() => {
    request.current?.abort();
    audio.current?.stop();
    audio.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);
  const close = useCallback(() => {
    cancel();
    setPreview(null);
    setScore(null);
  }, [cancel]);
  const showScore = preview?.kind === 'score';
  useEffect(() => {
    if (showScore) dialog.current?.showModal();
  }, [showScore]);

  const start = async (choice: Preview) => {
    close();
    setFailure(null);
    if (choice.id === preview?.id && choice.kind === preview.kind) return;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setPreview(choice);
    try {
      const ctx = choice.kind === 'audio' ? unlockEarTrainingPhraseAudioContext() : null;
      const material = await loadMaterial(choice.id, 160, 'preview', signal);
      if (signal.aborted) return;
      if (typeof material === 'string') throw new Error();
      const phrase = material.phrases[0];
      if (choice.kind === 'score') {
        const xml = await fetchEarTrainingMusicXml(phrase.music_xml_url ?? '');
        if (!xml) throw new Error();
        if (!signal.aborted) setScore({ xml: osmdBattlePhraseXml(xml), duration: 60 * material.stage.beats_per_measure / 160 });
        return;
      }
      if (!ctx) throw new Error();
      const bytes = await fetchCachedFullAudioBuffer(toCdnProxyUrl(phrase.audio_url));
      if (signal.aborted) return;
      const buffer = await ctx.decodeAudioData(bytes.slice(0));
      if (signal.aborted) return;
      const source = ctx.createBufferSource();
      audio.current = source;
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.onended = () => {
        if (!signal.aborted) {
          audio.current = null;
          setPreview(null);
        }
      };
      source.start(0, 0, phrase.loop_duration_sec / 2);
    } catch {
      if (signal.aborted) return;
      close();
      setFailure(choice);
    }
  };

  const rendered = useCallback((_index: number, _xml: string, state: string) => {
    if (state === 'error') {
      setFailure(preview);
      close();
    }
  }, [close, preview]);

  const headingFor = (category: LibraryCategory) =>
    category.id === '05-major-7th' ? t('library.category') : categoryTitle(category, locale);
  const renderEntry = (id: PhraseId) => {
          const playing = preview?.kind === 'audio' && preview.id === id;
          const dim = isPaidLibraryPhrase(id) && locked;
          return <div key={id} className="flex items-center gap-2 border-t border-slate-700 px-3 py-4 sm:px-5">
            <Link className={`flex min-h-12 flex-1 items-center gap-2 font-semibold hover:text-teal-200 ${dim ? 'text-slate-400' : ''}`}
              to={`/main/play/phrases/${id}?lang=${locale}`} onClick={() => {
                cancel();
                trackEvent('library_phrase_select', { phrase: id });
              }}>
              {Number(libraryPhraseInfo(id).number)} {dim ? <LockKeyhole size={15} /> : <ChevronRight size={16} />}
            </Link>
            <Link className={action} aria-label={`${t('library.practice')} · ${Number(libraryPhraseInfo(id).number)}`}
              to={`/main/play/phrases/${id}?lang=${locale}`} onClick={() => {
                cancel();
                trackEvent('library_phrase_select', { phrase: id });
              }}>
              <Play size={20} fill="currentColor" />
            </Link>
            <button className={action} aria-label={`${t(playing ? 'library.stop' : 'library.listen')} · ${Number(libraryPhraseInfo(id).number)}`}
              onClick={() => void start({ id, kind: 'audio' })}>
              {playing ? <Square size={16} fill="currentColor" /> : <Ear size={20} />}
            </button>
            <button className={action} aria-label={`${t('library.score')} · ${Number(libraryPhraseInfo(id).number)}`}
              onClick={() => void start({ id, kind: 'score' })}><Music2 size={20} /></button>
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
      <nav className="sticky top-0 flex max-h-[calc(100dvh-8rem)] w-6 shrink-0 flex-col overflow-y-auto scrollbar-hidden"
        aria-label={t('library.plan')}>
        {categories.map((category, index) =>
          <button key={category.id} aria-label={headingFor(category)} title={headingFor(category)}
            className="min-h-8 w-6 shrink-0 font-bold text-teal-200"
            onClick={() => {
              setOpen(previous => new Set(previous).add(category.id));
              document.getElementById('phrase-category-' + category.id)?.scrollIntoView({ block: 'start' });
            }}>{index + 1}</button>)}
      </nav>
    </div>}
    {failure && <button className="mt-4 rounded-lg border border-amber-300 p-3 text-amber-200" onClick={() => void start(failure)}>
      {t('library.error')} · {t('library.retry')}
    </button>}
    {showScore && <dialog ref={dialog} onCancel={close} aria-label={t('library.score')}
      className="m-auto w-[94vw] max-w-5xl rounded-2xl bg-slate-900 p-4 text-white backdrop:bg-black/75 scrollbar-hidden">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <strong>{t('library.previewCaption', { id: libraryPhraseInfo(preview.id).number })}</strong>
        <Instrument locale={locale} octave />
        <button aria-label={t('library.close')} onClick={close} className={action}><X /></button>
      </div>
      <div className="relative h-[52dvh]">
        {score ? <Suspense fallback={t('library.loading')}>
          <Score musicXmlText={score.xml} activeMeasureNumber={1} measureDurationSec={score.duration}
            scrollActive={false} renderKeyValue={0} isEnglishCopy={locale !== 'ja'} locale={locale}
            manualScrollEnabled fillParent onRenderState={rendered} />
        </Suspense> : t('library.loading')}
      </div>
    </dialog>}
  </>;
}
