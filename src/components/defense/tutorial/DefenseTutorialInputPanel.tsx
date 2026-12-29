import type { AppLocale } from '@/i18n/locales';
import { VoiceEchoCancellationControl } from '@/components/ui/VoiceEchoCancellationControl';
import { VoiceRecognitionModeControl } from '@/components/ui/VoiceRecognitionModeControl';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { isVoiceMicrophoneSupported } from '@/utils/pitchInput/voiceMicrophoneSupport';
import { VoiceInputChannelControl } from '@/components/ui/VoiceInputChannelControl';
import { PitchDiagnosticControls } from '@/components/ui/PitchDiagnosticControls';
import { isProduction } from '@/utils/environment';
import React from 'react';
import type { InputMethod } from '@/types';
import { MidiDeviceSelector, AudioDeviceSelector } from '@/components/ui/MidiDeviceManager';
import { useGameStore } from '@/stores/gameStore';

interface DefenseTutorialInputPanelProps {
  readonly inputMethod: InputMethod;
  readonly isEnglishCopy: boolean;
  readonly locale?: AppLocale;
  readonly midiDeviceId: string | null;
  readonly onMidiDeviceChange: (deviceId: string | null) => void;
  readonly isMidiConnected: boolean;
  readonly backingVolume: number;
  readonly onBackingVolumeChange: (value: number) => void;
  readonly midiVolume: number;
  readonly onMidiVolumeChange: (value: number) => void;
  readonly detectedNoteLabel: string | null;
  readonly connectionStatus: string;
  readonly onReady: () => void;
  readonly onFallbackInput?: (method: InputMethod) => void;
}

const cardClass = 'rounded-xl border border-slate-600 bg-slate-800/80 p-4 text-left';

export const DefenseTutorialInputChoice: React.FC<{
  readonly isEnglishCopy: boolean;
  readonly locale?: AppLocale;
  readonly onSelect: (method: InputMethod) => void;
}> = ({ isEnglishCopy, locale, onSelect }) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const { t } = useTranslation(resolvedLocale, 'game');
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-8">
      <p className="text-center text-lg font-semibold text-white">
        {t('defenseTut.chooseInput')}
      </p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {([
          ['midi', 'MIDI', t('defenseTut.midiDesc')],
          ['voice', t('defenseTut.micTitle'), t('defenseTut.micDesc')],
          ['touch', t('defenseTut.touchTitle'), t('defenseTut.touchDesc')],
        ] as const).map(([method, title, desc]) => (
          <button
            key={method}
            type="button"
            className={`${cardClass} hover:border-blue-400 transition-colors`}
            onClick={() => onSelect(method)}
          >
            <div className="text-lg font-semibold text-white">{title}</div>
            <p className="mt-2 text-sm text-slate-300">{desc}</p>
          </button>
        ))}
      </div>
    </div>
  );
};

export const DefenseTutorialInputPanel: React.FC<DefenseTutorialInputPanelProps> = ({
  inputMethod,
  isEnglishCopy,
  locale,
  midiDeviceId,
  onMidiDeviceChange,
  isMidiConnected,
  backingVolume,
  onBackingVolumeChange,
  midiVolume,
  onMidiVolumeChange,
  detectedNoteLabel,
  connectionStatus,
  onReady,
  onFallbackInput,
}) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const { t } = useTranslation(resolvedLocale, 'game');
  const audioDeviceId = useGameStore((state) => state.settings.selectedAudioDevice);
  const updateSettings = useGameStore((state) => state.updateSettings);

  if (inputMethod === 'touch') {
    return (
      <div className={`${cardClass} mx-auto max-w-lg px-4`}>
        <p className="text-sm text-slate-300">
          {t('defenseTut.touchHint')}
        </p>
        <button type="button" className="btn btn-primary mt-4 w-full" onClick={onReady}>
          {t('defenseTut.start')}
        </button>
      </div>
    );
  }

  if (inputMethod === 'midi') {
    return (
      <div className={`${cardClass} mx-auto max-w-lg space-y-4`}>
        <MidiDeviceSelector value={midiDeviceId} onChange={onMidiDeviceChange} />
        <p className="text-sm text-slate-300">{connectionStatus}</p>
        <label className="block">
          <span className="mb-1 block text-sm text-slate-200">
            {t('defenseTut.midiVolume')}
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(midiVolume * 100)}
            onChange={(event) => onMidiVolumeChange(Number(event.target.value) / 100)}
            className="range range-primary range-sm w-full"
          />
        </label>
        <p className="text-xs text-slate-400">
          {t('defenseTut.midiVolumeHint')}
        </p>
        <button type="button" className="btn btn-primary w-full" onClick={onReady} disabled={!isMidiConnected}>
          {t('defenseTut.start')}
        </button>
        {!isMidiConnected && onFallbackInput ? (
          <div className="space-y-2 border-t border-slate-700 pt-4">
            <p className="text-xs text-slate-400">
              {t('defenseTut.noMidiDevice')}
            </p>
            <button type="button" className="btn btn-outline w-full" onClick={() => onFallbackInput('voice')}>
              {t('defenseTut.continueMic')}
            </button>
            <button type="button" className="btn btn-outline w-full" onClick={() => onFallbackInput('touch')}>
              {t('defenseTut.continueTouch')}
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className={`${cardClass} mx-auto max-w-lg space-y-4`}>
      <p className="text-sm text-amber-200/90">
        {t('defenseTut.headphoneHint')}
      </p>
      {inputMethod === 'voice' && !isProduction()
        ? <PitchDiagnosticControls isEnglishCopy={isEnglishCopy} />
        : null}
      {!isVoiceMicrophoneSupported() ? (
        <p className="text-sm text-red-300">
          {t('defenseTut.voiceUnsupported')}
        </p>
      ) : (
        <AudioDeviceSelector
          value={audioDeviceId}
          onChange={(deviceId) => updateSettings({ selectedAudioDevice: deviceId })}
        />
      )}
      <p className="text-sm text-slate-300">{connectionStatus}</p>
      <VoiceRecognitionModeControl isEnglishCopy={isEnglishCopy} locale={locale} />
      <VoiceEchoCancellationControl isEnglishCopy={isEnglishCopy} />
      <VoiceInputChannelControl isEnglishCopy={isEnglishCopy} />
      <div className="rounded-lg bg-slate-900/60 p-3 text-sm">
        <div className="text-slate-400">{t('defenseTut.detectedPitch')}</div>
        <div className="text-white">{detectedNoteLabel ?? '—'}</div>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm text-slate-200">
          {t('defenseTut.demoVolume')}
        </span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(backingVolume * 100)}
          onChange={(event) => onBackingVolumeChange(Number(event.target.value) / 100)}
          className="range range-primary range-sm w-full"
        />
      </label>
      <button type="button" className="btn btn-primary w-full" onClick={onReady}>
        {t('defenseTut.start')}
      </button>
    </div>
  );
};
