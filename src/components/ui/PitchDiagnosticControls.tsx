import { useState } from 'react';
import type { AppLocale } from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { PitchInputController } from '@/utils/PitchInputController';
import { pitchDiagnosticRecording } from '@/utils/pitchInput/pitchDiagnosticRecording';

export const PitchDiagnosticControls = ({
  isEnglishCopy,
  locale,
}: {
  isEnglishCopy: boolean;
  locale?: AppLocale;
}) => {
  const { t } = useTranslation(resolveFallbackAppLocale(isEnglishCopy, locale), 'common');
  const [recording, setRecording] = useState(pitchDiagnosticRecording.enabled);
  const [exporting, setExporting] = useState(false);
  return (
    <div className="space-y-2 border-t border-purple-800/40 pt-2">
      <p className="text-xs text-purple-200">
        {t('voice.diagTitle')}
        {recording ? t('voice.diagRecording') : ''}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded bg-purple-800 px-3 py-2 text-xs text-white"
          disabled={exporting}
          onClick={() => {
            PitchInputController.setDiagnosticRecording(!recording);
            setRecording(!recording);
          }}
        >
          {recording
            ? t('voice.diagStop')
            : t('voice.diagStart')}
        </button>
        <button
          type="button"
          className="rounded bg-slate-700 px-3 py-2 text-xs text-white disabled:opacity-50"
          disabled={exporting || !pitchDiagnosticRecording.hasRecording}
          onClick={async () => {
            setExporting(true);
            try {
              await PitchInputController.downloadDiagnostics();
            } finally {
              setExporting(false);
            }
          }}
        >
          {exporting
            ? t('common.saving')
            : t('voice.diagSave')}
        </button>
      </div>
      <p className="text-xs text-gray-400">
        {t('voice.diagHint')}
      </p>
    </div>
  );
};
