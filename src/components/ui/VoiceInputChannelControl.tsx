import { useSyncExternalStore } from 'react';
import type { AppLocale } from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';
import { useGameStore } from '@/stores/gameStore';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import {
  getVoiceInputRuntimeStatus,
  subscribeVoiceInputRuntimeStatus,
} from '@/utils/pitchInput/voiceInputRuntimeStatus';
import { normalizeVoiceInputChannel } from '@/utils/pitchInput/voiceMicrophoneSupport';

export const VoiceInputChannelControl = ({
  isEnglishCopy,
  locale,
}: {
  isEnglishCopy: boolean;
  locale?: AppLocale;
}) => {
  const { t } = useTranslation(resolveFallbackAppLocale(isEnglishCopy, locale), 'common');
  const inputChannel = normalizeVoiceInputChannel(
    useGameStore((state) => state.settings.voiceInputChannel ?? 1),
  );
  const echoCancellation = useGameStore((state) => state.voiceEchoCancellation);
  const setVoiceEchoCancellation = useGameStore((state) => state.setVoiceEchoCancellation);
  const updateSettings = useGameStore((state) => state.updateSettings);
  const canEnableEchoCancellation = inputChannel <= 1;
  const runtimeStatus = useSyncExternalStore(
    subscribeVoiceInputRuntimeStatus,
    getVoiceInputRuntimeStatus,
    getVoiceInputRuntimeStatus,
  );

  const detectedMax = Math.max(
    2,
    inputChannel,
    runtimeStatus.maxChannelCount ?? 0,
    runtimeStatus.detectedChannelCount ?? 0,
  );
  const channelOptions = Array.from({ length: detectedMax }, (_, idx) => idx + 1);

  const formatOptionLabel = (ch: number): string => {
    if (ch === 1) {
      return t('voice.ch1');
    }
    if (ch === 2) {
      return t('voice.ch2');
    }
    return t('voice.chN', { ch });
  };

  return (
    <div className="space-y-1">
      <label className="block text-sm text-purple-200">
        <span>{t('voice.channelLabel')}</span>
        <select
          className="select select-bordered select-sm w-full mt-1"
          value={inputChannel}
          onChange={(event) => {
            const parsed = Number.parseInt(event.target.value, 10);
            updateSettings({ voiceInputChannel: normalizeVoiceInputChannel(parsed) });
          }}
        >
          {channelOptions.map((ch) => (
            <option key={ch} value={ch}>
              {formatOptionLabel(ch)}
            </option>
          ))}
        </select>
      </label>
      {runtimeStatus.connected && runtimeStatus.detectedChannelCount !== null && (
        <p className="text-xs text-emerald-300">
          {t('voice.detectedCh', {
            count: runtimeStatus.detectedChannelCount,
            rate: runtimeStatus.sampleRate ? ` (${Math.round(runtimeStatus.sampleRate / 100) / 10} kHz)` : '',
          })}
        </p>
      )}
      {runtimeStatus.lastError && (
        <p className="text-xs text-red-400">
          {runtimeStatus.lastError}
        </p>
      )}
      <p className="text-xs text-gray-400">
        {t('voice.chHint')}
      </p>
      <label className="flex items-start gap-2 text-sm text-purple-200">
        <input
          type="checkbox"
          className="mt-1"
          checked={echoCancellation && canEnableEchoCancellation}
          disabled={!canEnableEchoCancellation}
          onChange={(event) => {
            setVoiceEchoCancellation(event.target.checked);
          }}
        />
        <span>{t('voice.echoCancelLabel')}</span>
      </label>
      <p className="text-xs text-gray-400">
        {echoCancellation && runtimeStatus.connected && runtimeStatus.actualEchoCancellation === false
          ? t('voice.echoCancelUnavailable')
          : t('voice.echoCancelHint')}
      </p>
    </div>
  );
};
