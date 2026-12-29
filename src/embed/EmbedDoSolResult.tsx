import React from 'react';
import type { DoSolCopy } from '@/embed/doSolCopy';
import { formatDoSolScore } from '@/embed/doSolCopy';
import type { DoSolCtaTarget } from '@/embed/doSolCta';

interface EmbedDoSolResultProps {
  copy: DoSolCopy;
  scorePercent: number;
  cta: DoSolCtaTarget;
  showMicHelp: boolean;
  onRetry: () => void;
  onShare: () => void;
  onCtaClick: () => void;
}

export const EmbedDoSolResult: React.FC<EmbedDoSolResultProps> = ({
  copy,
  scorePercent,
  cta,
  showMicHelp,
  onRetry,
  onShare,
  onCtaClick,
}) => (
  <div className="flex min-h-[var(--dvh,100dvh)] w-full items-start justify-center overflow-y-auto bg-slate-950 px-4 py-8 text-white">
    <div className="w-full max-w-md space-y-4 text-center">
      <h1 className="text-3xl font-black tracking-wide text-amber-200">
        {formatDoSolScore(copy, scorePercent)}
      </h1>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={onRetry}
          className="min-h-11 flex-1 rounded-xl bg-slate-700 px-4 py-3 text-sm font-bold hover:bg-slate-600"
        >
          {copy.retry}
        </button>
        <button
          type="button"
          onClick={onShare}
          className="min-h-11 flex-1 rounded-xl bg-slate-700 px-4 py-3 text-sm font-bold hover:bg-slate-600"
        >
          {copy.share}
        </button>
      </div>
      <div className="space-y-2 text-sm leading-relaxed text-slate-200">
        <p>{copy.body1}</p>
        <p>{copy.body2}</p>
        <p>{copy.body3}</p>
      </div>
      {showMicHelp ? (
        <div className="space-y-1 text-left text-xs leading-relaxed text-slate-300">
          <p className="font-bold text-slate-200">{copy.micHelpTitle}</p>
          <p>{copy.micHelp1}</p>
          <p>{copy.micHelp2}</p>
        </div>
      ) : null}
      <a
        href={cta.href}
        target={cta.target}
        rel="noopener noreferrer"
        onClick={onCtaClick}
        className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-500"
      >
        {copy.cta}
      </a>
    </div>
  </div>
);
