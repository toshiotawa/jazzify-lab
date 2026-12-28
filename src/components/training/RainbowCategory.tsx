import React, { useState } from 'react';
import type { TrainingGroup } from '@/game/fingeringRainbow/rules';
import RainbowPlayer from './RainbowPlayer';

interface Selection {
  readonly group: TrainingGroup;
  readonly mode: 'practice' | 'challenge';
}

const groups: { id: TrainingGroup; ja: string; en: string }[] = [
  { id: 'cfbbeb', ja: 'C / F / B♭ / E♭', en: 'C / F / B♭ / E♭' },
  { id: 'abdbgbb', ja: 'A♭ / D♭ / G♭ / B', en: 'A♭ / D♭ / G♭ / B' },
  { id: 'eadg', ja: 'E / A / D / G', en: 'E / A / D / G' },
];

const ignoreResult = (): void => {
  // Standalone games have no coaching target or training leaderboard.
};

export const RainbowCategory: React.FC<{ isEnglish: boolean }> = ({ isEnglish }) => {
  const [selection, setSelection] = useState<Selection | null>(null);
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">{isEnglish ? 'Fingering Rainbow' : '運指・レインボウ'}</h3>
      {groups.map((group) => (
        <div
          key={group.id}
          className="flex flex-col gap-3 rounded-xl border border-slate-700 bg-slate-900/80 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="font-medium">{isEnglish ? group.en : group.ja}</p>
          <div className="flex flex-wrap gap-2 text-sm">
            <button
              type="button"
              className="rounded-lg bg-slate-700 px-3 py-2 hover:bg-slate-600"
              onClick={() => setSelection({ group: group.id, mode: 'practice' })}
            >
              {isEnglish ? 'Practice (endless)' : '練習（エンドレス）'}
            </button>
            <button
              type="button"
              className="rounded-lg bg-indigo-600 px-3 py-2 font-semibold hover:bg-indigo-500"
              onClick={() => setSelection({ group: group.id, mode: 'challenge' })}
            >
              {isEnglish ? 'Challenge (1 min)' : '本番（1分）'}
            </button>
          </div>
        </div>
      ))}
      {selection && (
        <RainbowPlayer
          group={selection.group}
          mode={selection.mode}
          onClose={() => setSelection(null)}
          onResult={ignoreResult}
        />
      )}
    </div>
  );
};
