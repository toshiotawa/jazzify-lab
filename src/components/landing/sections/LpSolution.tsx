import React from 'react';
import { useLandingCopy } from '@/components/landing/useLandingCopy';

interface HighlightShot {
  src: string;
  enSrc?: string;
  width: number;
  height: number;
}

const HIGHLIGHT_SHOTS: readonly HighlightShot[] = [
  {
    src: '/coaching-examples/plan-ja.webp',
    enSrc: '/coaching-examples/plan-en.webp',
    width: 1600,
    height: 926,
  },
  {
    src: '/newLP/chord-run.webp',
    width: 1280,
    height: 952,
  },
  {
    src: '/newLP/battle.webp',
    width: 1280,
    height: 726,
  },
];

export const LpSolution: React.FC = () => {
  const { copy, isEnglish } = useLandingCopy();

  return (
    <>
      {copy.solution.highlights.map((item, index) => {
        const shot = HIGHLIGHT_SHOTS[index];
        if (!shot) {
          return null;
        }
        const imageFirst = index % 2 === 1;
        return (
          <section
            key={item.title}
            id={index === 0 ? 'features' : undefined}
            className="py-12 sm:py-20 scroll-mt-20"
            style={index % 2 === 1 ? { background: 'var(--lp-surface)' } : undefined}
          >
            <div className="lp-container grid md:grid-cols-2 gap-10 md:gap-14 items-center">
              <div className={imageFirst ? 'md:order-2' : undefined}>
                <h2
                  className="lp-section-title text-2xl sm:text-3xl"
                  data-animate="from-behind"
                >
                  {item.title}
                </h2>
                <div className="lp-section-lead mt-6 space-y-3" style={{ color: 'var(--lp-ink-muted)' }}>
                  {item.paragraphs.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                </div>
              </div>
              <div className={`lp-shot-stage ${imageFirst ? 'md:order-1' : ''}`} data-animate="from-behind">
                <div className="lp-shot">
                  <img
                    src={isEnglish && shot.enSrc ? shot.enSrc : shot.src}
                    alt={item.imageAlt}
                    width={shot.width}
                    height={shot.height}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-auto block"
                  />
                </div>
              </div>
            </div>
          </section>
        );
      })}
    </>
  );
};
