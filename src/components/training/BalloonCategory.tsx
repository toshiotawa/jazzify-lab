import React, { useState } from 'react';
import { FaChevronDown, FaChevronRight } from 'react-icons/fa';
import { fetchBalloonPresets, type BalloonPreset } from '@/platform/balloonLongTone';
import BalloonPlayer from './BalloonPlayer';
import { RainbowCategory } from './RainbowCategory';

interface Selection {
  readonly config: BalloonPreset;
  readonly mode: 'practice' | 'challenge';
}

const names = {
  white: ['臨時記号なし', 'No accidentals'],
  black: ['臨時記号あり', 'With accidentals'],
  mixed: ['混合', 'Mixed'],
};

const challengeLabel = (seconds: number, isEnglish: boolean): string => {
  if (seconds % 60 === 0) {
    return isEnglish ? `Challenge (${seconds / 60} min)` : `本番（${seconds / 60}分）`;
  }
  return isEnglish ? `Challenge (${seconds} sec)` : `本番（${seconds}秒）`;
};

const ignoreResult = (): void => {
  // Standalone games have no coaching target or training leaderboard.
};

export const BalloonCategory: React.FC<{ isEnglish: boolean; instrument?: string }> = ({ isEnglish, instrument }) => {
  const [expanded, setExpanded] = useState(false);
  const [presets, setPresets] = useState<BalloonPreset[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'failed' | 'ready'>('idle');
  const [selection, setSelection] = useState<Selection | null>(null);

  const load = async (): Promise<void> => {
    setStatus('loading');
    try {
      const rows = await fetchBalloonPresets();
      setPresets(rows);
      setStatus(rows.length ? 'ready' : 'failed');
    } catch {
      setStatus('failed');
    }
  };

  const Chevron = expanded ? FaChevronDown : FaChevronRight;
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-lg font-semibold text-indigo-200">
        <button
          type="button"
          className="flex w-full items-center gap-2 text-left"
          aria-expanded={expanded}
          onClick={() => {
            setExpanded(!expanded);
            if (!expanded && status === 'idle') void load();
          }}
        >
          <Chevron className="h-3 w-3 shrink-0 text-indigo-300" />
          {isEnglish ? 'Mini Games' : 'ミニゲーム'}
        </button>
      </h2>
      {expanded && (
        <div className="space-y-2 text-white">
          <h3 className="font-semibold">{isEnglish ? 'Balloon Long Tone' : '風船ロングトーン'}</h3>
          {status === 'loading' && <p role="status">{isEnglish ? 'Loading…' : '読み込み中…'}</p>}
          {status === 'failed' && (
            <p role="alert">
              {isEnglish ? 'Could not load games. ' : '読み込めませんでした。'}
              <button type="button" className="underline" onClick={() => void load()}>
                {isEnglish ? 'Retry' : '再試行'}
              </button>
            </p>
          )}
          {presets.map((preset) => (
            <div
              key={preset.id}
              className="flex flex-col gap-3 rounded-xl border border-slate-700 bg-slate-900/80 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <p className="font-medium">{names[preset.category][isEnglish ? 1 : 0]}</p>
              <div className="flex flex-wrap gap-2 text-sm">
                <button
                  type="button"
                  className="rounded-lg bg-slate-700 px-3 py-2 hover:bg-slate-600"
                  onClick={() => setSelection({ config: preset, mode: 'practice' })}
                >
                  {isEnglish ? 'Practice (endless)' : '練習（エンドレス）'}
                </button>
                <button
                  type="button"
                  className="rounded-lg bg-indigo-600 px-3 py-2 font-semibold hover:bg-indigo-500"
                  onClick={() => setSelection({ config: preset, mode: 'challenge' })}
                >
                  {challengeLabel(preset.seconds, isEnglish)}
                </button>
              </div>
            </div>
          ))}
          <RainbowCategory isEnglish={isEnglish} />
        </div>
      )}
      {selection && (
        <BalloonPlayer
          {...selection}
          category={selection.config.category}
          instrument={instrument}
          onClose={() => setSelection(null)}
          onResult={ignoreResult}
        />
      )}
    </section>
  );
};
