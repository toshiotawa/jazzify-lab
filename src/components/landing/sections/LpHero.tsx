import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { LpAppStoreButton } from '@/components/landing/LpAppStoreButton';
import { useLandingCopy } from '@/components/landing/useLandingCopy';
import { useTranslation } from '@/i18n/useTranslation';

const HERO_ASSET_VERSION = 'battle';
const HERO_POSTER_SRC = `/newLP/hero-poster.webp?v=${HERO_ASSET_VERSION}`;
const HERO_POSTER_MOBILE_SRC = `/newLP/hero-poster-640.webp?v=${HERO_ASSET_VERSION}`;
const HERO_VIDEO_WEBM = `/newLP/hero.webm?v=${HERO_ASSET_VERSION}`;
const HERO_VIDEO_MP4 = `/newLP/hero.mp4?v=${HERO_ASSET_VERSION}`;

interface NetworkConnectionInfo {
  saveData?: boolean;
  effectiveType?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isNetworkConnectionInfo = (value: unknown): value is NetworkConnectionInfo => {
  if (!isRecord(value)) {
    return false;
  }
  if ('saveData' in value && typeof value.saveData !== 'boolean') {
    return false;
  }
  if ('effectiveType' in value && typeof value.effectiveType !== 'string') {
    return false;
  }
  return true;
};

const getNetworkConnection = (): NetworkConnectionInfo | undefined => {
  if (typeof navigator === 'undefined') {
    return undefined;
  }
  const raw: unknown = Reflect.get(navigator, 'connection');
  return isNetworkConnectionInfo(raw) ? raw : undefined;
};

const shouldDeferHeroVideo = (): boolean => {
  if (typeof window === 'undefined') {
    return true;
  }
  if (window.matchMedia('(max-width: 767px)').matches) {
    return true;
  }
  const connection = getNetworkConnection();
  if (connection?.saveData) {
    return true;
  }
  const effectiveType = connection?.effectiveType;
  if (effectiveType === 'slow-2g' || effectiveType === '2g' || effectiveType === '3g') {
    return true;
  }
  return false;
};

export const LpHero: React.FC = () => {
  const { copy, locale, inJapan, isTaxUnsupportedRegion } = useLandingCopy();
  const { t } = useTranslation(locale, 'common');
  const { t: tBilling } = useTranslation(locale, 'billing');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoActive, setVideoActive] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || shouldDeferHeroVideo()) return;

    let cancelled = false;
    let observer: IntersectionObserver | null = null;
    let idleId: number | null = null;
    let timeoutId: number | null = null;

    const injectSourcesAndPlay = (): void => {
      if (cancelled || video.querySelector('source')) return;

      const webm = document.createElement('source');
      webm.src = HERO_VIDEO_WEBM;
      webm.type = 'video/webm';
      const mp4 = document.createElement('source');
      mp4.src = HERO_VIDEO_MP4;
      mp4.type = 'video/mp4';
      video.appendChild(webm);
      video.appendChild(mp4);
      video.load();
      void video.play().then(() => {
        if (!cancelled) setVideoActive(true);
      }).catch(() => { /* autoplay policy */ });
    };

    const scheduleLoad = (): void => {
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(injectSourcesAndPlay, { timeout: 4000 });
        return;
      }
      timeoutId = window.setTimeout(injectSourcesAndPlay, 2000);
    };

    const startObserving = (): void => {
      if (cancelled) return;
      observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          scheduleLoad();
          observer?.disconnect();
        }
      }, { threshold: 0, rootMargin: '0px' });
      observer.observe(video);
    };

    if (document.readyState === 'complete') {
      startObserving();
    } else {
      window.addEventListener('load', startObserving, { once: true });
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      window.removeEventListener('load', startObserving);
      if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
    };
  }, []);

  return (
    <section className="lp-dark hero-bg pt-28 pb-20 sm:pt-36 sm:pb-28">
      <div className="lp-container grid md:grid-cols-12 gap-12 items-center">
        <div className="md:col-span-6 lg:col-span-5">
          <h1 className="lp-display-hero lp-hero-title" data-animate="from-behind">
            {copy.hero.titleLines.map((line) => <span key={line} className="block">{line}</span>)}
          </h1>
          <div className="lp-hero-description mt-6 space-y-2" style={{ color: 'var(--lp-ink-muted)' }}>
            {copy.hero.subtitle.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            {!inJapan || locale !== 'ja' ? (
              <>
                <a href={`/main/play/phrases/demo?lang=${locale}`} className="lp-btn-gold px-8 py-4 text-lg">{t('library.demo')}</a>
                <a href={`/main/play/phrases?lang=${locale}`} className="lp-btn-outline px-6 py-3.5 text-base">{t('library.title')}</a>
              </>
            ) : isTaxUnsupportedRegion ? (
              <>
                <LpAppStoreButton
                  label={copy.platforms.appStoreCta}
                  ariaLabel={copy.footer.appStoreAria}
                  size="md"
                  emphasis="primary"
                />
                <Link to="/signup" className="lp-btn-outline px-6 py-3.5 text-base">
                  {copy.hero.signupCta}
                </Link>
              </>
            ) : (
              <>
                <Link to="/signup" className="lp-btn-gold px-8 py-4 text-lg">{copy.hero.signupCta}</Link>
                <LpAppStoreButton
                  label={copy.platforms.appStoreCta}
                  ariaLabel={copy.footer.appStoreAria}
                  size="md"
                />
              </>
            )}
          </div>
          {isTaxUnsupportedRegion && (
            <p className="mt-3 text-xs leading-relaxed text-amber-200">
              {tBilling('regionBlock.unsupported_region_tax')}
            </p>
          )}
          <p className="lp-note mt-4" style={{ color: 'var(--lp-ink-muted)' }}>{copy.hero.note}</p>
        </div>
        <div className="md:col-span-6 lg:col-span-7">
          <div className="lp-shot-stage" data-animate="from-behind">
            <div className="lp-shot lp-hero-media">
              <picture>
                <source
                  srcSet={HERO_POSTER_MOBILE_SRC}
                  media="(max-width: 767px)"
                  type="image/webp"
                />
                <img
                  src={HERO_POSTER_SRC}
                  alt={copy.hero.videoAlt}
                  width={1280}
                  height={720}
                  loading="eager"
                  decoding="async"
                  fetchPriority="high"
                  className={`w-full h-auto block transition-opacity duration-300 ${videoActive ? 'opacity-0 absolute inset-0 pointer-events-none' : ''}`}
                />
              </picture>
              <video
                ref={videoRef}
                muted
                loop
                playsInline
                preload="none"
                poster={HERO_POSTER_SRC}
                className={`w-full h-auto block ${videoActive ? '' : 'opacity-0 absolute inset-0 pointer-events-none'}`}
                aria-label={copy.hero.videoAlt}
              />
            </div>
            {copy.hero.videoBadge ? (
              <span className="lp-shot-note absolute -bottom-3.5 left-5 sm:left-8">
                {copy.hero.videoBadge}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
};
