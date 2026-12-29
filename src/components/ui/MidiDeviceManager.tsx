/**
 * MIDIデバイス管理コンポーネントとカスタムフック
 * リアルタイムデバイス検出・接続管理機能
 * 
 * AudioDeviceSelector: 音声入力デバイス選択コンポーネント
 */

import React, { useState, useEffect, useCallback, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { PitchInputController } from '@/utils/PitchInputController';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { translate } from '@/i18n';
import { useTranslation } from '@/i18n/useTranslation';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { useMidiDevices } from '@/hooks/useMidiDevices';
import { isIOSWebView } from '@/utils/iosbridge';
import {
  getVoiceInputRuntimeStatus,
  subscribeVoiceInputRuntimeStatus,
} from '@/utils/pitchInput/voiceInputRuntimeStatus';

export { useMidiDevices } from '@/hooks/useMidiDevices';

// MIDIデバイス選択コンポーネント
interface MidiDeviceSelectorProps {
  value: string | null;
  onChange: (deviceId: string | null) => void;
  className?: string;
}

export const MidiDeviceSelector: React.FC<MidiDeviceSelectorProps> = ({
  value,
  onChange,
  className = ''
}) => {
  const { devices, isRefreshing, error, refreshDevices, selectNativeDevice, iosNative } = useMidiDevices();
  const profile = useAuthStore((s) => s.profile);
  const geoCountry = useGeoStore((s) => s.country);
  const audienceLocale = resolveAudienceLocale({ rank: profile?.rank, country: profile?.country ?? geoCountry, preferredLocale: profile?.preferred_locale });
  const { t } = useTranslation(audienceLocale, 'settings');

  const handleDeviceChange = (newDeviceId: string | null) => {
    selectNativeDevice(newDeviceId);
    if (newDeviceId && newDeviceId === value) {
      onChange(null);
      setTimeout(() => {
        onChange(newDeviceId);
      }, 100);
    } else {
      onChange(newDeviceId);
    }
  };

  return (
    <div className={`space-y-3 ${className}`}>
      <div>
        <label htmlFor="midi-device-select" className="block text-xs text-blue-200 mb-1">
          {t('midi.deviceLabel')}
        </label>
        <div className="flex gap-2">
          <select
            id="midi-device-select"
            value={value || ''}
            onChange={(e) => handleDeviceChange(e.target.value || null)}
            className="select select-bordered select-sm flex-1 bg-gray-800 text-white border-blue-600 lp-mobile-select"
            disabled={isRefreshing}
          >
            <option value="">{t('midi.none')}</option>
            {devices.map((device) => (
              <option key={device.id} value={device.id}>
                {`🎹 ${device.name}${!device.connected ? t('midi.disconnectedSuffix') : ''}`}
              </option>
            ))}
          </select>
          
          <button 
            className="btn btn-xs btn-outline btn-blue"
            onClick={refreshDevices}
            disabled={isRefreshing}
          >
            🔄 {t('midi.rescan')}
          </button>
        </div>
      </div>

      <div className="text-xs text-blue-200 space-y-1">
        <div className="flex justify-between">
          <span>{t('midi.devicesFound')}</span>
          <span className="font-mono">{devices.length}</span>
        </div>
        
        <div className="flex justify-between">
          <span>{t('midi.statusLabel')}</span>
          {value ? (
            <span className="text-green-400">{t('midi.selected')}</span>
          ) : (
            <span className="text-gray-400">{t('midi.none')}</span>
          )}
        </div>
        
        {error && !iosNative && (
          <div className="text-red-400 text-xs mt-2 p-2 bg-red-900 bg-opacity-30 rounded">
            {(() => {
              const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
              const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && (navigator as any).maxTouchPoints > 1);
              if (isIOS) {
                return (
                  <div>
                    <div className="mb-1">{t('midi.iosBrowserUnsupported')}</div>
                    <div className="mb-1">{t('midi.iosUseApp')}</div>
                    <div>
                      <Link to="/help/ios-midi" className="underline text-blue-300">{t('midi.connectionGuide')}</Link>
                      <span className="mx-1">/</span>
                      <Link to="/contact" className="underline text-blue-300">{t('midi.contact')}</Link>
                    </div>
                  </div>
                );
              }
              return (
                <div>❌ {error}</div>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
};

// ===== Audio Device (Voice Input) =====

interface AudioDevice {
  deviceId: string;
  label: string;
}

// オーディオデバイス管理用カスタムフック
export const useAudioDevices = () => {
  const [devices, setDevices] = useState<AudioDevice[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSupported, setIsSupported] = useState(true);

  // デバイス一覧を取得
  const refreshDevices = useCallback(async (options?: { requestPermission?: boolean }) => {
    setIsRefreshing(true);
    setError(null);

    try {
      if (!PitchInputController.isSupported()) {
        setIsSupported(false);
        throw new Error(
          translate(resolveAudienceLocale(), 'settings', 'midi.voiceNotSupported')
        );
      }

      const deviceList = await PitchInputController.getAudioDevices({
        requestPermission: options?.requestPermission,
      });

      setDevices(deviceList);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error occurred';
      setError(errorMessage);
      setDevices([]);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  // 初回ロード時にデバイス一覧を取得
  useEffect(() => {
    if (PitchInputController.isSupported()) {
      refreshDevices({ requestPermission: false });
    } else {
      setIsSupported(false);
      setError(
        translate(resolveAudienceLocale(), 'settings', 'midi.voiceNotSupported')
      );
    }
  }, [refreshDevices]);

  // デバイス変更イベントの監視
  useEffect(() => {
    if (!navigator.mediaDevices) return;

    const handleDeviceChange = () => {
      void refreshDevices();
    };

    navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange);
    };
  }, [refreshDevices]);

  return {
    devices,
    isRefreshing,
    error,
    isSupported,
    refreshDevices
  };
};

// 音声入力デバイス選択コンポーネント
interface AudioDeviceSelectorProps {
  value: string | null;
  onChange: (deviceId: string | null) => void;
  className?: string;
  compact?: boolean;
  selectId?: string;
}

export const AudioDeviceSelector: React.FC<AudioDeviceSelectorProps> = ({
  value,
  onChange,
  className = '',
  compact = false,
  selectId = 'audio-device-select',
}) => {
  const { devices, isRefreshing, error, isSupported, refreshDevices } = useAudioDevices();
  const runtimeStatus = useSyncExternalStore(
    subscribeVoiceInputRuntimeStatus,
    getVoiceInputRuntimeStatus,
    getVoiceInputRuntimeStatus,
  );
  const profile = useAuthStore((s) => s.profile);
  const geoCountry = useGeoStore((s) => s.country);
  const audienceLocale = resolveAudienceLocale({ rank: profile?.rank, country: profile?.country ?? geoCountry, preferredLocale: profile?.preferred_locale });
  const { t } = useTranslation(audienceLocale, 'settings');

  const handleDeviceChange = async (newDeviceId: string | null) => {
    if (!newDeviceId) {
      onChange(null);
      return;
    }

    if (!PitchInputController.isPermissionGranted()) {
      const permissionOk = await PitchInputController.requestMicrophonePermission(
        newDeviceId === 'default' ? undefined : newDeviceId,
      );
      if (!permissionOk) {
        return;
      }
      PitchInputController.releaseCachedStream();
      void refreshDevices({ requestPermission: false });
    }

    if (newDeviceId && newDeviceId === value) {
      onChange(null);
      setTimeout(() => {
        onChange(newDeviceId);
      }, 100);
    } else {
      onChange(newDeviceId);
    }
  };

  useEffect(() => {
    if (!runtimeStatus.connected) {
      return;
    }
    void refreshDevices({ requestPermission: false });
  }, [refreshDevices, runtimeStatus.connected]);

  return (
    <div className={`space-y-3 ${className}`}>
      <div>
        <label htmlFor={selectId} className="block text-xs text-purple-200 mb-1">
          {t('midi.microphoneLabel')}
        </label>
        <div className="flex gap-2">
          <select
            id={selectId}
            value={value || (compact ? 'default' : '')}
            onChange={(e) => void handleDeviceChange(e.target.value || null)}
            className="select select-bordered select-sm flex-1 bg-gray-800 text-white border-purple-600 lp-mobile-select"
            disabled={isRefreshing || !isSupported}
          >
            {compact ? null : <option value="">{t('midi.micOff')}</option>}
            <option value="default">{t('midi.default')}</option>
            {devices
              .filter((device) => device.deviceId !== 'default' && device.deviceId !== '')
              .map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {`🎤 ${device.label}`}
                </option>
              ))}
          </select>

          <button
            className="btn btn-xs btn-outline btn-purple"
            onClick={() => {
              void refreshDevices({ requestPermission: true });
            }}
            disabled={isRefreshing || !isSupported}
          >
            🔄 {t('midi.rescan')}
          </button>
        </div>
      </div>

      <div className="text-xs text-purple-200 space-y-1">
        {compact ? null : (
          <>
            <div className="flex justify-between">
              <span>{t('midi.devicesFound')}</span>
              <span className="font-mono">{devices.length}</span>
            </div>

            <div className="flex justify-between">
              <span>{t('midi.statusLabel')}</span>
              {value ? (
                <span className="text-green-400">{t('midi.selected')}</span>
              ) : (
                <span className="text-gray-400">{t('midi.disconnected')}</span>
              )}
            </div>
          </>
        )}

        {PitchInputController.isIOS() && (
          <div className="text-yellow-400 text-xs mt-2 p-2 bg-yellow-900 bg-opacity-30 rounded">
            {t('midi.iosMicPermissionNote')}
          </div>
        )}

        {PitchInputController.isSafariDesktop() && (
          <div className="text-yellow-400 text-xs mt-2 p-2 bg-yellow-900 bg-opacity-30 rounded">
            {t('midi.safariMicNote')}
          </div>
        )}

        {(error || runtimeStatus.lastError) && (
          <div className="text-red-400 text-xs mt-2 p-2 bg-red-900 bg-opacity-30 rounded">
            ❌ {error || runtimeStatus.lastError}
          </div>
        )}
      </div>
    </div>
  );
};

// ===== Audio Output Device (Playback) =====

interface AudioOutputDevice {
  deviceId: string;
  label: string;
}

const isAudioOutputSelectionSupported = (): boolean => {
  if (typeof window === 'undefined') {
    return false;
  }
  const maybeAudioContext = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (maybeAudioContext && 'setSinkId' in maybeAudioContext.prototype) {
    return true;
  }
  return false;
};

export const useAudioOutputDevices = () => {
  const [devices, setDevices] = useState<AudioOutputDevice[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshDevices = useCallback(async () => {
    setIsRefreshing(true);
    setError(null);

    try {
      if (!navigator.mediaDevices?.enumerateDevices) {
        throw new Error(
          translate(resolveAudienceLocale(), 'settings', 'midi.deviceEnumUnsupported')
        );
      }
      const list = await navigator.mediaDevices.enumerateDevices();
      const outputs = list
        .filter((device) => device.kind === 'audiooutput')
        .map((device, idx) => ({
          deviceId: device.deviceId,
          label: device.label || `Speaker ${idx + 1}`
        }));
      setDevices(outputs);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error occurred';
      setError(errorMessage);
      setDevices([]);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refreshDevices();
  }, [refreshDevices]);

  useEffect(() => {
    if (!navigator.mediaDevices) return;
    const handleDeviceChange = () => {
      void refreshDevices();
    };
    navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange);
    };
  }, [refreshDevices]);

  return {
    devices,
    isRefreshing,
    error,
    refreshDevices,
    isSupported: isAudioOutputSelectionSupported()
  };
};

interface AudioOutputDeviceSelectorProps {
  value: string | null;
  onChange: (deviceId: string | null) => void;
  className?: string;
}

export const AudioOutputDeviceSelector: React.FC<AudioOutputDeviceSelectorProps> = ({
  value,
  onChange,
  className = ''
}) => {
  const { devices, isRefreshing, error, refreshDevices, isSupported } = useAudioOutputDevices();
  const profile = useAuthStore((s) => s.profile);
  const geoCountry = useGeoStore((s) => s.country);
  const audienceLocale = resolveAudienceLocale({ rank: profile?.rank, country: profile?.country ?? geoCountry, preferredLocale: profile?.preferred_locale });
  const { t } = useTranslation(audienceLocale, 'settings');

  return (
    <div className={`space-y-3 ${className}`}>
      <div>
        <label htmlFor="audio-output-device-select" className="block text-xs text-slate-200 mb-1">
          {t('midi.outputDeviceLabel')}
        </label>
        <div className="flex gap-2">
          <select
            id="audio-output-device-select"
            value={value || 'default'}
            onChange={(e) => onChange(e.target.value || null)}
            className="select select-bordered select-sm flex-1 bg-gray-800 text-white border-slate-600 lp-mobile-select"
            disabled={isRefreshing || !isSupported}
          >
            <option value="default">{t('midi.systemDefault')}</option>
            {devices
              .filter((d) => d.deviceId !== 'default')
              .map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {`🔈 ${device.label}`}
                </option>
              ))}
          </select>
          <button
            className="btn btn-xs btn-outline btn-slate"
            onClick={() => void refreshDevices()}
            disabled={isRefreshing}
          >
            🔄 {t('midi.rescan')}
          </button>
        </div>
      </div>

      <div className="text-xs text-slate-200 space-y-1">
        <div className="flex justify-between">
          <span>{t('midi.devicesFound')}</span>
          <span className="font-mono">{devices.length}</span>
        </div>
        <div className="flex justify-between">
          <span>{t('midi.compatibilityLabel')}</span>
          {isSupported ? (
            <span className="text-green-400">{t('midi.supported')}</span>
          ) : (
            <span className="text-gray-400">{t('midi.notSupported')}</span>
          )}
        </div>

        {!isSupported && !isIOSWebView() && (
          <div className="text-yellow-400 text-xs mt-2 p-2 bg-yellow-900 bg-opacity-30 rounded">
            {t('midi.outputUnavailable')}
          </div>
        )}

        {error && (
          <div className="text-red-400 text-xs mt-2 p-2 bg-red-900 bg-opacity-30 rounded">
            ❌ {error}
          </div>
        )}
      </div>
    </div>
  );
};
