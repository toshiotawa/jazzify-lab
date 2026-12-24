import type { SupabaseClient } from '@supabase/supabase-js';
import { sendGa4Event } from './ga4MeasurementProtocol';
import { sendMetaStartTrialCapi, sendMetaSubscribeCapi } from './metaConversionsApi';

export type ServerUserMilestone =
  | 'first_play'
  | 'first_success'
  | 'free_tier_wall_view'
  | 'checkout_click'
  | 'trial_start'
  | 'paid';

export interface ProfileAdAttribution {
  ga_client_id: string | null;
  ga_session_id: string | null;
  meta_fbp: string | null;
  meta_fbc: string | null;
  email: string | null;
}

export const recordUserMilestoneForUser = async (
  supabase: SupabaseClient,
  userId: string,
  milestone: ServerUserMilestone,
): Promise<void> => {
  const { error } = await supabase.rpc('record_user_milestone', {
    p_user_id: userId,
    p_milestone: milestone,
    p_source: null,
  });
  if (error) {
    throw error;
  }
};

export const recordUserMilestoneForUserSafe = async (
  supabase: SupabaseClient,
  userId: string,
  milestone: ServerUserMilestone,
): Promise<void> => {
  try {
    await recordUserMilestoneForUser(supabase, userId, milestone);
  } catch {
    /* analytics must not block webhook processing */
  }
};

const MILESTONE_COLUMN: Record<'trial_start' | 'paid', 'trial_start_at' | 'paid_at'> = {
  trial_start: 'trial_start_at',
  paid: 'paid_at',
};

/**
 * Returns true when the milestone was not yet recorded (first conversion for this user).
 * Atomic conditional update: only the webhook that sets the empty timestamp may emit.
 */
export const claimFirstMilestoneConversion = async (
  supabase: SupabaseClient,
  userId: string,
  milestone: 'trial_start' | 'paid',
): Promise<boolean> => {
  const column = MILESTONE_COLUMN[milestone];
  try {
    // Insert only the identity, preserving other milestone columns on existing rows.
    const { error: ensureError } = await supabase
      .from('user_milestones')
      .upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true });
    if (ensureError) return false;

    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from('user_milestones')
      .update({ [column]: now, updated_at: now })
      .eq('user_id', userId)
      .is(column, null)
      .select('user_id')
      .maybeSingle();

    return !error && data?.user_id === userId;
  } catch {
    return false;
  }
};

export const loadProfileAdAttribution = async (
  supabase: SupabaseClient,
  userId: string,
): Promise<ProfileAdAttribution | null> => {
  try {
    const { data } = await supabase
      .from('profiles')
      .select('ga_client_id, ga_session_id, meta_fbp, meta_fbc, email')
      .eq('id', userId)
      .maybeSingle();

    if (!data) {
      return null;
    }

    return {
      ga_client_id: typeof data.ga_client_id === 'string' ? data.ga_client_id : null,
      ga_session_id: typeof data.ga_session_id === 'string' ? data.ga_session_id : null,
      meta_fbp: typeof data.meta_fbp === 'string' ? data.meta_fbp : null,
      meta_fbc: typeof data.meta_fbc === 'string' ? data.meta_fbc : null,
      email: typeof data.email === 'string' ? data.email : null,
    };
  } catch {
    return null;
  }
};

export const sendPurchaseGa4EventForUser = async (
  supabase: SupabaseClient,
  userId: string,
  params: {
    currency: string;
    value: number;
    transactionId: string;
  },
): Promise<void> => {
  try {
    const attribution = await loadProfileAdAttribution(supabase, userId);
    const clientId = attribution?.ga_client_id;
    if (!clientId) {
      return;
    }

    await sendGa4Event(
      clientId,
      'purchase',
      {
        currency: params.currency,
        value: params.value,
        transaction_id: params.transactionId,
      },
      {
        sessionId: attribution?.ga_session_id,
        userId,
      },
    );
  } catch {
    /* analytics must not block webhook processing */
  }
};

export const emitTrialStartConversions = async (
  supabase: SupabaseClient,
  userId: string,
  options?: {
    currency?: string;
    value?: number;
    eventSourceUrl?: string | null;
  },
): Promise<{ claimed: boolean }> => {
  const claimed = await claimFirstMilestoneConversion(supabase, userId, 'trial_start');
  if (!claimed) {
    return { claimed: false };
  }

  const attribution = await loadProfileAdAttribution(supabase, userId);

  try {
    if (attribution?.ga_client_id) {
      await sendGa4Event(
        attribution.ga_client_id,
        'start_trial',
        {
          currency: options?.currency,
          value: options?.value,
        },
        {
          sessionId: attribution.ga_session_id,
          userId,
        },
      );
    }
  } catch {
    /* analytics must not block webhook processing */
  }

  await sendMetaStartTrialCapi({
    userId,
    email: attribution?.email,
    fbp: attribution?.meta_fbp,
    fbc: attribution?.meta_fbc,
    currency: options?.currency,
    value: options?.value,
    eventSourceUrl: options?.eventSourceUrl,
  });

  return { claimed: true };
};

export const emitPaidSubscribeConversions = async (
  supabase: SupabaseClient,
  userId: string,
  params: {
    currency: string;
    value: number;
    transactionId: string;
    eventSourceUrl?: string | null;
  },
): Promise<{ claimed: boolean }> => {
  const claimed = await claimFirstMilestoneConversion(supabase, userId, 'paid');
  if (!claimed) {
    return { claimed: false };
  }

  await sendPurchaseGa4EventForUser(supabase, userId, {
    currency: params.currency,
    value: params.value,
    transactionId: params.transactionId,
  });

  const attribution = await loadProfileAdAttribution(supabase, userId);
  await sendMetaSubscribeCapi({
    userId,
    email: attribution?.email,
    fbp: attribution?.meta_fbp,
    fbc: attribution?.meta_fbc,
    currency: params.currency,
    value: params.value,
    eventSourceUrl: params.eventSourceUrl,
  });

  return { claimed: true };
};

/** Lemon Squeezy / Stripe: only first paid invoice, not renewals. */
const INITIAL_BILLING_REASONS = new Set([
  'initial',
  'subscription_create',
  'subscription_update',
]);

export const isInitialPaidInvoice = (billingReason: string | null | undefined): boolean => {
  if (!billingReason) {
    // Unknown reason: treat as candidate; claimFirstMilestoneConversion still gates once-per-user.
    return true;
  }
  const normalized = billingReason.toLowerCase();
  if (normalized === 'subscription_cycle' || normalized === 'renewal') {
    // Trial→paid first charge often arrives as subscription_cycle / renewal.
    // Allow through; once-per-user milestone claim prevents renewal spam.
    return true;
  }
  return INITIAL_BILLING_REASONS.has(normalized) || normalized.includes('initial');
};
