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
import { trackEvent } from '@/utils/analytics/ga';
import { loadMaterial } from './material';
import type { PhraseId } from './practice';

const Score = lazy(() => import('@/components/earTraining/EarTrainingChordOSMDScore'));
const ids: PhraseId[] = ['01', '02'];
const action = 'grid h-12 w-12 place-items-center rounded-full bg-slate-800 text-teal-200 hover:bg-slate-700';
type Preview = { id: PhraseId; kind: 'audio' | 'score' };

export function Instrument({ locale }: { locale: AppLocale }) {
  const value = useGameStore(state => state.settings.notationInstrumentId);
  const update = useGameStore(state => state.updateSettings);
  return <NotationInstrumentSelect value={value} locale={locale} isEnglishCopy={locale !== 'ja'}
    className="max-w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-white"
    onChange={notationInstrumentId => update({ notationInstrumentId })} />;
}

export function PhraseList({ locale, locked }: { locale: AppLocale; locked: boolean }) {
  const { t } = useTranslation(locale, 'game');
  const [open, setOpen] = useState(true);
  const heading = useRef<HTMLButtonElement>(null);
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

  return <>
    <div className="flex items-start gap-3">
      <section className="min-w-0 flex-1 rounded-2xl border border-slate-700 bg-slate-900">
        <button ref={heading} aria-expanded={open} onClick={() => setOpen(!open)}
          className="sticky top-0 flex w-full items-center justify-between rounded-2xl bg-slate-900 p-5 text-left text-xl font-semibold">
          {t('library.category')} <ChevronDown className={open ? '' : '-rotate-90'} />
        </button>
        {open && ids.map(id => {
          const playing = preview?.kind === 'audio' && preview.id === id;
          const dim = id === '02' && locked;
          return <div key={id} className="flex items-center gap-2 border-t border-slate-700 px-3 py-4 sm:px-5">
            <Link className={`flex min-h-12 flex-1 items-center gap-2 font-semibold hover:text-teal-200 ${dim ? 'text-slate-400' : ''}`}
              to={`/main/play/phrases/${id}?lang=${locale}`} onClick={() => {
                cancel();
                trackEvent('library_phrase_select', { phrase: id });
              }}>
              {Number(id)} {dim ? <LockKeyhole size={15} /> : <ChevronRight size={16} />}
            </Link>
            <Link className={action} aria-label={`${t('library.practice')} · ${Number(id)}`}
              to={`/main/play/phrases/${id}?lang=${locale}`} onClick={() => {
                cancel();
                trackEvent('library_phrase_select', { phrase: id });
              }}>
              <Play size={20} fill="currentColor" />
            </Link>
            <button className={action} aria-label={`${t(playing ? 'library.stop' : 'library.listen')} · ${Number(id)}`}
              onClick={() => void start({ id, kind: 'audio' })}>
              {playing ? <Square size={16} fill="currentColor" /> : <Ear size={20} />}
            </button>
            <button className={action} aria-label={`${t('library.score')} · ${Number(id)}`}
              onClick={() => void start({ id, kind: 'score' })}><Music2 size={20} /></button>
          </div>;
        })}
      </section>
      <button aria-label={t('library.category')} className="sticky top-0 min-h-12 w-6 shrink-0 font-bold text-teal-200"
        onClick={() => { setOpen(true); heading.current?.scrollIntoView({ block: 'start' }); }}>1</button>
    </div>
    {failure && <button className="mt-4 rounded-lg border border-amber-300 p-3 text-amber-200" onClick={() => void start(failure)}>
      {t('library.error')} · {t('library.retry')}
    </button>}
    {showScore && <dialog ref={dialog} onCancel={close} aria-label={t('library.score')}
      className="m-auto w-[94vw] max-w-5xl rounded-2xl bg-slate-900 p-4 text-white backdrop:bg-black/75 scrollbar-hidden">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <strong>{t('library.previewCaption', { id: preview.id })}</strong>
        <Instrument locale={locale} />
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
