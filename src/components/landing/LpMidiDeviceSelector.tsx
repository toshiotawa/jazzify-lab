import React from 'react';
import { Link } from 'react-router-dom';
import { useMidiDevices } from '@/hooks/useMidiDevices';
import { useTranslation } from '@/i18n/useTranslation';
import { resolveAudienceLocale } from '@/utils/globalAudience';

interface LpMidiDeviceSelectorProps {
  value: string | null;
  onChange: (deviceId: string | null) => void;
  className?: string;
}

export const LpMidiDeviceSelector: React.FC<LpMidiDeviceSelectorProps> = ({
  value,
  onChange,
  className = '',
}) => {
  const { devices, isRefreshing, error, refreshDevices, selectNativeDevice, iosNative } = useMidiDevices();
  const audienceLocale = resolveAudienceLocale();
  const { t } = useTranslation(audienceLocale, 'common');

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
        <label htmlFor="lp-midi-device-select" className="block text-xs text-blue-200 mb-1">
          {t('lpMidi.device')}
        </label>
        <div className="flex gap-2">
          <select
            id="lp-midi-device-select"
            value={value || ''}
            onChange={(e) => handleDeviceChange(e.target.value || null)}
            className="select select-bordered select-sm flex-1 bg-gray-800 text-white border-blue-600 lp-mobile-select"
            disabled={isRefreshing}
          >
            <option value="">{t('lpMidi.none')}</option>
            {devices.map((device) => (
              <option key={device.id} value={device.id}>
                {`🎹 ${device.name}${!device.connected ? t('lpMidi.disconnected') : ''}`}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-xs btn-outline btn-blue"
            onClick={() => { void refreshDevices(); }}
            disabled={isRefreshing}
          >
            🔄 {t('lpMidi.rescan')}
          </button>
        </div>
      </div>

      <div className="text-xs text-blue-200 space-y-1">
        <div className="flex justify-between">
          <span>{t('lpMidi.devicesFound')}</span>
          <span className="font-mono">{devices.length}</span>
        </div>

        <div className="flex justify-between">
          <span>{t('lpMidi.status')}</span>
          {value ? (
            <span className="text-green-400">{t('lpMidi.selected')}</span>
          ) : (
            <span className="text-gray-400">{t('lpMidi.none')}</span>
          )}
        </div>

        {error && !iosNative && (
          <div className="text-red-400 text-xs mt-2 p-2 bg-red-900 bg-opacity-30 rounded">
            {(() => {
              const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
              const isIOS = /iPad|iPhone|iPod/.test(ua)
                || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
              if (isIOS) {
                return (
                  <div>
                    <div className="mb-1">{t('lpMidi.iosUnavailable')}</div>
                    <div className="mb-1">{t('lpMidi.iosUseApp')}</div>
                    <div>
                      <Link to="/help/ios-midi" className="underline text-blue-300">{t('lpMidi.iosGuide')}</Link>
                      <span className="mx-1">/</span>
                      <Link to="/contact" className="underline text-blue-300">{t('lpMidi.contact')}</Link>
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
