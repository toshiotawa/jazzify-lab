import type { AppLocale } from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';
import { useGameStore } from '@/stores/gameStore';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';

export const VoiceEchoCancellationControl = ({
  isEnglishCopy,
  locale,
}: {
  isEnglishCopy: boolean;
  locale?: AppLocale;
}) => {
  const { t } = useTranslation(resolveFallbackAppLocale(isEnglishCopy, locale), 'common');
  const enabled = useGameStore((state) => state.settings.voiceEchoCancellation ?? true);
  const updateSettings = useGameStore((state) => state.updateSettings);

  return (
    <div className="space-y-1">
      <label className="flex items-center justify-between gap-3 text-sm text-purple-200">
        <span>{t('voice.echoCancel')}</span>
        <input
          type="checkbox"
          className="toggle toggle-primary toggle-sm"
          checked={enabled}
          onChange={(event) => updateSettings({ voiceEchoCancellation: event.target.checked })}
        />
      </label>
      <p className="text-xs text-gray-400">
        {t('voice.echoCancelHint')}
      </p>
    </div>
  );
};
