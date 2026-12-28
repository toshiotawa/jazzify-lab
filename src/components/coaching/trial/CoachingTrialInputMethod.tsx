import React from 'react';
import { MidiDeviceSelector } from '@/components/ui/MidiDeviceManager';
import { useGameStore } from '@/stores/gameStore';
import { useMidiDevices } from '@/hooks/useMidiDevices';
import { useTranslation } from '@/i18n/useTranslation';
import type { AppLocale } from '@/i18n/locales';

interface Props {
  locale: AppLocale;
  onContinue: () => void;
}

const CoachingTrialInputMethod: React.FC<Props> = ({ locale, onContinue }) => {
  const { t } = useTranslation(locale, 'coaching');
  const { settings, updateSettings } = useGameStore();
  const { currentDeviceId, setCurrentDeviceId, selectNativeDevice, isConnected } = useMidiDevices();

  return (
    <section className="rounded-xl border border-slate-700 bg-slate-800/90 p-4 sm:p-6 space-y-4">
      <h2 className="text-lg font-bold text-white">{t('trial.inputTitle')}</h2>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => updateSettings({ inputMethod: 'midi' })}
          className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium ${
            settings.inputMethod === 'midi'
              ? 'bg-blue-600 text-white'
              : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
          }`}
        >
          MIDI
        </button>
        <button
          type="button"
          onClick={() => updateSettings({ inputMethod: 'voice' })}
          className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium ${
            settings.inputMethod === 'voice'
              ? 'bg-purple-600 text-white'
              : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
          }`}
        >
          {t('trial.inputVoice')}
        </button>
      </div>
      {settings.inputMethod === 'midi' ? (
        <div className="space-y-2">
          <MidiDeviceSelector
            value={settings.selectedMidiDevice ?? currentDeviceId}
            onChange={(deviceId) => {
              updateSettings({ selectedMidiDevice: deviceId });
              setCurrentDeviceId(deviceId);
              selectNativeDevice(deviceId);
            }}
            className="w-full"
          />
          <p className="text-xs text-gray-400">
            {isConnected ? t('trial.inputMidiConnected') : t('trial.inputMidiDisconnected')}
          </p>
        </div>
      ) : null}
      <button
        type="button"
        onClick={onContinue}
        className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-500"
      >
        {t('trial.inputContinue')}
      </button>
    </section>
  );
};

export default CoachingTrialInputMethod;
