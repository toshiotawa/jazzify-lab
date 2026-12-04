import React, { useEffect, useState } from 'react';
import GameHeader from '@/components/ui/GameHeader';
import { useAppRouteOpen } from '@/hooks/useAppRouteOpen';
import { fetchCoachingSlideCatalogAudience } from '@/platform/supabaseCoachingHub';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { canShowCoachingMenu } from '@/utils/coachingAccess';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import { isIOSWebView } from '@/utils/iosbridge';

const CoachingInfoPage: React.FC = () => {
  const open = useAppRouteOpen({ hash: '#coaching-info', path: '/main/coaching-info' });
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((s) => s.country);
  const [menuVisible, setMenuVisible] = useState(false);
  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });

  useEffect(() => {
    if (!open || !profile?.id) {
      setMenuVisible(false);
      return;
    }
    let cancelled = false;
    void fetchCoachingSlideCatalogAudience().then((audience) => {
      if (!cancelled) {
        setMenuVisible(canShowCoachingMenu({ isAdmin: profile.isAdmin, audience }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, profile?.id, profile?.isAdmin]);

  if (!open || !menuVisible) {
    return null;
  }

  const applyLabel = isEnglishCopy ? 'Apply from Account' : 'アカウントから申し込む';

  return (
    <div className="w-full h-full flex flex-col bg-gradient-game text-white">
      <GameHeader />
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-2xl mx-auto space-y-4">
          <h1 className="text-2xl font-bold">
            {isEnglishCopy ? 'Personal coaching' : '個別コーチング'}
          </h1>
          <p className="text-sm text-gray-300 leading-relaxed">
            {isEnglishCopy
              ? 'Coaching gives you a clear daily plan, slide lessons, and messaging with your coach. Premium members can add the coaching option from Account on the web.'
              : 'コーチングでは「今日やること」、スライド教材、コーチとのメッセージが使えます。Premium会員の方は Web のアカウント画面からコーチングオプションをお申し込みいただけます。'}
          </p>
          {!isIOSWebView() ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                window.location.hash = '#account';
              }}
            >
              {applyLabel}
            </button>
          ) : (
            <p className="text-sm text-amber-200">
              {isEnglishCopy
                ? 'To subscribe, open jazzify.jp in your browser and go to Account.'
                : 'お申し込みはブラウザで jazzify.jp を開き、アカウント画面から行ってください。'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default CoachingInfoPage;