/** 国内はレッスン（ライブラリ＋レッスン）、海外はライブラリだけを新規販売する。 */
export type SalesPlan = 'lesson' | 'library';

interface SalesRegionInput {
  country?: string | null;
  geoCountry?: string | null;
  billing_currency?: string | null;
}

const JAPAN_COUNTRY_CODES = new Set(['JP', 'JPN', 'JAPAN']);

const isJapan = (country: string | null | undefined): boolean | null => {
  const normalized = country?.trim().toUpperCase();
  return normalized ? JAPAN_COUNTRY_CODES.has(normalized) : null;
};

/**
 * 新規に申し込めるプラン。画面とサーバーの両方で使う。
 * 国が分からない、または居住国・接続元・課金通貨が食い違うときは null（どちらも販売しない）。
 */
export const resolveSalesPlan = (input: SalesRegionInput): SalesPlan | null => {
  const profileInJapan = isJapan(input.country);
  const geoInJapan = isJapan(input.geoCountry);
  const inJapan = profileInJapan ?? geoInJapan;
  if (inJapan === null) return null;
  if (geoInJapan !== null && geoInJapan !== inJapan) return null;
  if (input.billing_currency === (inJapan ? 'USD' : 'JPY')) return null;
  return inJapan ? 'lesson' : 'library';
};

export const salesPlanCurrency = (plan: SalesPlan | null): 'JPY' | 'USD' | null => {
  if (plan === null) return null;
  return plan === 'lesson' ? 'JPY' : 'USD';
};
