import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FaChevronRight } from 'react-icons/fa';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import {
  fetchCoachingLaunchModalEnabled,
} from '@/platform/supabaseCoachingHub';
import { fetchOwnCoachingEntitlementState } from '@/platform/supabaseCoaching';
import {
  canAccessCoaching,
  shouldShowCoachingLaunchModal,
} from '@/utils/coachingAccess';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { useGeoStore } from '@/stores/geoStore';

const SESSION_KEY = 'coaching_launch_modal_shown';

const readAlreadyShown = (): boolean => {
  if (typeof sessionStorage === 'undefined') {
    return false;
  }
  return sessionStorage.getItem(SESSION_KEY) === '1';
};

const markShown = (): void => {
  if (typeof sessionStorage === 'undefined') {
    return;
  }
  sessionStorage.setItem(SESSION_KEY, '1');
};

const CoachingLaunchModal: React.FC = () => {
  const [open, setOpen] = useState(false);
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((state) => state.country);
  const navigate = useNavigate();
  const audienceLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const { t } = useTranslation(audienceLocale, 'dashboard');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!profile?.id) {
        return;
      }
      try {
        const [enabled, entitlement] = await Promise.all([
          fetchCoachingLaunchModalEnabled(),
          fetchOwnCoachingEntitlementState(),
        ]);
        const canOpenCoaching =
          !entitlement.failed &&
          canAccessCoaching({
            isAdmin: profile.isAdmin,
            rank: profile.rank,
            coachingEntitlementState: entitlement.entitlementState,
          });
        const visible = shouldShowCoachingLaunchModal({
          enabled,
          canOpenCoaching,
          alreadyShown: readAlreadyShown(),
        });
        if (!cancelled && visible) {
          setOpen(true);
        }
      } catch {
        if (!cancelled) {
          setOpen(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profile?.id, profile?.isAdmin, profile?.rank]);

  const close = (): void => {
    markShown();
    setOpen(false);
  };

  const openCoaching = (): void => {
    markShown();
    setOpen(false);
    navigate('/main/coaching');
  };

  if (!open) {
    return null;
  }

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60" role="presentation">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label={t('coaching.closeDialog')}
        onClick={close}
      />
      <div
        className="relative mx-4 max-w-sm rounded-xl border border-slate-600 bg-slate-800 p-6 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="coaching-launch-modal-title"
      >
        <div className="mb-4 text-center">
          <h3 id="coaching-launch-modal-title" className="text-xl font-bold text-white">
            {t('coaching.launchTitle')}
          </h3>
          <p className="mt-2 text-sm text-gray-300">
            {t('coaching.launchBody')}
          </p>
        </div>
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={openCoaching}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-4 text-base font-bold text-white shadow-lg"
          >
            {t('coaching.open')}
            <FaChevronRight className="text-sm" aria-hidden />
          </button>
          <button
            type="button"
            onClick={close}
            className="w-full rounded-lg bg-slate-700/60 px-4 py-2 text-sm text-gray-400"
          >
            {t('coaching.later')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default CoachingLaunchModal;
