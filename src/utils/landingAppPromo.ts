import { resolveSignupDeviceContext } from '@/utils/analytics/deviceContext';

export type LandingAppPromoKind = 'ios' | 'mac';

export const resolveLandingAppPromoKind = (
  userAgent = '',
  maxTouchPoints = 0,
): LandingAppPromoKind | null => {
  const device = resolveSignupDeviceContext(userAgent, maxTouchPoints);
  if (device.signup_os === 'ios') {
    return 'ios';
  }
  if (device.signup_os === 'macos') {
    return 'mac';
  }
  return null;
};

export const resolveCurrentLandingAppPromoKind = (): LandingAppPromoKind | null => {
  if (typeof navigator === 'undefined') {
    return null;
  }
  return resolveLandingAppPromoKind(navigator.userAgent, navigator.maxTouchPoints);
};
