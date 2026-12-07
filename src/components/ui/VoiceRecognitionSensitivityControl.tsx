import { useGameStore } from '@/stores/gameStore';

export const VoiceRecognitionSensitivityControl = ({ isEnglishCopy }: { isEnglishCopy: boolean }) => {
  const sensitivity = useGameStore((state) => state.settings.voiceSensitivity ?? 3);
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
          max={5}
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
          ? 'Recommended: 3. Higher values detect quieter notes; 5 is the most sensitive and may pick up noise.'
          : 'おすすめ: 3。高いほど小さな音でも反応します。5 は最も高く、雑音も拾いやすいです。'}
      </p>
    </div>
  );
};