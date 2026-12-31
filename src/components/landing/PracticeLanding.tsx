import React, { Suspense, lazy, useState } from 'react';
import { Link } from 'react-router-dom';
import { LpAppStoreButton } from '@/components/landing/LpAppStoreButton';
import { LpLanguageSwitcher } from '@/components/landing/LpLanguageSwitcher';
import { LpLocaleSuggestionBanner } from '@/components/landing/LpLocaleSuggestionBanner';
import { lickDemoForCategory, type LickDemo } from '@/components/landing/lickDemos';
import { practiceCopy } from '@/components/landing/copy/practice';
import { unlockLickDemoAudioContext } from '@/utils/lickDemoAudioContext';
import { useTranslation } from '@/i18n/useTranslation';
import { HELP_IOS_MIDI_PATH, HELP_MIDI_KEYBOARD_CHOICE_PATH } from '@/components/landing/landingLinks';
import type { LandingCopy } from '@/components/landing/landingCopy';
import PublicPageHelmet from '@/components/seo/PublicPageHelmet';

const categories: readonly [string, number][] = [
  ['Major 7th', 16], ['II-V-I', 15], ['Tonic Major', 15], ['Minor II-V-I', 16],
  ['Minor 7th (Dorian)', 16], ['Im6', 16], ['m7(b5)', 16], ['V7(alt)', 16],
  ['V7(mixo)', 16], ['7(H/W Dim)', 16], ['Short II-V-I', 16], ['IV - IVm - I', 15],
  ['1625 (4 bars)', 15], ['2536 (4 bars)', 15],
  ['V7 to major (2 beats)', 24], ['V7 to minor (2 beats)', 15],
  ['V7 to major (1 bar)', 23], ['V7 to minor (1 bar)', 22],
  ['2536 (H/W Dim, 4 bars)', 15], ['II-V (H/W Dim)', 15],
];
const lickCount = categories.reduce((sum, [, count]) => sum + count, 0);
const LazyLickDemoModal = lazy(() => import('@/components/landing/LickDemoModal'));
const keys = 12;
// Row order matches the 3 × 3 illustration in instrument-examples.webp.
const illustratedInstruments = [
  'flute', 'electric_bass', 'acoustic', 'clarinet_bb', 'bass_clarinet_bb',
  'trombone', 'french_horn_f', 'oboe', 'violin',
];
const otherInstruments = [
  'piano', 'guitar', 'double_bass', 'ukulele', 'cello', 'soprano_sax', 'alto_sax',
  'tenor_sax', 'baritone_sax', 'bassoon', 'trumpet_bb', 'euphonium', 'tuba',
];

type PracticeLocale = keyof typeof practiceCopy;

const Disclosure: React.FC<React.PropsWithChildren<{ label: React.ReactNode; id: string }>> = ({ label, id, children }) => (
  <details id={id} className="group border-t border-white/15">
    <summary className="flex cursor-pointer list-none items-center justify-between py-3 font-semibold hover:text-[#60d5c1] [&::-webkit-details-marker]:hidden">
      {label}
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" className="text-[#60d5c1] group-open:rotate-180">
        <path d="M4 7l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </summary>
    {children}
  </details>
);

export const PracticeLanding: React.FC<{ copy: LandingCopy; locale: PracticeLocale }> = ({ copy, locale }) => {
  const { shell } = practiceCopy[locale];
  const { t } = useTranslation(locale, 'game');
  const variations = shell.variants.replace('{n}', (lickCount * keys).toLocaleString(locale));
  const [activeDemo, setActiveDemo] = useState<LickDemo | null>(null);
  return (
    <div className="lp-practice h-dvh overflow-y-auto bg-[#111827] font-sans text-white">
      <PublicPageHelmet {...copy.seo} htmlLang={locale} />
      <LpLocaleSuggestionBanner currentLocale={locale} />
      <div className="mx-auto max-w-[1180px] px-5 sm:px-8">
        <header className="flex items-center justify-between border-b border-white/15 py-3 sm:py-4">
          <div className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" className="text-[#60d5c1]">
              <path d="M2 7h10M2 12h10M2 17h10" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M16 4l10-3v7l-7 2v10a5 4.5 -18 1 1 -3 -4.2Z" fill="currentColor" />
            </svg>
            Jazzify
          </div>
          <LpLanguageSwitcher currentLocale={locale} variant="header" />
        </header>

        <main>
          <section className="grid items-center gap-y-4 py-5 text-center md:grid-cols-[43%_57%] md:py-9 md:text-left">
            <div className="md:pr-5">
              <h1 className="lp-practice-title font-bold">
                {copy.hero.titleLines.map((line) => <span key={line} className="block last:text-[#60d5c1]">{line}</span>)}
              </h1>
              <p className="mx-auto mt-3 max-w-[23rem] text-base text-slate-300 md:mx-0">
                {copy.hero.subtitle[0]}
              </p>
            </div>
            <picture className="mx-auto w-full max-w-[640px] md:col-start-2 md:row-span-2 md:!row-start-1">
              <source srcSet="/newLP/hero-poster-640.webp?v=battle" media="(max-width: 767px)" />
              <img
                src="/newLP/hero-poster.webp?v=battle"
                alt={copy.hero.videoAlt}
                width={1280}
                height={720}
                className="block h-auto w-full rounded-xl ring-1 ring-white/20"
              />
            </picture>
            <div className="md:col-start-1 md:row-start-2">
              <LpAppStoreButton label={copy.hero.appStoreCta} ariaLabel={copy.footer.appStoreAria} size="md" className="lp-store-primary" />
            </div>
          </section>

          <Disclosure id="instruments" label={
            <span className="flex min-w-0 flex-1 items-center justify-between gap-2 pr-3">
              <span>{shell.instruments}</span>
              <img src="/newLP/instruments.webp" alt={shell.artAlt} width={1080} height={360}
                className="w-[44%] max-w-[15rem] rounded-lg" />
            </span>
          }>
            <p className="mb-2 font-semibold text-[#60d5c1]">{shell.mic}</p>
            <ul className="mx-auto mb-5 grid max-w-3xl grid-cols-3 gap-2 text-center text-xs text-slate-200 sm:text-sm">
              {illustratedInstruments.map((id, index) => (
                <li key={id}>
                  <span
                    aria-hidden="true"
                    className="lp-instrument-example mb-1 block rounded-lg"
                    style={{ backgroundPosition: `${(index % 3) * 50}% ${Math.floor(index / 3) * 50}%` }}
                  />
                  {id === 'acoustic' ? shell.acoustic : t('instrument.' + id)}
                </li>
              ))}
            </ul>
            <ul className="mb-4 grid grid-cols-2 gap-2 text-sm text-slate-200 sm:grid-cols-3 lg:grid-cols-4">
              {otherInstruments.map((id) => <li key={id}>{t('instrument.' + id)}</li>)}
              <li>{shell.voice}</li>
            </ul>
            <p className="font-semibold text-[#60d5c1]">{shell.midi}</p>
            <div className="mb-4 mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm underline">
              <Link to={HELP_IOS_MIDI_PATH}>{shell.iosMidi}</Link>
              <Link to={HELP_MIDI_KEYBOARD_CHOICE_PATH}>{shell.midiChoice}</Link>
            </div>
          </Disclosure>
          <section id="library" className="border-t border-white/15 py-3">
            <div className="mb-3 flex flex-col sm:flex-row sm:items-baseline sm:gap-3">
              <h2 className="font-semibold">{variations}</h2>
              <p className="text-sm text-slate-300">{shell.breakdown}</p>
            </div>
            <p className="mb-3 text-sm text-slate-300">{shell.categories}</p>
            <dl className="mb-5 grid gap-x-12 text-sm md:grid-cols-2">
              {categories.map(([name, count]) => {
                const demo = lickDemoForCategory(name);
                return (
                  <div className="flex items-center justify-between gap-3 border-t border-white/10 py-2" key={name}>
                    <dt>{name}</dt>
                    <dd className="flex items-center gap-3">
                      <span className="tabular-nums text-[#60d5c1]">{count}</span>
                      {demo && (
                        <button
                          type="button"
                          className="grid h-9 w-9 place-items-center rounded-full bg-[#18333e] text-[#60d5c1]"
                          aria-label={`${shell.play} ${name}`}
                          onClick={() => {
                            unlockLickDemoAudioContext();
                            setActiveDemo(demo);
                          }}
                        >
                          <span aria-hidden="true">▶</span>
                        </button>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
          <Disclosure id="faq" label={copy.faq.heading}>
            <dl className="mb-5 max-w-3xl space-y-4">
              {copy.faq.items.map(({ question, answer, inlineLink }) => (
                <div key={question}>
                  <dt className="font-semibold">{question}</dt>
                  <dd className="mt-1 text-sm leading-relaxed text-slate-300">
                    {answer.join(' ')}
                    {inlineLink && <Link className="ml-1 text-[#60d5c1] underline" to={inlineLink.to}>{inlineLink.label}</Link>}
                  </dd>
                </div>
              ))}
            </dl>
          </Disclosure>
        </main>
        <footer className="flex flex-col items-center justify-between gap-3 border-t border-white/15 py-3 text-sm text-slate-300 md:flex-row">
          <nav aria-label="Web app" className="flex items-center shrink-0 gap-2 md:order-last">
            <Link className="rounded-lg border border-white/20 px-4 py-2 hover:bg-white/10" to="/login">{copy.header.login}</Link>
            <Link className="rounded-lg border border-white/20 px-4 py-2 hover:bg-white/10" to="/signup">{copy.header.signup}</Link>
          </nav>
          <nav aria-label={shell.footerAria} className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs [&_a:hover]:underline">
            <a href="/blog/">{shell.blog}</a>
            <Link to="/contact">{copy.footer.contactLink}</Link>
            <Link to="/terms">{shell.terms}</Link>
            <Link to="/privacy">{shell.privacy}</Link>
            <Link to="/legal/tokushoho">{shell.legal}</Link>
          </nav>
        </footer>
      </div>
      {activeDemo && (
        <Suspense fallback={null}>
          <LazyLickDemoModal
            demo={activeDemo}
            locale={locale}
            labels={{
              close: shell.close,
              retry: shell.retry,
              loading: shell.loading,
              error: shell.error,
              demoNote: shell.demoNote,
            }}
            onClose={() => setActiveDemo(null)}
          />
        </Suspense>
      )}
    </div>
  );
};
