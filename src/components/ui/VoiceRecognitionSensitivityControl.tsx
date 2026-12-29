import type { AppLocale } from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';
import { useGameStore } from '@/stores/gameStore';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';

export const VoiceRecognitionSensitivityControl = ({
  isEnglishCopy,
  locale,
  value,
  onChange,
}: {
  isEnglishCopy: boolean;
  locale?: AppLocale;
  value?: number;
  onChange?: (level: number) => void;
}) => {
  const { t } = useTranslation(resolveFallbackAppLocale(isEnglishCopy, locale), 'common');
  const storeSensitivity = useGameStore((state) => state.settings.voiceSensitivity ?? 3);
  const updateSettings = useGameStore((state) => state.updateSettings);
  const sensitivity = value ?? storeSensitivity;

  return (
    <div className="space-y-1">
      <label className="flex items-center justify-between gap-3 text-sm text-purple-200">
        <span>
          {t('voice.sensitivityLabel', { val: sensitivity })}
        </span>
        <input
          type="range"
          min={1}
          max={5}
          step={1}
          aria-label={t('voice.sensitivityAria')}
          className="range range-primary range-xs w-28"
          value={sensitivity}
          onChange={(event) => {
            const level = Math.round(Number(event.target.value));
            if (onChange) {
              onChange(level);
              return;
            }
            updateSettings({ voiceSensitivity: level });
          }}
        />
      </label>
      <p className="text-xs text-gray-400">
        {t('voice.sensitivityHint')}
      </p>
    </div>
  );
};
