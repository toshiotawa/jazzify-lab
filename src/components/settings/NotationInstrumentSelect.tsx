import React from 'react';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import {
  NOTATION_INSTRUMENT_PRESETS,
  getNotationInstrumentLabel,
  normalizeNotationInstrumentId,
  type NotationInstrumentId,
} from '@/utils/notationInstrument';
import type { AppLocale } from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';

interface NotationInstrumentSelectProps {
  value: NotationInstrumentId;
  onChange: (value: NotationInstrumentId) => void;
  isEnglishCopy: boolean;
  locale?: AppLocale;
  id?: string;
  className?: string;
}

export const NotationInstrumentSelect: React.FC<NotationInstrumentSelectProps> = ({
  value,
  onChange,
  isEnglishCopy,
  locale,
  id = 'notation-instrument-select',
  className = 'select select-bordered w-full',
}) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  useTranslation(resolvedLocale, 'game');
  return (
    <select
      id={id}
      className={className}
      value={value}
      onChange={(event) => onChange(normalizeNotationInstrumentId(event.target.value))}
    >
      {NOTATION_INSTRUMENT_PRESETS.map((preset) => (
        <option key={preset.id} value={preset.id}>
          {getNotationInstrumentLabel(preset.id, resolvedLocale)}
        </option>
      ))}
    </select>
  );
};
