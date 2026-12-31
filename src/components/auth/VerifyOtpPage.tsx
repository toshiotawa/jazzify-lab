import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { useToast } from '@/stores/toastStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { useGeoStore } from '@/stores/geoStore';
import { safeAuthRedirect } from '@/utils/authRedirect';
import { navigateToDashboardPath } from '@/utils/appNavigation';
import { resolveCurrentGuestAuthHref } from '@/utils/appShell';
import { trackEvent } from '@/utils/analytics/ga';

const VerifyOtpPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { verifyOtp, loading, profile } = useAuthStore();
  const geoCountry = useGeoStore(state => state.country);
  const locale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const { t } = useTranslation(locale, 'common');
  
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');

  const searchParams = new URLSearchParams(location.search);
  const redirect = safeAuthRedirect(searchParams.get('redirect'));
  const authMode = searchParams.get('mode') === 'signup' ? 'signup' : 'login';

  useEffect(() => {
    const emailFromQuery = searchParams.get('email');
    if (emailFromQuery) {
      setEmail(emailFromQuery);
    } else {
      toast.error(t('auth.invalidAccess'));
      navigate(resolveCurrentGuestAuthHref('login'), { replace: true });
    }
  }, [location.search]);

  const handleVerifyOtp = async () => {
    if (otpCode.length !== 6) {
      return toast.error(t('auth.enterSixDigitCode'));
    }

    try {
      await verifyOtp(email, otpCode);
      if (authMode === 'signup') {
        trackEvent('signup_otp_verified', { method: 'email_otp' });
      }
      navigate(redirect || navigateToDashboardPath(), { replace: true });
    } catch {
      toast.error(t('auth.otpVerifyFailed'));
    }
  };

  const handleBack = () => {
    navigate(resolveCurrentGuestAuthHref(authMode, redirect || null));
  };

  if (!email) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-black text-white">
        <div className="flex flex-col items-center space-y-4">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-white"></div>
          <div>{t('common.loading')}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-black text-white p-4">
      <div className="w-full max-w-md space-y-6 bg-slate-800/60 p-6 rounded-lg">
        <div className="text-center">
          <h2 className="text-2xl font-bold">
            {t('auth.enterVerificationCodeTitle')}
          </h2>
          <p className="text-sm text-gray-300 mt-2">
            {t('auth.enterCodeSentTo', { email })}
          </p>
        </div>
        <input
          type="text"
          className="input input-bordered w-full text-center text-2xl tracking-widest"
          value={otpCode}
          onChange={e => {
            const value = e.target.value.replace(/[^0-9]/g, '');
            if (value.length <= 6) setOtpCode(value);
          }}
          placeholder="000000"
          maxLength={6}
          disabled={loading}
          aria-label={t('auth.verificationCodeLabel')}
        />
        <button
          className="btn btn-primary w-full"
          disabled={loading || otpCode.length !== 6}
          onClick={handleVerifyOtp}
        >
          {loading ? t('auth.verifying') : t('auth.verify')}
        </button>
        <button
          className="btn btn-ghost btn-sm w-full"
          onClick={handleBack}
        >
          {t('common.back')}
        </button>
      </div>
    </div>
  );
};

export default VerifyOtpPage;
