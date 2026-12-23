import type { PaywallSource } from '@/utils/analytics/paywallSource';
import type { WebPaywallSelectedPlan } from '@/utils/webPaywallCopy';

const IN_APP_PRICING_PATH = '/main/pricing';

interface InAppPricingNavigationOptions {
  plan?: WebPaywallSelectedPlan;
  source?: PaywallSource;
  returnTo?: string;
}

const isSafeAppReturnPath = (value: string): boolean =>
  value.startsWith('/main') && !value.startsWith('//') && !value.includes('://');

export function buildInAppPricingPath(options: InAppPricingNavigationOptions = {}): string {
  const params = new URLSearchParams();
  if (options.plan === 'bundle_monthly' || options.plan === 'monthly') {
    params.set('plan', options.plan);
  }
  if (options.source != null && options.source.length > 0) {
    params.set('source', options.source);
  }
  if (options.returnTo != null && isSafeAppReturnPath(options.returnTo)) {
    params.set('return', options.returnTo);
  }
  const query = params.toString();
  return query.length > 0 ? `${IN_APP_PRICING_PATH}?${query}` : IN_APP_PRICING_PATH;
}

export function parseInAppPricingPlan(
  value: string | null,
): WebPaywallSelectedPlan | null {
  if (value === 'bundle_monthly' || value === 'monthly') return value;
  return null;
}

export function parseInAppPricingReturnTo(value: string | null): string | null {
  if (value == null || value.length === 0) return null;
  return isSafeAppReturnPath(value) ? value : null;
}

export function navigateToInAppPricing(options: InAppPricingNavigationOptions = {}): void {
  window.location.assign(buildInAppPricingPath(options));
}
