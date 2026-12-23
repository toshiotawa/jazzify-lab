import React, { useEffect, useRef } from 'react';
import { useLandingCopy } from '@/components/landing/useLandingCopy';
import PublicPageHelmet from '@/components/seo/PublicPageHelmet';
import { LpHeader } from '@/components/landing/sections/LpHeader';
import { LpHero } from '@/components/landing/sections/LpHero';
import { LpCampaignBanner } from '@/components/landing/sections/LpCampaignBanner';
import { LpPromoVideo } from '@/components/landing/sections/LpPromoVideo';
import { LpPain } from '@/components/landing/sections/LpPain';
import { LpSolution } from '@/components/landing/sections/LpSolution';
import { LpDeveloper } from '@/components/landing/sections/LpDeveloper';
import { LpLearnContent } from '@/components/landing/sections/LpLearnContent';
import { LpModes } from '@/components/landing/sections/LpModes';
import { LpCommunity } from '@/components/landing/sections/LpCommunity';
import { LpPricing } from '@/components/landing/sections/LpPricing';
import { LpFaq } from '@/components/landing/sections/LpFaq';
import { LpFinalCta } from '@/components/landing/sections/LpFinalCta';
import { LpFooter } from '@/components/landing/sections/LpFooter';

import '@/landing.css';

const LandingPage: React.FC = () => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const { copy, isEnglish: isEnglishLanding } = useLandingCopy();

  useEffect(() => {
    const scrollRoot = scrollRef.current;
    if (!scrollRoot) return;

    const observed = new WeakSet<Element>();

    const animateObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-inview');
          }
        });
      },
      { root: scrollRoot, threshold: 0.05, rootMargin: '0px 0px -5% 0px' },
    );

    const scanAndObserve = () => {
      scrollRoot.querySelectorAll('[data-animate]').forEach((el) => {
        if (!observed.has(el)) {
          observed.add(el);
          animateObserver.observe(el);
        }
      });
    };

    scanAndObserve();

    const mutationObserver = new MutationObserver(() => {
      scanAndObserve();
    });
    mutationObserver.observe(scrollRoot, { childList: true, subtree: true });

    return () => {
      mutationObserver.disconnect();
      animateObserver.disconnect();
    };
  }, []);

  return (
    <div className="lp-root flex h-screen flex-col overflow-hidden">
      <PublicPageHelmet
        title={copy.seo.title}
        description={copy.seo.description}
        htmlLang={isEnglishLanding ? 'en' : 'ja'}
        ogImage={isEnglishLanding ? 'https://en.jazzify.jp/coaching-examples/plan-en.webp' : 'https://jazzify.jp/coaching-examples/plan-ja.webp'}
      />

      <div className="relative flex-1 overflow-y-auto overflow-x-hidden" ref={scrollRef} style={{ background: 'var(--lp-bg)' }}>
        <LpHeader />
        <LpHero />
        <LpCampaignBanner />
        <LpPromoVideo />
        <LpPain />
        <LpSolution />
        <LpDeveloper />
        <LpLearnContent />
        <LpModes />
        <LpCommunity />
        <LpPricing />
        <LpFaq />
        <LpFinalCta />
        <LpFooter />
      </div>
    </div>
  );
};

export default LandingPage;
