import React from 'react';
import { AudioInterfaceGuide } from '@/components/ui/AudioInterfaceGuide';
import { useLandingCopy } from '@/components/landing/useLandingCopy';
import type { LandingInstrumentMethodCopy } from '@/components/landing/landingCopy';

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

/** レッスンを販売しない海外では、練習プランの代わりにフレーズ練習の画面を見せる。 */
const PHRASE_SHOT_INDEX = 2;

/** 「あなたの楽器で」を強調するハイライトのインデックス */
const INSTRUMENT_HIGHLIGHT_INDEX = 2;

interface InstrumentMethodCardProps {
  method: LandingInstrumentMethodCopy;
  imageSrc: string;
  icon: 'midi' | 'mic';
  accent: string;
  accentTint: string;
}

const MidiIcon: React.FC = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="2.5" y="5.5" width="19" height="13" rx="2" stroke="currentColor" strokeWidth="1.8" />
    <path d="M7 5.5v7M12 5.5v7M17 5.5v7" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

const MicIcon: React.FC = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="9" y="3" width="6" height="11" rx="3" stroke="currentColor" strokeWidth="1.8" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

const InstrumentMethodCard: React.FC<InstrumentMethodCardProps> = ({
  method,
  imageSrc,
  icon,
  accent,
  accentTint,
}) => (
  <div className="lp-card overflow-hidden flex flex-col" style={{ borderTop: '4px solid ' + accent }}>
    <div style={{ background: '#f7f7f7' }}>
      <img
        src={imageSrc}
        alt={method.imageAlt}
        width={1200}
        height={900}
        loading="lazy"
        decoding="async"
        className="w-full h-auto block"
      />
    </div>
    <div className="p-6 sm:p-7 flex-1">
      <div className="flex items-center gap-3 mb-3">
        <span
          className="shrink-0 w-10 h-10 rounded-full flex items-center justify-center"
          style={{ background: accentTint, color: accent }}
          aria-hidden="true"
        >
          {icon === 'midi' ? <MidiIcon /> : <MicIcon />}
        </span>
        <span
          className="text-sm font-bold tracking-wide px-3 py-1 rounded-full"
          style={{ background: accentTint, color: accent }}
        >
          {method.label}
        </span>
      </div>
      <h3 className="lp-subtitle text-xl sm:text-2xl mb-3">{method.title}</h3>
      <ul className="flex flex-wrap gap-2 mb-4">
        {method.instruments.map((instrument) => (
          <li
            key={instrument}
            className="text-sm font-semibold px-3 py-1 rounded-full"
            style={{ border: '1px solid var(--lp-line)', color: 'var(--lp-ink)' }}
          >
            {instrument}
          </li>
        ))}
      </ul>
      <p className="lp-card-body" style={{ color: 'var(--lp-ink-muted)' }}>
        {method.description}
      </p>
      {method.accessory && (
        <div className="mt-4 space-y-2 text-sm leading-relaxed" style={{ color: 'var(--lp-ink-muted)' }}>
          <p>{method.accessory.note}</p>
          <a
            className="inline-block underline underline-offset-4 hover:text-[var(--lp-gold-deep)]"
            href={method.accessory.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {method.accessory.label}
          </a>
          {method.audioInterface && <AudioInterfaceGuide guide={method.audioInterface} />}
        </div>
      )}
    </div>
  </div>
);

const LpInstrumentInput: React.FC = () => {
  const { copy } = useLandingCopy();
  const section = copy.instrumentInput;

  return (
    <section
      className="py-16 sm:py-24 scroll-mt-20"
      aria-labelledby="lp-instrument-heading"
    >
      <div className="lp-container">
        <div className="text-center mb-4">
          <span className="lp-eyebrow" data-animate="from-behind">
            {section.eyebrow}
          </span>
        </div>
        <h2
          id="lp-instrument-heading"
          className="lp-display text-3xl sm:text-4xl md:text-5xl text-center max-w-3xl mx-auto"
          data-animate="from-behind"
        >
          {section.headingLines.map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
        </h2>
        <p
          className="lp-section-lead text-center mt-6 max-w-2xl mx-auto"
          style={{ color: 'var(--lp-ink-muted)' }}
        >
          {section.lead}
        </p>

        <div
          className="mt-12 grid md:grid-cols-2 gap-6 max-w-5xl mx-auto"
          data-animate="alt-cards"
        >
          <InstrumentMethodCard
            method={section.midi}
            imageSrc="/newLP/midi-connection.webp"
            icon="midi"
            accent="var(--lp-blue)"
            accentTint="var(--lp-blue-tint)"
          />
          <InstrumentMethodCard
            method={section.audio}
            imageSrc="/newLP/audio-input-guide.webp"
            icon="mic"
            accent="var(--lp-gold-deep)"
            accentTint="var(--lp-gold-tint)"
          />
        </div>

        <p
          className="mt-8 text-center font-semibold"
          style={{ color: 'var(--lp-ink)' }}
          data-animate="from-behind"
        >
          {section.note}
        </p>
      </div>
    </section>
  );
};

export const LpSolution: React.FC = () => {
  const { copy, inJapan, isEnglish } = useLandingCopy();

  return (
    <>
      {copy.solution.highlights.map((item, index) => {
        if (index === INSTRUMENT_HIGHLIGHT_INDEX) {
          return <LpInstrumentInput key={item.title} />;
        }
        const shot = HIGHLIGHT_SHOTS[index === 0 && !inJapan ? PHRASE_SHOT_INDEX : index];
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
              <div className={'lp-shot-stage ' + (imageFirst ? 'md:order-1' : '')} data-animate="from-behind">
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
