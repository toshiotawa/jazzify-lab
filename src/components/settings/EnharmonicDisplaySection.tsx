import React from 'react';
import { useAuthStore } from '@/stores/authStore';
import { useGameStore } from '@/stores/gameStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';

interface EnharmonicDisplaySectionProps {
  isEnglishCopy: boolean;
}

export const EnharmonicDisplaySection: React.FC<EnharmonicDisplaySectionProps> = ({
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
  const simpleDisplayMode = useGameStore((state) => state.settings.simpleDisplayMode);
  const updateSettings = useGameStore((state) => state.updateSettings);
  const updateSimpleEnharmonicDisplay = useAuthStore((state) => state.updateSimpleEnharmonicDisplay);

  const handleToggle = (enabled: boolean) => {
    updateSettings({ simpleDisplayMode: enabled });
    void updateSimpleEnharmonicDisplay(enabled);
  };

  return (
    <section className="space-y-4 rounded-xl border border-slate-700 bg-slate-800/60 p-4">
      <h3 className="text-sm font-semibold text-slate-100">
        {t('enharmonic.title')}
      </h3>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={simpleDisplayMode}
          onChange={(event) => handleToggle(event.target.checked)}
          className="mt-0.5 rounded border-gray-600 text-blue-600 focus:ring-blue-500"
        />
        <span className="space-y-1">
          <span className="block text-sm font-medium text-slate-100">
            {t('enharmonic.toggleLabel')}
          </span>
          <span className="block text-xs text-slate-400">
            {t('enharmonic.description')}
          </span>
        </span>
      </label>
    </section>
  );
};
