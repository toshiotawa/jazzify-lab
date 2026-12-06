import { useSyncExternalStore } from 'react';
import { useGameStore } from '@/stores/gameStore';
import {
  getVoiceInputRuntimeStatus,
  subscribeVoiceInputRuntimeStatus,
} from '@/utils/pitchInput/voiceInputRuntimeStatus';
import { normalizeVoiceInputChannel } from '@/utils/pitchInput/voiceMicrophoneSupport';

export const VoiceInputChannelControl = ({ isEnglishCopy }: { isEnglishCopy: boolean }) => {
  const inputChannel = normalizeVoiceInputChannel(
    useGameStore((state) => state.settings.voiceInputChannel ?? 1),
  );
  const echoCancellation = useGameStore((state) => state.settings.voiceEchoCancellation ?? true);
  const updateSettings = useGameStore((state) => state.updateSettings);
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
      return isEnglishCopy ? 'Input 1 / Left (mono supported)' : '入力1 / 左（モノラルにも対応）';
    }
    if (ch === 2) {
      return isEnglishCopy ? 'Input 2 / Right (2+ ch interface)' : '入力2 / 右（2ch以上のI/F向け）';
    }
    return isEnglishCopy ? `Input ${ch} (multi-channel interface)` : `入力${ch}（多チャンネルI/F向け）`;
  };

  return (
    <div className="space-y-1">
      <label className="block text-sm text-purple-200">
        <span>{isEnglishCopy ? 'Microphone input channel' : 'マイク入力チャンネル'}</span>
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
          {isEnglishCopy
            ? `Detected: ${runtimeStatus.detectedChannelCount} ch${runtimeStatus.sampleRate ? ` (${Math.round(runtimeStatus.sampleRate / 100) / 10} kHz)` : ''}`
            : `検出チャンネル数: ${runtimeStatus.detectedChannelCount}ch${runtimeStatus.sampleRate ? `（${Math.round(runtimeStatus.sampleRate / 100) / 10} kHz）` : ''}`}
        </p>
      )}
      {inputChannel > 1 && echoCancellation && (
        <p className="text-xs text-amber-300">
          {isEnglishCopy
            ? 'Echo cancellation is automatically bypassed for Input 2+ so the browser preserves independent audio interface channels.'
            : '入力2以降を選択時は、オーディオインターフェースの独立チャンネルを維持するためエコーキャンセルが自動で無効化されます。'}
        </p>
      )}
      {runtimeStatus.lastError && (
        <p className="text-xs text-red-400">
          {runtimeStatus.lastError}
        </p>
      )}
      <p className="text-xs text-gray-400">
        {isEnglishCopy
          ? 'Select the channel carrying your instrument. Changing it reconnects the microphone. The device routing determines which physical input reaches each channel.'
          : '演奏音の入るチャンネルを選択してください。変更するとマイクを再接続します。物理入力との対応は機器のルーティングによります。'}
      </p>
    </div>
  );
};
