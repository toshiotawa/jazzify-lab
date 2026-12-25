import { useAuthStore } from '@/stores/authStore';
import { getSupabaseClient } from '@/platform/supabaseClient';
import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';

type StripeBillingLinkPurpose = 'payment_method';

async function authHeaders(): Promise<Record<string, string>> {
  const token = useAuthStore.getState().session?.access_token ?? '';
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

const readError = async (response: Response, fallback: string): Promise<string> => {
  const err = (await response.json().catch(() => null)) as { error?: string } | null;
  return err?.error ?? fallback;
};

export async function fetchStripeBillingLink(
  purpose: StripeBillingLinkPurpose,
): Promise<string | null> {
  const response = await fetch('/.netlify/functions/createPortalSession', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({ purpose }),
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { url?: unknown };
  return typeof data.url === 'string' ? data.url : null;
}

export interface StripeUpgradePreview {
  currency: 'JPY' | 'USD';
  amountDueMinor: number;
  prorationDate: number;
  expiresAt: string;
  nextBillingDate: string | null;
  nextBillingAmountMinor: number | null;
}

export async function previewStripeCoachingUpgrade(): Promise<{
  ok: boolean;
  preview?: StripeUpgradePreview;
  error?: string;
}> {
  const response = await fetch('/.netlify/functions/stripeChangePlan', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({ action: 'preview', target: 'coaching_monthly' }),
  });
  const data = (await response.json().catch(() => null)) as {
    ok?: unknown;
    currency?: unknown;
    amount_due_minor?: unknown;
    proration_date?: unknown;
    expires_at?: unknown;
    next_billing_date?: unknown;
    next_billing_amount_minor?: unknown;
    error?: string;
  } | null;
  if (
    !response.ok ||
    data?.ok !== true ||
    typeof data.proration_date !== 'number' ||
    typeof data.amount_due_minor !== 'number' ||
    !Number.isSafeInteger(data.amount_due_minor)
  ) {
    return { ok: false, error: data?.error ?? 'Failed to estimate upgrade cost' };
  }
  return {
    ok: true,
    preview: {
      currency: data.currency === 'USD' ? 'USD' : 'JPY',
      amountDueMinor: data.amount_due_minor,
      prorationDate: data.proration_date,
      expiresAt: typeof data.expires_at === 'string' ? data.expires_at : '',
      nextBillingDate: typeof data.next_billing_date === 'string' ? data.next_billing_date : null,
      nextBillingAmountMinor:
        typeof data.next_billing_amount_minor === 'number' ? data.next_billing_amount_minor : null,
    },
  };
}

export async function changeStripePlan(
  target: 'monthly' | 'yearly' | 'coaching_monthly',
  options?: { prorationDate?: number },
): Promise<{ ok: boolean; pendingSync?: boolean; error?: string; errorCode?: string }> {
  const response = await fetch('/.netlify/functions/stripeChangePlan', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({
      target,
      ...(options?.prorationDate !== undefined ? { proration_date: options.prorationDate } : {}),
    }),
  });
  if (response.ok) {
    const data = (await response.json().catch(() => null)) as { pending_sync?: unknown } | null;
    return { ok: true, pendingSync: data?.pending_sync === true || response.status === 202 };
  }
  const err = (await response.json().catch(() => null)) as {
    error?: string;
    error_code?: string;
  } | null;
  return {
    ok: false,
    error: err?.error ?? 'Failed to change plan',
    errorCode: typeof err?.error_code === 'string' ? err.error_code : undefined,
  };
}

export async function cancelPendingStripePlanChange(): Promise<{ ok: boolean; error?: string }> {
  const response = await fetch('/.netlify/functions/stripeCancelPendingPlanChange', {
    method: 'POST',
    headers: await authHeaders(),
  });
  if (response.ok) return { ok: true };
  return { ok: false, error: await readError(response, 'Failed to cancel pending plan change') };
}

export async function resumeStripeSubscription(
  product: 'premium' | 'coaching' = 'premium',
): Promise<{
  ok: boolean;
  clearedScheduledCancel?: boolean;
  error?: string;
}> {
  const response = await fetch('/.netlify/functions/stripeResumeSubscription', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({ product }),
  });
  if (response.ok) {
    const data = (await response.json().catch(() => null)) as {
      cleared_scheduled_cancel?: unknown;
    } | null;
    return {
      ok: true,
      clearedScheduledCancel: data?.cleared_scheduled_cancel === true,
    };
  }
  return { ok: false, error: await readError(response, 'Failed to resume subscription') };
}

export async function cancelStripeSubscriptionRequest(
  product: 'premium' | 'coaching' = 'premium',
): Promise<{ ok: boolean; error?: string }> {
  const response = await fetch('/.netlify/functions/stripeCancelSubscription', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({ product }),
  });
  if (response.ok) {
    const data = (await response.json().catch(() => null)) as { scheduled?: unknown } | null;
    if (data?.scheduled !== true) {
      return { ok: false, error: 'Failed to schedule cancellation' };
    }
    return { ok: true };
  }
  return { ok: false, error: await readError(response, 'Failed to cancel subscription') };
}

export type StripeCheckoutRegionBlockCode =
  | 'region_mismatch_use_japan'
  | 'region_mismatch_use_global'
  | 'unsupported_region_tax';

export interface StripeCheckoutSessionResult {
  url: string | null;
  error?: string;
  errorCode?: StripeCheckoutRegionBlockCode;
  messageJa?: string;
  messageEn?: string;
}

const isCheckoutRegionBlockCode = (value: unknown): value is StripeCheckoutRegionBlockCode =>
  value === 'region_mismatch_use_japan' ||
  value === 'region_mismatch_use_global' ||
  value === 'unsupported_region_tax';

export const isRegionMismatchBlockCode = (
  code: StripeCheckoutRegionBlockCode | undefined,
): boolean => code === 'region_mismatch_use_japan' || code === 'region_mismatch_use_global';

interface SyncBillingRegionResponse {
  ok: boolean;
  country?: string;
  billingCurrency?: 'JPY' | 'USD';
  checkoutSupported?: boolean;
  error?: string;
  messageJa?: string;
  messageEn?: string;
}

export async function syncBillingRegion(): Promise<SyncBillingRegionResponse> {
  const response = await fetch('/.netlify/functions/syncBillingRegion', {
    method: 'POST',
    headers: await authHeaders(),
  });
  const data = (await response.json().catch(() => null)) as {
    country?: unknown;
    billing_currency?: unknown;
    checkout_supported?: unknown;
    error?: string;
    message_ja?: string;
    message_en?: string;
  } | null;

  if (!response.ok) {
    return {
      ok: false,
      error: data?.error ?? 'Failed to sync billing region',
      messageJa: typeof data?.message_ja === 'string' ? data.message_ja : undefined,
      messageEn: typeof data?.message_en === 'string' ? data.message_en : undefined,
    };
  }

  return {
    ok: true,
    country: typeof data?.country === 'string' ? data.country : undefined,
    billingCurrency:
      data?.billing_currency === 'USD'
        ? 'USD'
        : data?.billing_currency === 'JPY'
          ? 'JPY'
          : undefined,
    checkoutSupported: typeof data?.checkout_supported === 'boolean' ? data.checkout_supported : undefined,
  };
}

export interface CheckoutRegionRejectionInfo {
  code: StripeCheckoutRegionBlockCode;
  billingCountry: string | null;
  cardCountry: string | null;
  refunded: boolean;
}

export async function fetchCheckoutRejectionForSession(
  sessionId: string,
): Promise<CheckoutRegionRejectionInfo | null> {
  const trimmed = sessionId.trim();
  if (!trimmed) return null;

  const { data, error } = await getSupabaseClient()
    .from('checkout_intents')
    .select('status, metadata')
    .eq('provider', 'stripe')
    .eq('provider_checkout_session_id', trimmed)
    .maybeSingle();

  if (error || !data || data.status !== 'failed') return null;
  const meta =
    data.metadata != null && typeof data.metadata === 'object' && !Array.isArray(data.metadata)
      ? (data.metadata as Record<string, unknown>)
      : null;
  if (!meta || !isCheckoutRegionBlockCode(meta.region_reject_code)) return null;

  return {
    code: meta.region_reject_code,
    billingCountry: typeof meta.billing_country === 'string' ? meta.billing_country : null,
    cardCountry: typeof meta.card_country === 'string' ? meta.card_country : null,
    refunded: meta.rollback_refunded === true,
  };
}

export function stripeCheckoutUserMessage(
  result: Pick<StripeCheckoutSessionResult, 'error' | 'messageJa' | 'messageEn'>,
  isEnglishCopy: boolean,
  locale?: AppLocale,
): string {
  if (isEnglishCopy && result.messageEn) return result.messageEn;
  if (!isEnglishCopy && result.messageJa) return result.messageJa;
  return result.error ?? translate(resolveFallbackAppLocale(isEnglishCopy, locale), 'billing', 'checkout.sessionFailed');
}

export async function createStripeCheckoutSession(
  product: 'premium' | 'coaching' | 'bundle' | 'coaching_plan',
  plan: 'monthly' | 'yearly' = 'monthly',
): Promise<StripeCheckoutSessionResult> {
  const response = await fetch('/.netlify/functions/createCheckoutSession', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({ product, plan }),
  });
  const data = (await response.json().catch(() => null)) as {
    url?: unknown;
    error?: string;
    error_code?: unknown;
    message_ja?: string;
    message_en?: string;
  } | null;
  if (!response.ok) {
    const errorCode = isCheckoutRegionBlockCode(data?.error_code) ? data.error_code : undefined;
    return {
      url: null,
      error: data?.error ?? 'Failed to create checkout session',
      errorCode,
      messageJa: typeof data?.message_ja === 'string' ? data.message_ja : undefined,
      messageEn: typeof data?.message_en === 'string' ? data.message_en : undefined,
    };
  }
  return { url: typeof data?.url === 'string' ? data.url : null };
}
