import React, { useEffect } from 'react';
import { useTranslation } from '@/i18n/useTranslation';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { useMissionStore } from '@/stores/missionStore';
import ChallengeCard from './ChallengeCard';
import { useAuthStore } from '@/stores/authStore';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import { useGeoStore } from '@/stores/geoStore';

const ChallengeBoard: React.FC = () => {
  const { monthly, progress, loading, fetchAll } = useMissionStore();
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore(state => state.country);
  const isEnglishCopy = shouldUseEnglishCopy({ rank: profile?.rank, country: profile?.country ?? geoCountry, preferredLocale: profile?.preferred_locale });
  const audienceLocale = resolveAudienceLocale({ rank: profile?.rank, country: profile?.country ?? geoCountry, preferredLocale: profile?.preferred_locale });
  const { t } = useTranslation(audienceLocale, 'learning');
  
  useEffect(() => {
    if (monthly.length === 0 && !loading) {
      void fetchAll();
    }
  }, [monthly.length, loading]);

  if (loading) return <p className="text-center text-gray-400">{t('courses.loading')}</p>;

  return (
    <div className="space-y-6">
      <section>
        <h3 className="font-bold mb-2 text-lg">{t('missions.monthlyTitle')}</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {monthly.map(m => <ChallengeCard key={m.id} mission={m} progress={progress[m.id]} />)}
        </div>
      </section>
    </div>
  );
};
export default ChallengeBoard;
