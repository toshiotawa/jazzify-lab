import React, { useEffect, useState } from 'react';
import { FaChevronRight } from 'react-icons/fa';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import { canAccessCoaching, canShowCoachingMenu } from '@/utils/coachingAccess';
import { fetchOwnCoachingEntitlementState } from '@/platform/supabaseCoaching';
import {
  fetchCoachingDashboardBanner,
  fetchCoachingSlideCatalogAudience,
  type CoachingDashboardBanner,
} from '@/platform/supabaseCoachingHub';

const CoachingBannerSection: React.FC = () => {
  const [banner, setBanner] = useState<CoachingDashboardBanner | null>(null);
  const [coachingSubscribed, setCoachingSubscribed] = useState(false);
  const [loading, setLoading] = useState(true);
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((s) => s.country);
  const navigate = useNavigate();
  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const locale = isEnglishCopy ? 'en' : 'ja';

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!profile?.id) {
        setBanner(null);
        setLoading(false);
        return;
      }
      try {
        const audience = await fetchCoachingSlideCatalogAudience();
        if (!canShowCoachingMenu({ isAdmin: profile.isAdmin, audience })) {
          if (!cancelled) {
            setBanner(null);
          }
          return;
        }
        const entitlement = await fetchOwnCoachingEntitlementState();
        const subscribed =
          !entitlement.failed &&
          canAccessCoaching({
            isAdmin: profile.isAdmin,
            rank: profile.rank,
            coachingEntitlementState: entitlement.entitlementState,
          });
        const data = await fetchCoachingDashboardBanner(
          'web',
          locale,
          subscribed ? 'subscribed' : 'unsubscribed',
        );
        if (!cancelled) {
          setCoachingSubscribed(subscribed);
          setBanner(data);
        }
      } catch {
        if (!cancelled) {
          setBanner(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [locale, profile?.id, profile?.isAdmin, profile?.rank]);

  if (loading || !banner) {
    return null;
  }

  const handleAction = (): void => {
    if (coachingSubscribed) {
      navigate('/main/coaching');
      return;
    }
    const target = banner.action_target;
    if (target.startsWith('http://') || target.startsWith('https://')) {
      window.open(target, '_blank', 'noopener,noreferrer');
      return;
    }
    navigate('/main/coaching');
  };

  return (
    <div className="bg-slate-800 rounded-lg border border-emerald-500/35 p-5">
      {banner.badge_text ? (
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300 mb-2">
          {banner.badge_text}
        </p>
      ) : null}
      <h3 className="text-base font-extrabold mb-2">{banner.title}</h3>
      <p className="text-sm text-gray-300 mb-3 whitespace-pre-line">{banner.body}</p>
      {!coachingSubscribed && /^https?:/.test(banner.action_target) && (
        <button type="button" className="mr-4 py-2 text-emerald-300 font-bold"
          onClick={() => navigate('/main/coaching')}>
          {isEnglishCopy ? 'Open coaching' : 'コーチングを開く'}
        </button>
      )}
      <button
        type="button"
        onClick={handleAction}
        className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition-colors"
      >
        <span>{!coachingSubscribed && !/^https?:/.test(banner.action_target)
          ? (isEnglishCopy ? 'Open coaching' : 'コーチングを開く')
          : banner.action_label}</span>
        <FaChevronRight className="text-xs" aria-hidden />
      </button>
    </div>
  );
};

export default CoachingBannerSection;