import type { GeoStatus } from '@/stores/geoStore';

/** 地域判定が未確定で Stripe / Lemon / 税ブロックを確定できない状態 */
export const isGeoBillingContextPending = (
  geoCountry: string | null,
  profileCountry: string | null | undefined,
  geoStatus: GeoStatus,
): boolean => {
  if (geoCountry) {
    return false;
  }
  if (profileCountry) {
    return false;
  }
  return geoStatus === 'idle' || geoStatus === 'loading';
};