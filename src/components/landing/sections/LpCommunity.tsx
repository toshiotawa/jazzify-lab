import React from 'react';
import { useLandingCopy } from '@/components/landing/useLandingCopy';
import { getLpDiscordCommunityShot } from '@/components/landing/landingAssets';

export const LpCommunity: React.FC = () => {
  const { copy, isEnglish } = useLandingCopy();
  const shot = getLpDiscordCommunityShot(isEnglish);
  const community = copy.community;

  return (
    <section
      id="community"
      className="py-20 sm:py-28 scroll-mt-20"
      style={{ background: 'var(--lp-bg)' }}
    >
      <div className="lp-container">
        <div className="text-center mb-4">
          <span className="lp-eyebrow" data-animate="from-behind">
            {community.eyebrow}
          </span>
        </div>
        <h2
          className="lp-display text-3xl sm:text-4xl text-center"
          data-animate="from-behind"
        >
          {community.heading}
        </h2>
        <p
          className="lp-section-lead text-center max-w-2xl mx-auto mt-4 mb-10"
          style={{ color: 'var(--lp-ink-muted)' }}
          data-animate="from-behind"
        >
          {community.lead}
        </p>

        <div
          className="grid lg:grid-cols-2 gap-8 lg:gap-12 max-w-5xl mx-auto items-center"
          data-animate="from-behind"
        >
          <div className="lp-shot overflow-hidden rounded-xl">
            <picture>
              <source media="(max-width: 640px)" srcSet={shot.mobileSrc} />
              <img
                src={shot.src}
                alt={community.imageAlt}
                width={shot.width}
                height={shot.height}
                loading="lazy"
                decoding="async"
                className="w-full h-auto block"
              />
            </picture>
          </div>

          <div>
            <div className="space-y-3 mb-6" style={{ color: 'var(--lp-ink-muted)' }}>
              {community.body.map((paragraph) => (
                <p key={paragraph} className="lp-card-body">
                  {paragraph}
                </p>
              ))}
            </div>
            {community.communities.length > 0 ? (
              <ul className="space-y-2 mb-6">
                {community.communities.map((name) => (
                  <li key={name} className="flex items-center gap-2 font-semibold">
                    <span aria-hidden="true" style={{ color: 'var(--lp-gold-deep)' }}>
                      ●
                    </span>
                    <span>{name}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            <a href="#pricing" className="lp-btn-gold px-8 py-3 text-sm inline-block">
              {community.cta}
            </a>
            <p
              className="mt-4 text-sm font-semibold"
              style={{ color: 'var(--lp-ink)' }}
            >
              {community.note}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
