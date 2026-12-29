import { VoiceEchoCancellationControl } from '@/components/ui/VoiceEchoCancellationControl';
import { VoiceRecognitionModeControl } from '@/components/ui/VoiceRecognitionModeControl';
import { VoiceRecognitionSensitivityControl } from '@/components/ui/VoiceRecognitionSensitivityControl';
import { VoiceInputChannelControl } from '@/components/ui/VoiceInputChannelControl';
import { PitchDiagnosticControls } from '@/components/ui/PitchDiagnosticControls';
import React from 'react';
import { AudioInterfaceGuide } from '@/components/ui/AudioInterfaceGuide';
import { AMS_22_EN, AMS_22_JA, EARPODS_EN, EARPODS_JA } from '@/components/landing/landingLinks';
import { MidiDeviceSelector, AudioDeviceSelector } from '@/components/ui/MidiDeviceManager';
import { useGameStore } from '@/stores/gameStore';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { isProduction } from '@/utils/environment';
import { isVoiceMicrophoneSupported } from '@/utils/pitchInput/voiceMicrophoneSupport';

export interface InputMethodSelectorProps {
  midiDeviceId: string | null;
  onMidiDeviceChange: (deviceId: string | null) => void;
  isMidiConnected?: boolean;
  className?: string;
}

export const InputMethodSelector: React.FC<InputMethodSelectorProps> = ({
  midiDeviceId,
  onMidiDeviceChange,
  isMidiConnected = false,
  className = '',
}) => {
  const { settings, updateSettings } = useGameStore();
  const en = shouldUseEnglishCopy();
  const audienceLocale = resolveAudienceLocale();
  const { t } = useTranslation(audienceLocale, 'settings');
  const earPods = en ? EARPODS_EN : EARPODS_JA;

  return (
    <div className={`space-y-3 ${className}`}>
      <div>
        <label className="block text-sm font-medium text-white mb-2">
          {t('input.title')}
        </label>
        <p className="text-xs text-gray-400 mb-3">
          {t('input.description')}
        </p>
        <div className="flex gap-2 mb-3">
          <button
            type="button"
            onClick={() => updateSettings({ inputMethod: 'midi' })}
            className={`flex-1 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              settings.inputMethod === 'midi'
                ? 'bg-blue-600 text-white'
                : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
            }`}
          >
            🎹 MIDI
          </button>
          <button
            type="button"
            onClick={() => updateSettings({ inputMethod: 'voice' })}
            className={`flex-1 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              settings.inputMethod === 'voice'
                ? 'bg-purple-600 text-white'
                : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
            }`}
          >
            {t('input.voiceButton')}
          </button>
        </div>
      </div>

      {settings.inputMethod === 'midi' && (
        <div className="bg-blue-900 bg-opacity-20 p-3 rounded-lg border border-blue-700 border-opacity-30">
          <h4 className="text-sm font-medium text-blue-200 mb-2">
            {t('input.midiDeviceTitle')}
          </h4>
          <MidiDeviceSelector
            value={midiDeviceId}
            onChange={onMidiDeviceChange}
            className="w-full"
          />
          <div className="mt-1 text-xs text-gray-400">
            {isMidiConnected
              ? t('input.connected')
              : t('input.notConnected')}
          </div>
        </div>
      )}

      {settings.inputMethod === 'voice' && (
        <div className="bg-purple-900 bg-opacity-20 p-3 rounded-lg border border-purple-700 border-opacity-30 space-y-3">
          <h4 className="text-sm font-medium text-purple-200">
            {t('input.voiceInputTitle')}
          </h4>
          <div className="bg-yellow-900 bg-opacity-20 border border-yellow-700 border-opacity-30 rounded p-2">
            <p className="text-xs text-yellow-200">
              {t('input.headphonesNote')}
              {' '}
              <a href={earPods.url} target="_blank" rel="noopener noreferrer" className="underline">
                {earPods.label}
              </a>
            </p>
          </div>
          <div className="text-xs leading-relaxed text-gray-200">
            <AudioInterfaceGuide guide={en ? AMS_22_EN : AMS_22_JA} />
          </div>
          {!isVoiceMicrophoneSupported() && (
            <p className="text-xs text-red-300">
              {t('input.voiceUnsupported')}
            </p>
          )}
          <AudioDeviceSelector
            value={settings.selectedAudioDevice}
            onChange={(deviceId) => updateSettings({ selectedAudioDevice: deviceId })}
          />
          <VoiceRecognitionModeControl isEnglishCopy={en} locale={audienceLocale} />
          <VoiceEchoCancellationControl isEnglishCopy={en} />
          <VoiceRecognitionSensitivityControl isEnglishCopy={en} />
          <VoiceInputChannelControl isEnglishCopy={en} />
          {!isProduction() ? <PitchDiagnosticControls isEnglishCopy={en} /> : null}
        </div>
      )}
    </div>
  );
};
