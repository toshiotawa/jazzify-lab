import React from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import type { WebKeyboardDisplayMode } from '@/utils/webKeyboardDisplayRange';

interface WebKeyboardDisplayModeSectionProps {
  isEnglishCopy: boolean;
}

export const WebKeyboardDisplayModeSection: React.FC<WebKeyboardDisplayModeSectionProps> = ({
  isEnglishCopy,
}) => {
  const profile = useAuthStore((state) => state.profile);
  const geoCountry = useGeoStore((state) => state.country);
  const resolvedLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale ?? null,
  });
  const effectiveLocale = isEnglishCopy && resolvedLocale === 'ja' ? 'en' : resolvedLocale;
  const { t } = useTranslation(effectiveLocale, 'settings');
  const { settings, updateSettings } = useGameStore();
  const currentMode = settings.webKeyboardDisplayMode ?? 'questionRangeFit';

  const setMode = (mode: WebKeyboardDisplayMode) => {
    updateSettings({ webKeyboardDisplayMode: mode });
  };

  return (
    <section className="space-y-3 rounded-xl border border-slate-700 bg-slate-800/60 p-4">
      <h3 className="text-sm font-semibold text-slate-100">
        {t('keyboard.title')}
      </h3>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          className={`btn btn-sm ${currentMode === 'questionRangeFit' ? 'btn-primary' : 'btn-ghost border border-slate-600'}`}
          onClick={() => setMode('questionRangeFit')}
        >
          {t('keyboard.fitRange')}
        </button>
        <button
          type="button"
          className={`btn btn-sm ${currentMode === 'full88' ? 'btn-primary' : 'btn-ghost border border-slate-600'}`}
          onClick={() => setMode('full88')}
        >
          {t('keyboard.full88')}
        </button>
      </div>
    </section>
  );
};
