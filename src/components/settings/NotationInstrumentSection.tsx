import React from 'react';
import { useAuthStore } from '@/stores/authStore';
import { useGameStore } from '@/stores/gameStore';
import {
  clampNotationOctaveShift,
  formatNotationClefLabel,
  formatWrittenOffsetLabel,
  getNotationInstrumentPreset,
  getWrittenSemitoneOffset,
  NOTATION_OCTAVE_SHIFT_MAX,
  NOTATION_OCTAVE_SHIFT_MIN,
  type NotationInstrumentId,
} from '@/utils/notationInstrument';
import { NotationInstrumentSelect } from '@/components/settings/NotationInstrumentSelect';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';

interface NotationInstrumentSectionProps {
  isEnglishCopy: boolean;
}

export const NotationInstrumentSection: React.FC<NotationInstrumentSectionProps> = ({
  isEnglishCopy,
}) => {
  const profile = useAuthStore((state) => state.profile);
  const geoCountry = useGeoStore((state) => state.country);
  const resolvedLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale ?? null,
  });
  const effectiveLocale = isEnglishCopy && resolvedLocale === 'ja' ? 'en' : resolvedLocale;
  const { t } = useTranslation(effectiveLocale, 'settings');
  const notationInstrumentId = useGameStore((state) => state.settings.notationInstrumentId);
  const notationOctaveShift = useGameStore((state) => state.settings.notationOctaveShift);
  const updateSettings = useGameStore((state) => state.updateSettings);
  const updateNotationInstrument = useAuthStore((state) => state.updateNotationInstrument);
  const preset = getNotationInstrumentPreset(notationInstrumentId);
  const writtenOffset = getWrittenSemitoneOffset(preset, notationOctaveShift);

  const handleInstrumentChange = (instrumentId: NotationInstrumentId) => {
    updateSettings({ notationInstrumentId: instrumentId });
    void updateNotationInstrument(instrumentId);
  };

  return (
    <section className="space-y-4 rounded-xl border border-slate-700 bg-slate-800/60 p-4">
      <h3 className="text-sm font-semibold text-slate-100">
        {t('notation.title')}
      </h3>
      <p className="text-xs text-slate-400">
        {t('notation.description')}
      </p>
      <label className="block">
        <span className="mb-1 block text-sm text-slate-200">
          {t('notation.instrumentLabel')}
        </span>
        <NotationInstrumentSelect
          value={notationInstrumentId}
          onChange={handleInstrumentChange}
          isEnglishCopy={isEnglishCopy}
          locale={effectiveLocale}
        />
      </label>
      <label className="block">
        <div className="mb-1 flex items-center justify-between text-sm text-slate-200">
          <span>{t('notation.octaveShift')}</span>
          <span>
            {notationOctaveShift > 0 ? '+' : ''}
            {notationOctaveShift}
            {t('notation.octUnit')}
          </span>
        </div>
        <input
          type="range"
          min={NOTATION_OCTAVE_SHIFT_MIN}
          max={NOTATION_OCTAVE_SHIFT_MAX}
          step={1}
          value={notationOctaveShift}
          onChange={(event) => {
            updateSettings({
              notationOctaveShift: clampNotationOctaveShift(Number(event.target.value)),
            });
          }}
          className="range range-primary range-sm"
        />
      </label>
      <p className="text-xs text-slate-400">
        {formatWrittenOffsetLabel(writtenOffset, isEnglishCopy)}
        {' · '}
        {formatNotationClefLabel(preset.clef, isEnglishCopy)}
      </p>
    </section>
  );
};
