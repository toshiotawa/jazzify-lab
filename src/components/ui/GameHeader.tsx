import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { useGeoStore } from '@/stores/geoStore';
import { FaUserCircle } from 'react-icons/fa';
import { isIOSWebView, sendGameCallback } from '@/utils/iosbridge';
import PaymentIssueBanner from '@/components/ui/PaymentIssueBanner';
import { cn } from '@/utils/cn';

const GameHeader: React.FC = () => {
  const { user, profile } = useAuthStore();
  const { pathname } = useLocation();
  const page = pathname.replace(/\/+$/, '');
  const coachingInfo = page === '/main/coaching-info';
  const myPage = page === '/main/mypage';
  const showTabs = user && !isIOSWebView() && (
    page === '/main/dashboard' || page === '/main/coaching' || coachingInfo ||
    page === '/main/account' || myPage
  );
  const geoCountry = useGeoStore((state) => state.country);
  const locale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale ?? null,
  });
  const { t } = useTranslation(locale, 'common');

  return (
    <>
      <header className="flex-shrink-0 bg-game-surface border-b border-gray-700 px-3 py-1 z-[60]">
        <div className="flex justify-between items-center gap-2">
          <div className="flex-1 min-w-0 flex items-center space-x-1 sm:space-x-2 overflow-x-auto whitespace-nowrap pr-2 scrollbar-thin scrollbar-thumb-slate-600 scrollbar-track-transparent">
            <NavPathButton path="/main/dashboard" onIos={() => sendGameCallback('gameEnd')}>
              {t('nav.home')}
            </NavPathButton>
            {showTabs && (
              <>
                <NavPathButton path="/main/coaching" relatedPage={coachingInfo}>
                  {t('membership.coaching')}
                </NavPathButton>
                <NavPathButton path="/main/account" relatedPage={myPage}>
                  {t('nav.account')}
                </NavPathButton>
              </>
            )}
          </div>
          {!showTabs && <HeaderRightControls accountLabel={t('nav.account')} />}
        </div>
      </header>
      <PaymentIssueBanner />
    </>
  );
};

interface NavPathButtonProps {
  path: string;
  children: React.ReactNode;
  relatedPage?: boolean;
  onIos?: () => void;
}

const NavPathButton: React.FC<NavPathButtonProps> = ({ path, children, onIos, relatedPage = false }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const current = location.pathname.replace(/\/+$/, '') === path;
  const active = relatedPage || current || location.pathname.startsWith(`${path}/`);

  return (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      className={cn(
        'px-2 py-1 text-xs sm:text-sm whitespace-nowrap font-accent font-bold',
        active ? 'tab-active' : 'tab-inactive',
      )}
      onClick={() => {
        if (isIOSWebView() && onIos) {
          onIos();
          return;
        }
        if (!current) navigate(path);
      }}
    >
      {children}
    </button>
  );
};

interface HeaderRightControlsProps {
  accountLabel: string;
}

const HeaderRightControls: React.FC<HeaderRightControlsProps> = ({ accountLabel }) => {
  const { user } = useAuthStore();
  const navigate = useNavigate();

  return (
    <div className="flex items-center space-x-2 sm:space-x-4 flex-shrink-0 whitespace-nowrap">
      {user ? (
        <>
          <button
            type="button"
            className="sm:hidden p-2 text-white hover:text-primary-400 transition-colors"
            aria-label={accountLabel}
            onClick={() => navigate('/main/account')}
          >
            <FaUserCircle size={24} />
          </button>
          <button
            type="button"
            className="hidden sm:inline-flex btn btn-sm btn-primary font-accent font-bold"
            onClick={() => navigate('/main/account')}
          >
            {accountLabel}
          </button>
        </>
      ) : null}
    </div>
  );
};

export default GameHeader;
