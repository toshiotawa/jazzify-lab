import React from 'react';
import { Link } from 'react-router-dom';
import { LpAppStoreButton } from '@/components/landing/LpAppStoreButton';
import { useLandingCopy } from '@/components/landing/useLandingCopy';

export const LpFinalCta: React.FC = () => {
  const { copy, inJapan, isTaxUnsupportedRegion } = useLandingCopy();

  return (
    <section className="lp-dark lp-cta-night py-24 sm:py-32">
      <div className="lp-container">
        <div className="lp-heading-tick lp-heading-tick--center" />
        <h2
          className="lp-display-hero text-3xl sm:text-4xl md:text-5xl text-center"
          style={{ color: 'var(--lp-ink)' }}
          data-animate="from-behind"
        >
          {copy.finalCta.heading}
        </h2>

        <div
          className="lp-section-lead max-w-2xl mx-auto text-center space-y-3 mt-8"
          style={{ color: 'var(--lp-ink-muted)' }}
        >
          {copy.finalCta.body.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>

        <div className="flex flex-wrap justify-center gap-4 mt-10">
          {isTaxUnsupportedRegion ? (
            <LpAppStoreButton
              label={copy.platforms.appStoreCta}
              ariaLabel={copy.footer.appStoreAria}
              size="md"
              emphasis="primary"
            />
          ) : (
            <>
              <Link to={inJapan ? '/coaching' : '/signup'} className="lp-btn-gold px-10 py-5 text-lg">
                {copy.finalCta.cta}
              </Link>
              <LpAppStoreButton
                label={copy.platforms.appStoreCta}
                ariaLabel={copy.footer.appStoreAria}
                size="md"
              />
            </>
          )}
        </div>

        <p
          className="lp-note mt-4 text-center"
          style={{ color: 'var(--lp-ink-muted)' }}
        >
          {copy.finalCta.note}
        </p>
      </div>
    </section>
  );
};
