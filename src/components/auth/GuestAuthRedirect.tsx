import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { safeAuthRedirect } from '@/utils/authRedirect';
import { resolveCurrentAppHomePath, resolveCurrentGuestAuthHref, type AuthModalMode } from '@/utils/appShell';

interface GuestAuthRedirectProps {
  mode: AuthModalMode;
}

const GuestAuthRedirect: React.FC<GuestAuthRedirectProps> = ({ mode }) => {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const redirect = safeAuthRedirect(new URLSearchParams(location.search).get('redirect'));

  if (user) {
    return <Navigate to={redirect || resolveCurrentAppHomePath()} replace />;
  }

  return <Navigate to={resolveCurrentGuestAuthHref(mode, redirect || null)} replace />;
};

export default GuestAuthRedirect;
