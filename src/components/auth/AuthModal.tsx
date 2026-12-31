import React, { useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import AuthLanding from '@/components/auth/AuthLanding';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import type { AuthModalMode } from '@/utils/appShell';

const readMode = (value: string | null): AuthModalMode | null =>
  value === 'login' || value === 'signup' ? value : null;

const AuthModal: React.FC = () => {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const locale = resolveAudienceLocale();
  const { t } = useTranslation(locale, 'common');
  const mode = readMode(params.get('auth'));

  const close = useCallback(() => {
    const next = new URLSearchParams(location.search);
    next.delete('auth');
    const search = next.toString();
    navigate({ pathname: location.pathname, search: search ? `?${search}` : '', hash: location.hash }, { replace: true });
  }, [location.hash, location.pathname, location.search, navigate]);

  if (!mode) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/70"
        aria-label={t('common.close')}
        onClick={close}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        className="relative z-[81] w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-900 text-white shadow-xl"
      >
        <div className="flex justify-end px-3 pt-3">
          <button type="button" className="btn btn-ghost btn-sm" onClick={close}>
            {t('common.close')}
          </button>
        </div>
        <AuthLanding key={mode} mode={mode} embedded onClose={close} />
      </div>
    </div>
  );
};

export default AuthModal;
