import React from 'react';
import { Link } from 'react-router-dom';
import { LpAppStoreButton } from '@/components/landing/LpAppStoreButton';
import { LpLanguageSwitcher } from '@/components/landing/LpLanguageSwitcher';
import { LpLocaleSuggestionBanner } from '@/components/landing/LpLocaleSuggestionBanner';
import { LickPreviews } from '@/components/landing/LickPreviews';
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
const keys = 12;
const variations = (lickCount * keys).toLocaleString('en-US');

const Disclosure: React.FC<React.PropsWithChildren<{ label: React.ReactNode; id: string }>> = ({ label, id, children }) => (
  <details id={id} className="group border-t border-white/15">
    <summary className="flex cursor-pointer list-none items-center justify-between py-4 font-semibold hover:text-[#60d5c1] [&::-webkit-details-marker]:hidden">
      {label}
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" className="text-[#60d5c1] group-open:rotate-180">
        <path d="M4 7l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </summary>
    {children}
  </details>
);

export const EnglishLanding: React.FC<{ copy: LandingCopy }> = ({ copy }) => (
  <div className="lp-english h-dvh overflow-y-auto bg-[#111827] font-sans text-white">
    <PublicPageHelmet {...copy.seo} htmlLang="en" />
    <LpLocaleSuggestionBanner currentLocale="en" />
    <div className="mx-auto max-w-[1180px] px-5 sm:px-8">
      <header className="flex items-center justify-between border-b border-white/15 py-3 sm:py-4">
        <div className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" className="text-[#60d5c1]">
            <path d="M2 7h10M2 12h10M2 17h10" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M16 4l10-3v7l-7 2v10a5 4.5 -18 1 1 -3 -4.2Z" fill="currentColor" />
          </svg>
          Jazzify
        </div>
        <LpLanguageSwitcher currentLocale="en" variant="header" />
      </header>

      <main>
        <section className="grid items-center gap-y-5 py-6 text-center md:grid-cols-[43%_57%] md:py-[clamp(2.5rem,5vw,4rem)] md:text-left">
          <div className="md:pr-5">
            <h1 className="font-bold leading-[1.05] tracking-[-0.055em] text-[clamp(2.15rem,10.3vw,3.7rem)] md:text-[clamp(2.3rem,5.1vw,3.75rem)]">
              {copy.hero.titleLines.map((line) => <span key={line} className="block last:text-[#60d5c1]">{line}</span>)}
            </h1>
            <p className="mx-auto mt-4 max-w-[23rem] text-base leading-relaxed text-slate-300 md:mx-0 lg:text-lg">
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

        <LickPreviews />
        <Disclosure id="library" label={
          <span className="flex flex-col sm:flex-row sm:items-baseline sm:gap-3">
            <span>{variations} lick variations</span>
            <span className="text-sm font-normal text-slate-300">{lickCount} jazz licks × {keys} keys</span>
          </span>
        }>
          <p className="mb-3 text-sm text-slate-300">{categories.length} categories</p>
          <dl className="mb-5 grid gap-x-12 text-sm md:grid-cols-2">
            {categories.map(([name, count]) => (
              <div className="flex justify-between border-t border-white/10 py-2" key={name}>
                <dt>{name}</dt>
                <dd className="tabular-nums text-[#60d5c1]">{count}</dd>
              </div>
            ))}
          </dl>
        </Disclosure>
        <Disclosure id="faq" label={copy.footer.faqLink}>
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
      <footer className="flex flex-col items-center justify-between gap-4 border-t border-white/15 py-5 text-sm text-slate-300 md:flex-row">
        <nav aria-label="Web app" className="flex items-center gap-2 md:order-last">
          <Link className="rounded-lg border border-white/20 px-4 py-2 hover:bg-white/10" to="/login">{copy.header.login}</Link>
          <Link className="rounded-lg border border-white/20 px-4 py-2 hover:bg-white/10" to="/signup">{copy.header.signup}</Link>
        </nav>
        <nav aria-label="Footer links" className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs [&_a:hover]:underline">
          <a href="/blog/">Blog</a>
          <Link to="/contact">{copy.footer.contactLink}</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/legal/tokushoho">Legal</Link>
        </nav>
      </footer>
    </div>
  </div>
);
