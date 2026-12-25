import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import type { BillingStatusPayload } from '@/utils/billingStatusClient';

import type { MembershipRank } from '@/utils/lessonAccess';

import { getMembershipLabel, isPremiumTier, type MembershipTier } from '@/utils/membership';

const PREMIUM_ENTITLEMENT_STATES = new Set<string>([
  'active',

  'payment_issue_with_access',

  'cancelled_but_active_until_end',
]);

/**

 * billing-status の entitlement が「利用側としてプレミアム相当」とみなせるか（サーバ／ネイティブの判定に揃える）

 */

export function isBillingEntitlementPremium(payload: BillingStatusPayload): boolean {
  return PREMIUM_ENTITLEMENT_STATES.has(payload.entitlement_state);
}

/**

 * 課金プロバイダ行が残っていても、利用権が expired なら Web 側のプロバイダ案内は出さない。

 */

export function hasNonExpiredBillingProvider(
  payload: BillingStatusPayload | null,

  provider: 'apple' | 'lemon' | 'stripe',
): boolean {
  return (
    payload !== null && payload.provider === provider && payload.entitlement_state !== 'expired'
  );
}

/**

 * Lemon Squeezy の請求履歴が存在するか（現在の provider に関わらず read-only 表示用）。

 */

export function hasLemonBillingHistory(payload: BillingStatusPayload | null): boolean {
  return payload?.has_lemon_billing_history === true;
}

/**

 * UI・クライアントゲート用: 課金APIが取れたときはそれを優先し、未取得時は profiles.rank にフォールバックする。

 */

export function isPremiumForDisplay(
  rank: string | null | undefined,

  billingPayload: BillingStatusPayload | null,
): boolean {
  if (billingPayload !== null) {
    return isBillingEntitlementPremium(billingPayload);
  }

  return isPremiumTier(rank);
}

export function getDisplayMembershipTier(
  rank: string | null | undefined,

  billingPayload: BillingStatusPayload | null,
): MembershipTier {
  return isPremiumForDisplay(rank, billingPayload) ? 'premium' : 'free';
}

export function getMembershipDisplayLabel(
  rank: string | null | undefined,

  billingPayload: BillingStatusPayload | null,

  locale: AppLocale,
): string {
  if (rank === 'coaching') {
    return getMembershipLabel('coaching', locale);
  }

  const tier = getDisplayMembershipTier(rank, billingPayload);

  const base = getMembershipLabel(tier === 'premium' ? 'premium' : 'free', locale);

  if (tier !== 'premium' || !billingPayload) {
    return base;
  }

  const interval = getPlanIntervalLabel(billingPayload.plan_code, locale);

  if (!interval) return base;

  return translate(locale, 'common', 'membership.withInterval', { base, interval });
}

export function getPlanIntervalLabel(planCode: string, locale: AppLocale): string | null {
  if (planCode === 'core_monthly' || planCode === 'coaching_plan_monthly') {
    return translate(locale, 'common', 'membership.intervalMonthlyPlan');
  }

  if (planCode === 'core_yearly') {
    return translate(locale, 'common', 'membership.intervalYearlyPlan');
  }

  return null;
}

/**

 * コース／レッスンの rank ガード用: 課金のみ先に有効で profiles.rank がまだ free のとき premium として扱う。

 */

export function effectiveRankForAccess(
  rank: string | null | undefined,

  billingPayload: BillingStatusPayload | null,
): MembershipRank {
  const r = (rank ?? 'free') as MembershipRank;

  if (billingPayload !== null && isBillingEntitlementPremium(billingPayload) && r === 'free') {
    return 'premium';
  }

  return r;
}
