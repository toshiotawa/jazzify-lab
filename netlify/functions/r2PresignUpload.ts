import type { Handler } from '@netlify/functions';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  R2_PRESIGN_EXPIRES_IN_SEC,
  authenticateRequest,
  billingCorsHeaders,
  createR2ServerClient,
  isAdminUser,
  resolvePresignUploadPlan,
  userOwnsDiary,
} from './lib/r2Server';

const parseJsonBody = (rawBody: string | null): unknown => {
  if (!rawBody) return null;
  try {
    return JSON.parse(rawBody) as unknown;
  } catch {
    return null;
  }
};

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

    const parsedBody = parseJsonBody(event.body);
    if (parsedBody === null) {
      return {
        statusCode: 400,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Invalid JSON body' }),
      };
    }

    const { supabase, userId } = authResult;
    const { client, config } = createR2ServerClient();

    const resolved = resolvePresignUploadPlan(parsedBody, userId, {
      publicUrl: config.publicUrl,
    });
    if (!resolved.ok) {
      return {
        statusCode: resolved.statusCode,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: resolved.error }),
      };
    }

    const { plan } = resolved;

    if (plan.requiresAdmin) {
      const admin = await isAdminUser(supabase, userId);
      if (!admin) {
        return {
          statusCode: 403,
          headers: billingCorsHeaders,
          body: JSON.stringify({ error: 'Admin permission required' }),
        };
      }
    }

    if (plan.diaryIdForOwnershipCheck) {
      const owned = await userOwnsDiary(supabase, userId, plan.diaryIdForOwnershipCheck);
      if (!owned) {
        return {
          statusCode: 403,
          headers: billingCorsHeaders,
          body: JSON.stringify({ error: 'Diary entry not found or not owned by user' }),
        };
      }
    }

    const command = new PutObjectCommand({
      Bucket: config.bucketName,
      Key: plan.key,
      ContentType: plan.contentType,
      ContentLength: plan.size,
      CacheControl: plan.cacheControl,
    });

    const uploadUrl = await getSignedUrl(client, command, {
      expiresIn: R2_PRESIGN_EXPIRES_IN_SEC,
      signableHeaders: new Set(['content-type', 'cache-control', 'content-length']),
    });

    return {
      statusCode: 200,
      headers: billingCorsHeaders,
      body: JSON.stringify({
        uploadUrl,
        key: plan.key,
        publicUrl: plan.publicUrl,
        contentType: plan.contentType,
        cacheControl: plan.cacheControl,
        fileName: plan.fileName,
        expiresIn: R2_PRESIGN_EXPIRES_IN_SEC,
      }),
    };
  } catch {
    return {
      statusCode: 500,
      headers: billingCorsHeaders,
      body: JSON.stringify({ error: 'Failed to prepare upload URL' }),
    };
  }
};
