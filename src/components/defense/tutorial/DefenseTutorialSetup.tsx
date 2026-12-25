import React from 'react';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { NotationInstrumentSelect } from '@/components/settings/NotationInstrumentSelect';
import type { NotationInstrumentClef, NotationInstrumentId } from '@/utils/notationInstrument';
import {
  formatTutorialNotationLabel,
  formatTutorialOctaveShiftLabel,
  resolveTutorialDefaultOctaveShift,
} from '@/game/defense/tutorial/defenseTutorialNotation';
import type { DefenseTutorialNotationSettings } from '@/game/defense/tutorial/defenseTutorialNotation';
import type { AppLocale } from '@/i18n/locales';
import { getNotationInstrumentLabel, getNotationInstrumentPreset } from '@/utils/notationInstrument';

interface DefenseTutorialSetupProps {
  readonly settings: DefenseTutorialNotationSettings;
  readonly isEnglishCopy: boolean;
  readonly locale?: AppLocale;
  readonly mode: 'edit' | 'confirm';
  readonly onChange: (settings: DefenseTutorialNotationSettings) => void;
  readonly onConfirm: () => void;
  readonly onBackToEdit?: () => void;
}

export const DefenseTutorialSetup: React.FC<DefenseTutorialSetupProps> = ({
  settings,
  isEnglishCopy,
  locale,
  mode,
  onChange,
  onConfirm,
  onBackToEdit,
}) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const { t } = useTranslation(resolvedLocale, 'game');
  const preset = getNotationInstrumentPreset(settings.notationInstrumentId);

  const applyInstrument = (instrumentId: NotationInstrumentId) => {
    const nextPreset = getNotationInstrumentPreset(instrumentId);
    onChange({
      notationInstrumentId: instrumentId,
      notationOctaveShift: resolveTutorialDefaultOctaveShift(nextPreset.clef),
      clefOverride: nextPreset.clef,
      transpositionOverride: nextPreset.transposition,
    });
  };

  if (mode === 'confirm') {
    const label = formatTutorialNotationLabel(settings, isEnglishCopy);
    const instrumentLabel = getNotationInstrumentLabel(settings.notationInstrumentId, resolvedLocale);
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-8 text-center">
        <p className="text-sm text-slate-300">
          {t('defenseTut.setupPreview')}
        </p>
        <p className="text-xl font-semibold text-white">{instrumentLabel}</p>
        <p className="text-sm text-slate-400">{label}</p>
        <p className="text-sm text-slate-200">
          {formatTutorialOctaveShiftLabel(settings.notationOctaveShift, isEnglishCopy)}
        </p>
        <p className="text-sm text-slate-300">
          {t('defenseTut.confirmPrompt')}
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
          {onBackToEdit ? (
            <button type="button" className="btn btn-outline" onClick={onBackToEdit}>
              {t('defenseTut.change')}
            </button>
          ) : null}
          <button type="button" className="btn btn-primary" onClick={onConfirm}>
            {t('defenseTut.continueSetup')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-5 px-4 py-8">
      <div className="text-center">
        <p className="text-lg font-semibold text-white">
          {t('defenseTut.chooseInstrument')}
        </p>
        <p className="mt-2 text-sm text-slate-300">
          {t('defenseTut.concertKeyHint')}
        </p>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm text-slate-200">
          {t('defenseTut.instrumentLabel')}
        </span>
        <NotationInstrumentSelect
          value={settings.notationInstrumentId}
          onChange={applyInstrument}
          isEnglishCopy={isEnglishCopy}
          locale={resolvedLocale}
        />
      </label>
      <button type="button" className="btn btn-primary mt-2" onClick={onConfirm}>
        {t('defenseTut.next')}
      </button>
    </div>
  );
};

export const buildDefaultTutorialNotationFromStore = (
  notationInstrumentId: NotationInstrumentId,
  clefOverride: NotationInstrumentClef | null | undefined,
  transpositionOverride: number | null | undefined,
): DefenseTutorialNotationSettings => {
  const preset = getNotationInstrumentPreset(notationInstrumentId);
  const clef = clefOverride ?? preset.clef;
  return {
    notationInstrumentId,
    notationOctaveShift: resolveTutorialDefaultOctaveShift(clef),
    clefOverride: clef,
    transpositionOverride: transpositionOverride ?? preset.transposition,
  };
};
