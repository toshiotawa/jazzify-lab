import React from 'react';
import type { AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';

import {
  DEFENSE_PRACTICE_SPEED_MAX_PERCENT,
  DEFENSE_PRACTICE_SPEED_MIN_PERCENT,
  formatDefensePracticeSpeedLabel,
} from '@/game/defense/defensePracticeSpeed';
import {
  clampNotationOctaveShift,
  NOTATION_OCTAVE_SHIFT_MAX,
  NOTATION_OCTAVE_SHIFT_MIN,
} from '@/utils/notationInstrument';

interface DefensePracticeHudProps {
  readonly phraseIndex: number;
  readonly phraseCount: number;
  readonly isEnglishCopy: boolean;
  readonly locale?: AppLocale;
  readonly onPrevPhrase: () => void;
  readonly onNextPhrase: () => void;
  readonly disabled?: boolean;
  /** 指定時は「フレーズN」の代わりにこのラベルを表示（コードヴォイシングのキー送り等） */
  readonly stepLabel?: string;
}

interface DefenseSpeedStepperProps {
  readonly speedPercent: number;
  readonly isEnglishCopy: boolean;
  readonly locale?: AppLocale;
  readonly onSpeedDown: () => void;
  readonly onSpeedUp: () => void;
  readonly disabled?: boolean;
}

interface StepperRowProps {
  readonly label: string;
  readonly canDecrease: boolean;
  readonly canIncrease: boolean;
  readonly decreaseLabel: string;
  readonly increaseLabel: string;
  readonly compact?: boolean;
  readonly onDecrease: () => void;
  readonly onIncrease: () => void;
}

const StepperRow: React.FC<StepperRowProps> = ({
  label,
  canDecrease,
  canIncrease,
  decreaseLabel,
  increaseLabel,
  compact = false,
  onDecrease,
  onIncrease,
}) => (
  <div className="flex items-center gap-1">
    <button
      type="button"
      className="rounded border border-white/15 bg-slate-950/75 px-2 py-1 text-sm font-black text-slate-100 disabled:cursor-not-allowed disabled:opacity-35"
      onClick={onDecrease}
      disabled={!canDecrease}
      aria-label={decreaseLabel}
    >
      ◀
    </button>
    <span
      className={`text-center text-sm font-black text-slate-100 ${
        compact ? 'min-w-[3rem]' : 'min-w-[5.5rem]'
      }`}
    >
      {label}
    </span>
    <button
      type="button"
      className="rounded border border-white/15 bg-slate-950/75 px-2 py-1 text-sm font-black text-slate-100 disabled:cursor-not-allowed disabled:opacity-35"
      onClick={onIncrease}
      disabled={!canIncrease}
      aria-label={increaseLabel}
    >
      ▶
    </button>
  </div>
);

interface DefenseOctaveStepperProps {
  readonly octaveShift: number;
  readonly isEnglishCopy: boolean;
  readonly locale?: AppLocale;
  readonly onOctaveDown: () => void;
  readonly onOctaveUp: () => void;
  readonly disabled?: boolean;
}

export const DefenseOctaveStepper: React.FC<DefenseOctaveStepperProps> = ({
  octaveShift,
  isEnglishCopy,
  locale,
  onOctaveDown,
  onOctaveUp,
  disabled = false,
}) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const { t } = useTranslation(resolvedLocale, 'game');
  const canDecrease = !disabled && octaveShift > NOTATION_OCTAVE_SHIFT_MIN;
  const canIncrease = !disabled && octaveShift < NOTATION_OCTAVE_SHIFT_MAX;
  const label = t('defense.octaveLabel', { shift: `${octaveShift > 0 ? '+' : ''}${octaveShift}` });

  return (
    <StepperRow
      label={label}
      compact
      canDecrease={canDecrease}
      canIncrease={canIncrease}
      decreaseLabel={t('defense.lowerOctave')}
      increaseLabel={t('defense.raiseOctave')}
      onDecrease={onOctaveDown}
      onIncrease={onOctaveUp}
    />
  );
};

export const clampDefenseOctaveShift = clampNotationOctaveShift;

export const DefenseSpeedStepper: React.FC<DefenseSpeedStepperProps> = ({
  speedPercent,
  isEnglishCopy,
  locale,
  onSpeedDown,
  onSpeedUp,
  disabled = false,
}) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const { t } = useTranslation(resolvedLocale, 'game');
  return (
    <div className="rounded border border-white/10 bg-slate-950/80 px-2 py-1">
      <StepperRow
        label={formatDefensePracticeSpeedLabel(speedPercent)}
        canDecrease={!disabled && speedPercent > DEFENSE_PRACTICE_SPEED_MIN_PERCENT}
        canIncrease={!disabled && speedPercent < DEFENSE_PRACTICE_SPEED_MAX_PERCENT}
        decreaseLabel={t('defense.decreaseSpeed')}
        increaseLabel={t('defense.increaseSpeed')}
        compact
        onDecrease={onSpeedDown}
        onIncrease={onSpeedUp}
      />
    </div>
  );
};

export const DefensePracticeHud: React.FC<DefensePracticeHudProps> = ({
  phraseIndex,
  phraseCount,
  isEnglishCopy,
  locale,
  onPrevPhrase,
  onNextPhrase,
  disabled = false,
  stepLabel,
}) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const { t } = useTranslation(resolvedLocale, 'game');
  const phraseLabel = stepLabel ?? (t('defense.phraseNum', { num: phraseIndex + 1 }));
  const canStepPhrase = !disabled && phraseCount > 1;

  return (
    <div className="flex flex-col gap-1 rounded border border-white/10 bg-slate-950/80 px-2 py-2">
      <StepperRow
        label={phraseLabel}
        canDecrease={canStepPhrase}
        canIncrease={canStepPhrase}
        decreaseLabel={t('defense.prevPhrase')}
        increaseLabel={t('defense.nextPhrase')}
        onDecrease={onPrevPhrase}
        onIncrease={onNextPhrase}
      />
    </div>
  );
};
