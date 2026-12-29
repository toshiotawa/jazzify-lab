import type { AppLocale } from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';
import { useGameStore } from '@/stores/gameStore';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import {
  normalizeVoiceOutputRoute,
  type VoiceOutputRoute,
} from '@/utils/voiceOutputRoute';

export const VoiceOutputRouteControl = ({
  isEnglishCopy,
  locale,
  value,
  onChange,
}: {
  isEnglishCopy: boolean;
  locale?: AppLocale;
  value?: VoiceOutputRoute;
  onChange?: (route: VoiceOutputRoute) => void;
}) => {
  const { t } = useTranslation(resolveFallbackAppLocale(isEnglishCopy, locale), 'common');
  const storeRoute = useGameStore((state) => (
    normalizeVoiceOutputRoute(state.settings.voiceOutputRoute)
  ));
  const updateSettings = useGameStore((state) => state.updateSettings);
  const route = value ?? storeRoute;

  const select = (next: VoiceOutputRoute): void => {
    if (onChange) {
      onChange(next);
      return;
    }
    updateSettings({ voiceOutputRoute: next });
  };

  return (
    <fieldset className="space-y-1">
      <legend className="text-sm text-purple-200">{t('voice.outputRoute')}</legend>
      <div className="flex gap-2">
        <button
          type="button"
          className={`min-h-11 flex-1 rounded-lg px-3 py-2 text-sm font-medium ${
            route === 'speaker' ? 'bg-purple-600 text-white' : 'bg-gray-700 text-gray-300'
          }`}
          aria-pressed={route === 'speaker'}
          onClick={() => select('speaker')}
        >
          {t('voice.outputSpeaker')}
        </button>
        <button
          type="button"
          className={`min-h-11 flex-1 rounded-lg px-3 py-2 text-sm font-medium ${
            route === 'headphones' ? 'bg-purple-600 text-white' : 'bg-gray-700 text-gray-300'
          }`}
          aria-pressed={route === 'headphones'}
          onClick={() => select('headphones')}
        >
          {t('voice.outputHeadphones')}
        </button>
      </div>
    </fieldset>
  );
};
