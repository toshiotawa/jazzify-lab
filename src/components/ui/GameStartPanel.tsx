import React from 'react';
import { InputMethodSelector } from '@/components/ui/InputMethodSelector';
import { useVoiceNoteHeard } from '@/hooks/useVoiceNoteHeard';
import { useTranslation } from '@/i18n/useTranslation';
import type { AppLocale } from '@/i18n/locales';
import { useGameStore } from '@/stores/gameStore';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { cn } from '@/utils/cn';

interface GameStartPanelProps {
  readonly title: string;
  readonly detail?: string;
  readonly practiceMode: boolean;
  readonly canChangePracticeMode: boolean;
  readonly onPracticeModeChange: (practiceMode: boolean) => void;
  readonly startLabel: string;
  readonly startDisabled?: boolean;
  readonly onStart: () => void;
  readonly onBack?: () => void;
  readonly backLabel?: string;
  readonly midiDeviceId: string | null;
  readonly onMidiDeviceChange: (deviceId: string | null) => void;
  readonly isMidiConnected: boolean;
  readonly isEnglishCopy: boolean;
  readonly locale?: AppLocale;
}

export const GameStartPanel: React.FC<GameStartPanelProps> = ({
  title,
  detail,
  practiceMode,
  canChangePracticeMode,
  onPracticeModeChange,
  startLabel,
  startDisabled = false,
  onStart,
  onBack,
  backLabel,
  midiDeviceId,
  onMidiDeviceChange,
  isMidiConnected,
  isEnglishCopy,
  locale,
}) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const { t } = useTranslation(resolvedLocale, 'game');
  const inputMethod = useGameStore((state) => state.settings.inputMethod);
  const noteHeard = useVoiceNoteHeard();
  const voiceStartBlocked = inputMethod === 'voice' && !noteHeard;
  return (
    <div className="absolute inset-0 z-50 overflow-y-auto bg-slate-950/80">
      <div className="flex min-h-full justify-center px-4 py-6">
        <div className="my-auto w-full max-w-md rounded-2xl border border-white/15 bg-slate-900/95 p-5 text-left shadow-2xl">
          <h2 className="text-center text-lg font-bold text-white">{title}</h2>
          {detail ? (
            <p className="mt-1 text-center text-sm text-slate-300">{detail}</p>
          ) : null}

          {canChangePracticeMode ? (
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                aria-pressed={!practiceMode}
                className={cn(
                  'flex-1 rounded-lg px-3 py-2 text-sm font-bold',
                  !practiceMode ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-200',
                )}
                onClick={() => onPracticeModeChange(false)}
              >
                {t('controls.performance')}
              </button>
              <button
                type="button"
                aria-pressed={practiceMode}
                className={cn(
                  'flex-1 rounded-lg px-3 py-2 text-sm font-bold',
                  practiceMode ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-200',
                )}
                onClick={() => onPracticeModeChange(true)}
              >
                {t('controls.practice')}
              </button>
            </div>
          ) : null}

          <div className="mt-4">
            <InputMethodSelector
              midiDeviceId={midiDeviceId}
              onMidiDeviceChange={onMidiDeviceChange}
              isMidiConnected={isMidiConnected}
            />
          </div>

          <button
            type="button"
            disabled={startDisabled || voiceStartBlocked}
            className="mt-5 w-full rounded-xl bg-emerald-500 px-6 py-3 text-lg font-bold text-slate-950 disabled:opacity-50"
            onClick={onStart}
          >
            {startLabel}
          </button>
          {onBack && backLabel ? (
            <button
              type="button"
              className="mt-3 w-full rounded-lg px-4 py-2 text-sm text-slate-300"
              onClick={onBack}
            >
              {backLabel}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};
