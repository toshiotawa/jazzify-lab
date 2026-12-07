import type { Handler } from '@netlify/functions';
import { readGeoCountryFromHeaders } from './lib/lemonCheckoutDefaults';
import { authenticateRequest, billingCorsHeaders } from './lib/lemonNetlifyCommon';
import { syncUserBillingRegion } from './lib/stripeBilling';

export const handler: Handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: billingCorsHeaders };
  }
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: billingCorsHeaders,
      body: JSON.stringify({ error: 'Method not allowed' }),
    };
  }

  try {
    const authHeader = event.headers.authorization || event.headers.Authorization;
    const authResult = await authenticateRequest(authHeader);
    if ('error' in authResult) {
      return {
        statusCode: authResult.statusCode,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: authResult.error }),
      };
    }

    const geoCountry = readGeoCountryFromHeaders(event.headers);
    const result = await syncUserBillingRegion(authResult.supabase, authResult.userId, geoCountry);

    if (!result.ok) {
      return {
        statusCode: result.statusCode,
        headers: billingCorsHeaders,
        body: JSON.stringify({
          error: result.messageEn,
          error_code: result.reason,
          message_ja: result.messageJa,
          message_en: result.messageEn,
        }),
      };
    }

    return {
      statusCode: 200,
      headers: billingCorsHeaders,
      body: JSON.stringify({
        country: result.country,
        billing_currency: result.billingCurrency,
        checkout_supported: result.checkoutSupported,
      }),
    };
  } catch {
    return {
      statusCode: 500,
      headers: billingCorsHeaders,
      body: JSON.stringify({ error: 'Internal server error' }),
    };
  }
};
