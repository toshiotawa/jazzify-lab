import React from 'react';
import { useLandingCopy } from '@/components/landing/useLandingCopy';

const scrollToPricing = (event: React.MouseEvent<HTMLAnchorElement>): void => {
  event.preventDefault();
  document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

export const LpCampaignBanner: React.FC = () => {
  const { copy } = useLandingCopy();
  const campaign = copy.campaign;
  if (campaign === null) return null;

  return (
    <section
      aria-label={campaign.eyebrow}
      className="pt-4 sm:pt-6 pb-2"
      style={{ background: 'var(--lp-bg)' }}
    >
      <div className="lp-container">
        <div
          className="lp-card px-6 py-5 sm:px-8 sm:py-6 max-w-4xl mx-auto text-center"
          data-animate="from-behind"
          style={{
            border: '2px solid var(--lp-gold)',
            background: 'var(--lp-gold-tint)',
          }}
        >
          <p className="lp-eyebrow mb-2">{campaign.eyebrow}</p>
          <h2 className="lp-display text-xl sm:text-2xl mb-2">{campaign.title}</h2>
          <p className="lp-section-lead mb-4" style={{ color: 'var(--lp-ink-muted)' }}>
            {campaign.body}
          </p>
          <a
            href="#pricing"
            className="lp-btn-gold px-6 py-3 text-sm inline-block"
            onClick={scrollToPricing}
          >
            {campaign.cta}
          </a>
        </div>
      </div>
    </section>
  );
};
