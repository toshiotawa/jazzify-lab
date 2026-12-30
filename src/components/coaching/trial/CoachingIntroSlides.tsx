import React, { useRef, useState } from 'react';
import { useTranslation } from '@/i18n/useTranslation';
import type { AppLocale } from '@/i18n/locales';
import { LpAppStoreButton } from '@/components/landing/LpAppStoreButton';

interface Props {
  locale: AppLocale;
  onStart: () => void;
}

const SLIDE_COUNT = 5;

const CoachingIntroSlides: React.FC<Props> = ({ locale, onStart }) => {
  const { t } = useTranslation(locale, 'coaching');
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [index, setIndex] = useState(0);

  const goTo = (next: number): void => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }
    const clamped = Math.max(0, Math.min(SLIDE_COUNT - 1, next));
    scroller.scrollTo({ left: clamped * scroller.clientWidth, behavior: 'smooth' });
    setIndex(clamped);
  };

  const handleScroll = (): void => {
    const scroller = scrollerRef.current;
    if (!scroller || scroller.clientWidth <= 0) {
      return;
    }
    const next = Math.round(scroller.scrollLeft / scroller.clientWidth);
    setIndex((prev) => (prev === next ? prev : next));
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="coaching-intro-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-violet-500/40 bg-slate-900 shadow-2xl">
        <div
          ref={scrollerRef}
          className="flex snap-x snap-mandatory overflow-x-auto scroll-smooth"
          onScroll={handleScroll}
        >
          <section className="w-full shrink-0 snap-center px-6 py-8 space-y-3">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-violet-300">
              {t('trial.introEyebrow')}
            </p>
            <h2 id="coaching-intro-title" className="text-2xl font-extrabold text-white">
              {t('trial.introTitle1')}
            </h2>
            <p className="text-sm leading-relaxed text-slate-200">{t('trial.introBody1')}</p>
          </section>
          <section className="w-full shrink-0 snap-center px-6 py-8 space-y-3">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-violet-300">
              {t('trial.introEyebrow')}
            </p>
            <h2 className="text-2xl font-extrabold text-white">{t('trial.introTitle2')}</h2>
            <p className="text-sm leading-relaxed text-slate-200">{t('trial.introBody2')}</p>
            <p className="text-sm leading-relaxed text-emerald-200">{t('trial.personalizedNote')}</p>
          </section>
          <section className="w-full shrink-0 snap-center px-6 py-8 space-y-3">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-violet-300">
              {t('trial.introEyebrow')}
            </p>
            <h2 className="text-2xl font-extrabold text-white">{t('trial.introTitle3')}</h2>
            <p className="text-sm leading-relaxed text-slate-200">{t('trial.introBody3')}</p>
          </section>
          <section className="w-full shrink-0 snap-center px-6 py-8 space-y-3">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-violet-300">
              {t('trial.introEyebrow')}
            </p>
            <h2 className="text-2xl font-extrabold text-white">{t('trial.introTitle4')}</h2>
            <p className="text-sm leading-relaxed text-slate-200">{t('trial.introBody4')}</p>
            <LpAppStoreButton
              label={t('trial.introAppStore')}
              ariaLabel={t('trial.introAppStoreAria')}
              size="md"
            />
          </section>
          <section className="w-full shrink-0 snap-center px-6 py-8 space-y-3">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-violet-300">
              {t('trial.introEyebrow')}
            </p>
            <h2 className="text-2xl font-extrabold text-white">{t('trial.introTitle5')}</h2>
            <p className="text-sm leading-relaxed text-slate-200">{t('trial.introBody5')}</p>
            <LpAppStoreButton
              label={t('trial.introAppStore')}
              ariaLabel={t('trial.introAppStoreAria')}
              size="md"
            />
          </section>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-slate-700 px-5 py-4">
          <div className="flex gap-1.5" aria-hidden>
            {Array.from({ length: SLIDE_COUNT }, (_, i) => (
              <span
                key={i}
                className={`h-2 w-2 rounded-full ${i === index ? 'bg-violet-300' : 'bg-slate-600'}`}
              />
            ))}
          </div>
          {index < SLIDE_COUNT - 1 ? (
            <button
              type="button"
              className="rounded-full bg-violet-600 px-4 py-2 text-sm font-bold text-white hover:bg-violet-500"
              onClick={() => goTo(index + 1)}
            >
              {t('trial.introNext')}
            </button>
          ) : (
            <button
              type="button"
              className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-500"
              onClick={onStart}
            >
              {t('trial.introStart')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default CoachingIntroSlides;
