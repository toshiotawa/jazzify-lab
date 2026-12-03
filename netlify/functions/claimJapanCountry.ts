import type { Handler } from '@netlify/functions';
import { readGeoCountryFromHeaders } from './lib/lemonCheckoutDefaults';
import { authenticateRequest, billingCorsHeaders } from './lib/lemonNetlifyCommon';
import { claimBlankJapanCountry, isBlankProfileCountry } from './lib/stripeBilling';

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

  const authHeader = event.headers.authorization || event.headers.Authorization;
  const authResult = await authenticateRequest(authHeader);
  if ('error' in authResult) {
    return {
      statusCode: authResult.statusCode,
      headers: billingCorsHeaders,
      body: JSON.stringify({ error: authResult.error }),
    };
  }

  const { supabase, userId } = authResult;
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('country')
    .eq('id', userId)
    .maybeSingle();
  if (error || !profile) {
    return {
      statusCode: 500,
      headers: billingCorsHeaders,
      body: JSON.stringify({ error: 'Failed to fetch user profile' }),
    };
  }
  if (!isBlankProfileCountry(profile.country)) {
    return {
      statusCode: 409,
      headers: billingCorsHeaders,
      body: JSON.stringify({ error: 'Country is already set' }),
    };
  }

  const geoCountry = readGeoCountryFromHeaders(event.headers);
  const claimed = await claimBlankJapanCountry(supabase, userId, profile.country, geoCountry);
  if (!claimed.ok) {
    return {
      statusCode: claimed.reason === 'geo_not_japan' ? 403 : 500,
      headers: billingCorsHeaders,
      body: JSON.stringify({
        error:
          claimed.reason === 'geo_not_japan'
            ? 'Japan country can be saved only from a Japan connection.'
            : 'Failed to save country',
      }),
    };
  }

  return {
    statusCode: 200,
    headers: billingCorsHeaders,
    body: JSON.stringify({ country: claimed.country }),
  };
};
