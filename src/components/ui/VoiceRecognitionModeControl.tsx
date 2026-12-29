import type { AppLocale } from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';
import { useGameStore } from '@/stores/gameStore';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import {
  DEFAULT_VOICE_RECOGNITION_MODE,
  normalizeVoiceRecognitionMode,
  type VoiceRecognitionMode,
} from '@/utils/pitchInput/voiceRecognitionMode';

export const VoiceRecognitionModeControl = ({
  isEnglishCopy,
  locale,
}: {
  isEnglishCopy: boolean;
  locale?: AppLocale;
}) => {
  const { t } = useTranslation(resolveFallbackAppLocale(isEnglishCopy, locale), 'common');
  const mode = useGameStore((state) => (
    normalizeVoiceRecognitionMode(state.settings.voiceRecognitionMode ?? DEFAULT_VOICE_RECOGNITION_MODE)
  ));
  const updateSettings = useGameStore((state) => state.updateSettings);

  const select = (next: VoiceRecognitionMode): void => {
    updateSettings({ voiceRecognitionMode: next });
  };

  return (
    <div className="space-y-1">
      <div className="text-sm text-purple-200">{t('voice.recognitionMode')}</div>
      <div className="flex gap-2">
        <button
          type="button"
          aria-pressed={mode === 'single'}
          onClick={() => select('single')}
          className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium ${
            mode === 'single' ? 'bg-purple-600 text-white' : 'bg-gray-700 text-gray-300'
          }`}
        >
          {t('voice.recognitionSingle')}
        </button>
        <button
          type="button"
          aria-pressed={mode === 'chord'}
          onClick={() => select('chord')}
          className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium ${
            mode === 'chord' ? 'bg-purple-600 text-white' : 'bg-gray-700 text-gray-300'
          }`}
        >
          {t('voice.recognitionChord')}
        </button>
      </div>
    </div>
  );
};
