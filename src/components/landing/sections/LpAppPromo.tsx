import React from 'react';
import { LpAppStoreButton } from '@/components/landing/LpAppStoreButton';
import { useLandingCopy } from '@/components/landing/useLandingCopy';
import { resolveCurrentLandingAppPromoKind } from '@/utils/landingAppPromo';

export const LpAppPromo: React.FC = () => {
  const { copy } = useLandingCopy();
  const kind = resolveCurrentLandingAppPromoKind();
  if (kind == null) {
    return null;
  }

  const heading = kind === 'ios' ? copy.appPromo.iosHeading : copy.appPromo.macHeading;
  const body = kind === 'ios' ? copy.appPromo.iosBody : copy.appPromo.macBody;

  return (
    <section
      aria-label={heading}
      className="py-12 sm:py-16"
      style={{ background: 'var(--lp-bg)' }}
    >
      <div className="lp-container">
        <div className="mx-auto max-w-2xl text-center" data-animate="from-behind">
          <h2 className="lp-display text-3xl sm:text-4xl mb-4">{heading}</h2>
          <p className="lp-section-lead mb-8" style={{ color: 'var(--lp-ink-muted)' }}>
            {body}
          </p>
          <LpAppStoreButton
            label={copy.appPromo.appStoreCta}
            ariaLabel={copy.appPromo.appStoreAria}
            size="md"
          />
        </div>
      </div>
    </section>
  );
};
