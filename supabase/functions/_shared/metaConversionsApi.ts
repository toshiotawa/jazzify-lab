/**
 * Meta Conversions API helper for Supabase Edge Functions (Deno).
 * Inactive until META_PIXEL_ID and META_CAPI_ACCESS_TOKEN secrets are set.
 */

export type MetaCapiEventName = 'StartTrial' | 'Subscribe';

interface MetaCapiUserData {
  email?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  externalId?: string | null;
}

const metaStartTrialEventId = (userId: string): string => `start_trial_${userId}`;
const metaSubscribeEventId = (userId: string): string => `subscribe_${userId}`;

const normalizeEmail = (email: string): string => email.trim().toLowerCase();

const sha256Hex = async (value: string): Promise<string> => {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
};

const getMetaCapiConfig = (): { pixelId: string; accessToken: string } | null => {
  const pixelId = Deno.env.get('META_PIXEL_ID')?.trim();
  const accessToken = Deno.env.get('META_CAPI_ACCESS_TOKEN')?.trim();
  if (!pixelId || !accessToken) {
    return null;
  }
  return { pixelId, accessToken };
};

const buildUserData = async (userData: MetaCapiUserData): Promise<Record<string, string>> => {
  const payload: Record<string, string> = {};
  if (userData.email && userData.email.trim().length > 0) {
    payload.em = await sha256Hex(normalizeEmail(userData.email));
  }
  if (userData.fbp) {
    payload.fbp = userData.fbp;
  }
  if (userData.fbc) {
    payload.fbc = userData.fbc;
  }
  if (userData.externalId) {
    payload.external_id = await sha256Hex(userData.externalId);
  }
  return payload;
};

const sendMetaCapiEvent = async (params: {
  eventName: MetaCapiEventName;
  eventId: string;
  userData: MetaCapiUserData;
  customData?: { currency?: string; value?: number };
  eventSourceUrl?: string | null;
}): Promise<boolean> => {
  const config = getMetaCapiConfig();
  if (!config) {
    return false;
  }

  const body = {
    data: [
      {
        event_name: params.eventName,
        event_time: Math.floor(Date.now() / 1000),
        event_id: params.eventId,
        action_source: 'app',
        event_source_url: params.eventSourceUrl ?? undefined,
        user_data: await buildUserData(params.userData),
        custom_data: params.customData
          ? {
              currency: params.customData.currency?.toUpperCase(),
              value: params.customData.value,
            }
          : undefined,
      },
    ],
  };

  const url = new URL(`https://graph.facebook.com/v21.0/${config.pixelId}/events`);
  url.searchParams.set('access_token', config.accessToken);

  try {
    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return response.ok;
  } catch {
    return false;
  }
};

type SupabaseLike = {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        maybeSingle: () => Promise<{ data: Record<string, unknown> | null }>;
      };
    };
  };
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ error: { message: string } | null }>;
};

const loadProfileAttribution = async (
  supabase: SupabaseLike,
  userId: string,
): Promise<{ email: string | null; fbp: string | null; fbc: string | null }> => {
  try {
    const { data } = await supabase
      .from('profiles')
      .select('email, meta_fbp, meta_fbc')
      .eq('id', userId)
      .maybeSingle();
    return {
      email: typeof data?.email === 'string' ? data.email : null,
      fbp: typeof data?.meta_fbp === 'string' ? data.meta_fbp : null,
      fbc: typeof data?.meta_fbc === 'string' ? data.meta_fbc : null,
    };
  } catch {
    return { email: null, fbp: null, fbc: null };
  }
};

const claimMilestone = async (
  supabase: SupabaseLike,
  userId: string,
  milestone: 'trial_start' | 'paid',
): Promise<boolean> => {
  const column = milestone === 'trial_start' ? 'trial_start_at' : 'paid_at';
  try {
    const { data } = await supabase
      .from('user_milestones')
      .select(column)
      .eq('user_id', userId)
      .maybeSingle();
    const existing = data?.[column];
    if (typeof existing === 'string' && existing.length > 0) {
      return false;
    }
    await supabase.rpc('record_user_milestone', {
      p_user_id: userId,
      p_milestone: milestone,
      p_source: null,
    });
    return true;
  } catch {
    return false;
  }
};

export const emitAppleTrialStartMeta = async (
  supabase: SupabaseLike,
  userId: string,
): Promise<void> => {
  const claimed = await claimMilestone(supabase, userId, 'trial_start');
  if (!claimed) {
    return;
  }
  const attribution = await loadProfileAttribution(supabase, userId);
  await sendMetaCapiEvent({
    eventName: 'StartTrial',
    eventId: metaStartTrialEventId(userId),
    userData: {
      email: attribution.email,
      fbp: attribution.fbp,
      fbc: attribution.fbc,
      externalId: userId,
    },
  });
};

export const emitApplePaidSubscribeMeta = async (
  supabase: SupabaseLike,
  userId: string,
  params?: { currency?: string; value?: number },
): Promise<void> => {
  const claimed = await claimMilestone(supabase, userId, 'paid');
  if (!claimed) {
    return;
  }
  const attribution = await loadProfileAttribution(supabase, userId);
  await sendMetaCapiEvent({
    eventName: 'Subscribe',
    eventId: metaSubscribeEventId(userId),
    userData: {
      email: attribution.email,
      fbp: attribution.fbp,
      fbc: attribution.fbc,
      externalId: userId,
    },
    customData: {
      currency: params?.currency,
      value: params?.value,
    },
  });
};
