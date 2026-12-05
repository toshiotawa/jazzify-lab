import { useAuthStore } from '@/stores/authStore';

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

export async function changeStripePlan(
  target: 'monthly' | 'yearly',
): Promise<{ ok: boolean; error?: string }> {
  const response = await fetch('/.netlify/functions/stripeChangePlan', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({ target }),
  });
  if (response.ok) return { ok: true };
  return { ok: false, error: await readError(response, 'Failed to change plan') };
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

export async function claimJapanCountry(): Promise<{ ok: boolean; error?: string }> {
  const response = await fetch('/.netlify/functions/claimJapanCountry', {
    method: 'POST',
    headers: await authHeaders(),
  });
  if (response.ok) return { ok: true };
  return { ok: false, error: await readError(response, 'Failed to save country') };
}

export type StripeCheckoutRegionBlockCode =
  | 'region_mismatch_use_japan'
  | 'region_mismatch_use_global';

export interface StripeCheckoutSessionResult {
  url: string | null;
  error?: string;
  errorCode?: StripeCheckoutRegionBlockCode;
  messageJa?: string;
  messageEn?: string;
}

const isCheckoutRegionBlockCode = (value: unknown): value is StripeCheckoutRegionBlockCode =>
  value === 'region_mismatch_use_japan' || value === 'region_mismatch_use_global';

export function stripeCheckoutUserMessage(
  result: Pick<StripeCheckoutSessionResult, 'error' | 'messageJa' | 'messageEn'>,
  isEnglishCopy: boolean,
): string {
  if (isEnglishCopy && result.messageEn) return result.messageEn;
  if (!isEnglishCopy && result.messageJa) return result.messageJa;
  return result.error ?? (isEnglishCopy ? 'Failed to create checkout session' : '決済画面を開けませんでした');
}

export async function createStripeCheckoutSession(
  product: 'premium' | 'coaching' | 'bundle',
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
