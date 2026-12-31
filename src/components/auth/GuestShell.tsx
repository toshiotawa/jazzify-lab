import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import GameHeader from '@/components/ui/GameHeader';
import CoachingPage from '@/components/coaching/CoachingPage';
import { Instrument } from '@/components/phraseLibrary/PhraseList';
import { LOCALE_CONFIGS, PUBLISHED_LOCALES, type AppLocale } from '@/i18n/locales';
import { persistPreferredLocale, resolveAudienceLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { useGeoStore } from '@/stores/geoStore';
import { ACCOUNT_HOME_PATH } from '@/utils/appShell';

const GuestShell: React.FC = () => {
  const { pathname } = useLocation();
  const ensureCountry = useGeoStore((state) => state.ensureCountry);
  useEffect(() => {
    void ensureCountry();
  }, [ensureCountry]);
  const page = pathname.replace(/\/+$/, '');
  if (page === ACCOUNT_HOME_PATH) return <GuestAccountPage />;
  return <CoachingPage />;
};

const GuestAccountPage: React.FC = () => {
  const locale = resolveAudienceLocale();
  const { t } = useTranslation(locale, 'common');
  const { t: tAccount } = useTranslation(locale, 'account');
  const { t: tBilling } = useTranslation(locale, 'billing');
  const navigate = useNavigate();
  const location = useLocation();
  const [restoreHint, setRestoreHint] = useState(false);

  const openLogin = (): void => {
    const params = new URLSearchParams(location.search);
    params.set('auth', 'login');
    navigate({ pathname: ACCOUNT_HOME_PATH, search: `?${params.toString()}` });
  };

  const changeLocale = (next: AppLocale): void => {
    persistPreferredLocale(next);
    window.location.assign(`${ACCOUNT_HOME_PATH}?lang=${next}`);
  };

  return (
    <main className="flex h-[100dvh] flex-col bg-slate-950 text-white">
      <GameHeader />
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl space-y-6 px-4 py-8">
          <h1 className="text-2xl font-bold">{t('nav.account')}</h1>
          <label className="block space-y-2">
            <span className="text-sm text-slate-300">{t('account.languageLabel')}</span>
            <select
              className="w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-2"
              value={locale}
              onChange={(event) => {
                const next = PUBLISHED_LOCALES.find((item) => item === event.target.value);
                if (next) changeLocale(next);
              }}
            >
              {PUBLISHED_LOCALES.map((item) => (
                <option key={item} value={item}>{LOCALE_CONFIGS[item].nativeName}</option>
              ))}
            </select>
          </label>
          <div className="space-y-2">
            <p className="text-sm text-slate-300">{t('auth.primaryInstrument')}</p>
            <Instrument locale={locale} />
          </div>
          <button
            type="button"
            className="block w-full rounded-xl bg-teal-300 px-5 py-3 text-center font-bold text-slate-950 hover:bg-teal-200"
            onClick={openLogin}
          >
            {t('auth.logIn')}
          </button>
          <button
            type="button"
            className="block w-full rounded-xl border border-slate-600 px-5 py-3 text-center font-semibold hover:bg-slate-800"
            onClick={() => setRestoreHint(true)}
          >
            {tBilling('sub.restorePurchases')}
          </button>
          {restoreHint && <p className="text-sm text-slate-400">{t('guest.restoreHint')}</p>}
          <div className="flex gap-4 text-sm text-slate-400">
            <Link to="/terms">{tAccount('profile.termsLink')}</Link>
            <Link to="/privacy">{tAccount('profile.privacyLink')}</Link>
          </div>
        </div>
      </div>
    </main>
  );
};

export default GuestShell;
