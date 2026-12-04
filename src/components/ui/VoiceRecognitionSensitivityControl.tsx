import { useGameStore } from '@/stores/gameStore';

export const VoiceRecognitionSensitivityControl = ({ isEnglishCopy }: { isEnglishCopy: boolean }) => {
  const sensitivity = useGameStore((state) => state.settings.voiceSensitivity ?? 5);
  const updateSettings = useGameStore((state) => state.updateSettings);

  return (
    <div className="space-y-1">
      <label className="flex items-center justify-between gap-3 text-sm text-purple-200">
        <span>
          {isEnglishCopy ? `Recognition sensitivity: ${sensitivity}` : `認識感度: ${sensitivity}`}
        </span>
        <input
          type="range"
          min={1}
          max={10}
          step={1}
          aria-label={isEnglishCopy ? 'Recognition sensitivity' : '認識感度'}
          className="range range-primary range-xs w-28"
          value={sensitivity}
          onChange={(event) => {
            const level = Math.round(Number(event.target.value));
            updateSettings({ voiceSensitivity: level });
          }}
        />
      </label>
      <p className="text-xs text-gray-400">
        {isEnglishCopy
          ? 'Higher values detect quieter notes. Too high may pick up noise.'
          : '高いほど小さな音でも反応します。上げすぎると雑音を拾います。'}
      </p>
    </div>
  );
};