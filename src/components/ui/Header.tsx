import React, { useState } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { useGeoStore } from '@/stores/geoStore';
import { dashboardPath } from '@/utils/appNavigation';
import { FaBars, FaTimes } from 'react-icons/fa';

const Header: React.FC = () => {
  const { user, profile } = useAuthStore();
  const geoCountry = useGeoStore(state => state.country);
  const [menuOpen, setMenuOpen] = useState(false);
  const locale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale ?? null,
  });
  const { t } = useTranslation(locale, 'common');
  // ログイン状態に移行したらゲストIDをクリーンアップ
  if (user) {
    try { localStorage.removeItem('guest_id'); } catch {}
  }

  return (
    <header className="w-full flex items-center justify-between px-4 py-2 bg-slate-900/70 backdrop-blur z-40">
      {/* Left: Top page button */}
      <button 
        onClick={() => window.location.href = '/'}
        className="text-xl font-bold text-white hover:text-blue-300 transition-colors"
      >
        JazzGame
      </button>

      {/* Desktop: Right buttons */}
      <div className="hidden md:flex items-center space-x-2">
          {!user && (
            <>
              <button className="btn btn-sm btn-primary text-sm px-3 py-1.5" onClick={()=>{location.hash='#login';}}>
                {t('auth.signUp')}
              </button>
              <button className="btn btn-sm btn-outline text-sm px-3 py-1.5" onClick={()=>{location.hash='#login';}}>
                {t('auth.logIn')}
              </button>
            </>
          )}
        {user && (
          <>
              <button className="btn btn-sm btn-primary text-sm px-3 py-1.5" onClick={()=>{location.href=dashboardPath()}}>
                {t('nav.dashboard')}
            </button>
            <button className="btn btn-sm text-sm px-3 py-1.5" onClick={()=>{location.href='/main/account'}}>
                {t('nav.account')}
            </button>
            
          </>
        )}
      </div>

      {/* Mobile: Menu button */}
      <button
        className="md:hidden p-2 text-white hover:text-blue-300 transition-colors"
        onClick={() => setMenuOpen(!menuOpen)}
        aria-label={t('common.menu')}
      >
        {menuOpen ? <FaTimes size={20} /> : <FaBars size={20} />}
      </button>

      {/* Mobile menu */}
      {menuOpen && (
        <div className="absolute top-full left-0 w-full bg-slate-900/95 backdrop-blur z-30 md:hidden">
          <div className="flex flex-col space-y-2 p-4">
            {!user && (
              <>
                  <button className="btn btn-sm btn-primary w-full text-left text-base" onClick={()=>{location.hash='#login'; setMenuOpen(false);}}>
                    {t('auth.signUp')}
                </button>
                  <button className="btn btn-sm btn-outline w-full text-left text-base" onClick={()=>{location.hash='#login'; setMenuOpen(false);}}>
                    {t('auth.logIn')}
                </button>
              </>
            )}
            {user && (
              <>
                  <button 
                    className="btn btn-sm btn-primary w-full text-left text-base" 
                    onClick={()=>{location.href=dashboardPath(); setMenuOpen(false);}}
                  >
                    {t('nav.dashboard')}
                  </button>
                  <button 
                    className="btn btn-sm w-full text-left text-base" 
                    onClick={()=>{location.href='/main/account'; setMenuOpen(false);}}
                  >
                    {t('nav.account')}
                  </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
};

export default Header;
