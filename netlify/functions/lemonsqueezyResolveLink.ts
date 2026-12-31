import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  readGeoCountryFromHeaders,
  resolveCheckoutDefaults,
  type CheckoutCountryCode,
  type CheckoutLocale,
} from './lib/lemonCheckoutDefaults';
import {
  readLemonStoreIdFromProcessEnv,
  resolveCheckoutVariants,
  resolveProfileBillingCurrency,
  type BillingCurrency,
} from './lib/lemonPlanCatalog';

interface NetlifyEvent {
  httpMethod: string;
  headers: Record<string, string | undefined>;
  body: string | null;
  isBase64Encoded: boolean;
}

interface NetlifyContext {
  // empty by design; Netlify provides additional fields but we don't need them here
}

interface LemonCheckoutCreateResponse {
  data: {
    id: string;
    type: string;
    attributes: {
      url?: string;
    };
  };
}

type LinkVia = 'checkout';

const ensureEnv = (key: string): string => {
  const val = process.env[key];
  if (!val) throw new Error(`Missing environment variable: ${key}`);
  return val;
};

const getSupabaseServiceClient = (): SupabaseClient => {
  const url = ensureEnv('SUPABASE_URL');
  const key = ensureEnv('SUPABASE_SERVICE_ROLE_KEY');
  return createClient(url, key);
};

const responseHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};

const createCheckout = async (params: {
  email: string;
  userId: string;
  trial: boolean;
  country: CheckoutCountryCode;
  locale: CheckoutLocale;
  billingCurrency: BillingCurrency;
}): Promise<string> => {
  const apiKey = ensureEnv('LEMONSQUEEZY_API_KEY');
  const storeId = readLemonStoreIdFromProcessEnv(params.billingCurrency);
  const siteUrl = ensureEnv('SITE_URL');
  const { monthlyVariantId } = resolveCheckoutVariants(
    false,
    params.billingCurrency,
  );

  const enabledVariants = [Number(monthlyVariantId)].filter((id) => Number.isFinite(id));

  const payload = {
    data: {
      type: 'checkouts',
      attributes: {
        checkout_data: {
          email: params.email,
          custom: {
            user_id: params.userId,
          },
          billing_address: {
            country: params.country,
          },
        },
        checkout_options: {
          embed: false,
          skip_trial: true,
          locale: params.locale,
        },
        product_options: {
          enabled_variants: enabledVariants,
          redirect_url: `${siteUrl}/main#account`,
        },
      },
      relationships: {
        store: {
          data: {
            type: 'stores',
            id: storeId,
          },
        },
        variant: {
          data: {
            type: 'variants',
            id: monthlyVariantId,
          },
        },
      },
    },
  };

  const res = await fetch('https://api.lemonsqueezy.com/v1/checkouts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/vnd.api+json',
      Accept: 'application/vnd.api+json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errBody = await res.text();
    let errDetail: string;
    try {
      const parsed = JSON.parse(errBody) as { errors?: Array<{ detail?: string; title?: string }> };
      errDetail = parsed.errors?.map((e) => e.detail || e.title).filter(Boolean).join('; ') || errBody;
    } catch {
      errDetail = errBody || res.statusText;
    }
    throw new Error(
      `LemonSqueezy checkout failed (${res.status}): ${errDetail} [store=${storeId}, monthly=${monthlyVariantId}, trial=${params.trial}]`,
    );
  }

  const json = (await res.json()) as LemonCheckoutCreateResponse;
  const url = json?.data?.attributes?.url;
  if (!url) {
    throw new Error('Checkout URL not found in response');
  }
  return url;
};

export const handler = async (event: NetlifyEvent, _context: NetlifyContext) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: responseHeaders };
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: responseHeaders, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  try {
    const supabase = getSupabaseServiceClient();
    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader) {
      return { statusCode: 401, headers: responseHeaders, body: JSON.stringify({ error: 'Authorization header required' }) };
    }
    const jwt = authHeader.replace('Bearer ', '');
    const auth = await supabase.auth.getUser(jwt);
    if (auth.error || !auth.data.user) {
      return { statusCode: 401, headers: responseHeaders, body: JSON.stringify({ error: 'Unauthorized' }) };
    }

    const userId = auth.data.user.id;
    const userEmail = auth.data.user.email ?? auth.data.user.user_metadata?.email ?? '';
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('email, rank, country, preferred_locale, billing_currency')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      return { statusCode: 500, headers: responseHeaders, body: JSON.stringify({ error: 'Failed to fetch user profile' }) };
    }

    const email = (profile.email ?? userEmail ?? '').trim();
    if (!email) {
      return { statusCode: 400, headers: responseHeaders, body: JSON.stringify({ error: 'Email is required for checkout. Please set your email in account settings.' }) };
    }

    // 加入済み・再請求中のユーザーには新規チェックアウトを作らせない（二重課金防止）。
    // 課金管理はアカウント画面の自前導線（プラン変更・解約・請求履歴）で行う。
    const [
      { data: subscriptionRow, error: subscriptionError },
      { data: coachingRow, error: coachingError },
    ] = await Promise.all([
      supabase
        .from('subscriptions')
        .select('provider, entitlement_state, status')
        .eq('user_id', userId)
        .maybeSingle(),
      supabase
        .from('coaching_subscriptions')
        .select('provider, entitlement_state, status')
        .eq('user_id', userId)
        .in('entitlement_state', [
          'active',
          'payment_issue_with_access',
          'payment_issue_no_access',
          'cancelled_but_active_until_end',
        ])
        .limit(1)
        .maybeSingle(),
    ]);

    if (subscriptionError || coachingError) {
      return {
        statusCode: 500,
        headers: responseHeaders,
        body: JSON.stringify({ error: 'Failed to verify existing subscription' }),
      };
    }

    const blockingEntitlementStates = new Set([
      'active',
      'payment_issue_with_access',
      'payment_issue_no_access',
      'cancelled_but_active_until_end',
    ]);
    const blockingStatuses = new Set(['trial', 'active', 'grace', 'billing_retry', 'past_due']);
    const hasBlockingSubscription =
      subscriptionRow != null &&
      subscriptionRow.entitlement_state !== 'expired' &&
      (blockingEntitlementStates.has(String(subscriptionRow.entitlement_state ?? '')) ||
        blockingStatuses.has(String(subscriptionRow.status ?? '')));

    const hasSubscription =
      (profile.rank && profile.rank !== 'free') || hasBlockingSubscription || coachingRow != null;
    if (hasSubscription) {
      return {
        statusCode: 409,
        headers: responseHeaders,
        body: JSON.stringify({ error: 'Already subscribed. Manage your plan from the account page.' }),
      };
    }

    const geoCountry = readGeoCountryFromHeaders(event.headers);
    const profileCountry = typeof profile.country === 'string' ? profile.country.trim().toUpperCase() : '';
    const geo = typeof geoCountry === 'string' ? geoCountry.trim().toUpperCase() : '';
    if (
      profileCountry === 'JP' ||
      profileCountry === 'JPN' ||
      profileCountry === 'JAPAN' ||
      geo === 'JP' ||
      geo === 'JPN' ||
      geo === 'JAPAN' ||
      profile.billing_currency === 'JPY'
    ) {
      return {
        statusCode: 403,
        headers: responseHeaders,
        body: JSON.stringify({
          error: 'Library-only subscriptions are not available in Japan.',
          error_code: 'japan_library_only_unavailable',
        }),
      };
    }

    const billingCurrency = resolveProfileBillingCurrency({
      billing_currency: typeof profile.billing_currency === 'string' ? profile.billing_currency : null,
      preferred_locale: profile.preferred_locale,
    });
    if (profile.billing_currency !== billingCurrency) {
      await supabase.from('profiles').update({ billing_currency: billingCurrency }).eq('id', userId);
    }

    // 7日間無料トライアルはコーチングのみ対象のため、プレミアム単体の新規Checkoutでは常に無効にする。
    const trial = false;
    const checkoutDefaults = resolveCheckoutDefaults({
      profileCountry: profile.country,
      geoCountry,
      preferredLocale: profile.preferred_locale,
    });
    const url = await createCheckout({
      email,
      userId,
      trial,
      country: checkoutDefaults.country,
      locale: checkoutDefaults.locale,
      billingCurrency,
    });
    const via: LinkVia = 'checkout';

    return { statusCode: 200, headers: responseHeaders, body: JSON.stringify({ url, via }) };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return { statusCode: 500, headers: responseHeaders, body: JSON.stringify({ error: 'Internal server error', details: message }) };
  }
};
