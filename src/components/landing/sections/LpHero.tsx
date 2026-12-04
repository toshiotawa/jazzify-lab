import React from 'react';
import { Link } from 'react-router-dom';
import { getLandingCopy } from '@/components/landing/landingCopy';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';

export const LpHero: React.FC = () => {
  const english = shouldUseEnglishCopy();
  const copy = getLandingCopy(english);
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
          <div className="mt-8"><Link to="/coaching" className="lp-btn-gold px-8 py-4 text-lg">{copy.hero.signupCta}</Link></div>
          <p className="lp-note mt-4" style={{ color: 'var(--lp-ink-muted)' }}>{copy.hero.note}</p>
        </div>
        <div className="md:col-span-6 lg:col-span-7">
          <div className="lp-shot-stage" data-animate="from-behind">
            <div className="lp-shot lp-hero-media"><img src={english ? '/coaching-examples/plan-en.webp' : '/coaching-examples/plan-ja.webp'} alt={copy.hero.videoAlt} loading="eager" decoding="async" fetchPriority="high" className="w-full h-auto block" /></div>
          </div>
        </div>
      </div>
    </section>
  );
};
