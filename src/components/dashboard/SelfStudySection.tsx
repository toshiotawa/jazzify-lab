import React from 'react';
import { FaBook, FaDumbbell, FaGamepad } from 'react-icons/fa';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { isIOSWebView } from '@/utils/iosbridge';

const ITEMS = [
  { path: '/main/courses', hash: '#courses', labelKey: 'selfStudy.quests', icon: FaBook },
  { path: '/main/play', hash: '#play', labelKey: 'selfStudy.phrase', icon: FaGamepad },
  { path: '/main/play/training', hash: '#training', labelKey: 'selfStudy.training', icon: FaDumbbell },
] as const;

const SelfStudySection: React.FC = () => {
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((s) => s.country);
  const navigate = useNavigate();
  const audienceLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const { t } = useTranslation(audienceLocale, 'dashboard');

  const open = (path: string, hash: string): void => {
    if (isIOSWebView()) {
      window.location.hash = hash;
      return;
    }
    navigate(path);
  };

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold text-white">{t('selfStudy.title')}</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => open(item.path, item.hash)}
              className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-800 px-4 py-4 text-left hover:border-slate-500"
            >
              <Icon className="h-5 w-5 text-violet-300" aria-hidden />
              <span className="font-semibold text-white">{t(item.labelKey)}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};

export default SelfStudySection;
