import React, { useEffect, useRef, useState } from 'react';
import { useLandingCopy } from '@/components/landing/useLandingCopy';
import { trackEvent } from '@/utils/analytics/ga';

const TRY_PLAY_POSTER_SRC = '/newLP/hero-poster.webp?v=battle';
const TRY_PLAY_POSTER_MOBILE_SRC = '/newLP/hero-poster-640.webp?v=battle';

export const LpTryPlay: React.FC = () => {
  const { copy } = useLandingCopy();
  const [open, setOpen] = useState(false);
  const startButtonRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  const openDemo = (): void => {
    trackEvent('lp_do_sol_demo_open', { embed_from: 'lp' });
    setOpen(true);
  };

  const closeDemo = (): void => {
    setOpen(false);
  };

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      startButtonRef.current?.focus();
    };
  }, [open]);

  return (
    <section
      aria-label={copy.tryPlay.heading}
      className="py-12 sm:py-16"
      style={{ background: 'var(--lp-bg)' }}
    >
      <div className="lp-container">
        <div className="text-center mb-4">
          <span className="lp-eyebrow" data-animate="from-behind">{copy.tryPlay.eyebrow}</span>
        </div>
        <h2
          className="lp-display text-3xl sm:text-4xl text-center mb-4"
          data-animate="from-behind"
        >
          {copy.tryPlay.heading}
        </h2>
        <p
          className="lp-section-lead max-w-2xl mx-auto text-center mb-8"
          style={{ color: 'var(--lp-ink-muted)' }}
          data-animate="text-up"
        >
          {copy.tryPlay.body}
        </p>
        <div className="max-w-3xl mx-auto" data-animate="from-behind">
          <img
            src={TRY_PLAY_POSTER_SRC}
            srcSet={`${TRY_PLAY_POSTER_MOBILE_SRC} 640w, ${TRY_PLAY_POSTER_SRC} 1280w`}
            sizes="(max-width: 768px) 100vw, 768px"
            alt={copy.tryPlay.imageAlt}
            width={1280}
            height={720}
            className="w-full rounded-2xl"
            loading="lazy"
          />
          <div className="mt-6 text-center">
            <button
              ref={startButtonRef}
              type="button"
              onClick={openDemo}
              className="lp-btn-gold px-8 py-3 text-sm"
            >
              {copy.tryPlay.start}
            </button>
          </div>
        </div>
      </div>

      {open ? (
        <div
          className="fixed inset-0 z-[80] flex flex-col bg-black"
          role="dialog"
          aria-modal="true"
          aria-label={copy.tryPlay.heading}
        >
          <div className="flex justify-end p-3">
            <button
              ref={closeButtonRef}
              type="button"
              onClick={closeDemo}
              className="rounded-lg bg-white/10 px-4 py-2 text-sm font-bold text-white"
            >
              {copy.tryPlay.close}
            </button>
          </div>
          <iframe
            title={copy.tryPlay.heading}
            src="/embed/do-sol?from=lp&cta=signup"
            allow="microphone; midi"
            className="min-h-0 w-full flex-1 border-0"
          />
        </div>
      ) : null}
    </section>
  );
};
