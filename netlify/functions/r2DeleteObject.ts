import type { Handler } from '@netlify/functions';
import { DeleteObjectCommand, DeleteObjectsCommand } from '@aws-sdk/client-s3';
import {
  authenticateRequest,
  billingCorsHeaders,
  createR2ServerClient,
  isAdminUser,
  resolveDeletePlan,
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
    const resolved = resolveDeletePlan(parsedBody, userId);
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

    const { client, config } = createR2ServerClient();

    if (plan.keys.length === 1) {
      await client.send(
        new DeleteObjectCommand({
          Bucket: config.bucketName,
          Key: plan.keys[0],
        }),
      );
    } else if (plan.keys.length > 1) {
      await client.send(
        new DeleteObjectsCommand({
          Bucket: config.bucketName,
          Delete: {
            Objects: plan.keys.map((key) => ({ Key: key })),
            Quiet: true,
          },
        }),
      );
    }

    return {
      statusCode: 200,
      headers: billingCorsHeaders,
      body: JSON.stringify({ ok: true }),
    };
  } catch {
    return {
      statusCode: 500,
      headers: billingCorsHeaders,
      body: JSON.stringify({ error: 'Failed to delete storage object' }),
    };
  }
};
