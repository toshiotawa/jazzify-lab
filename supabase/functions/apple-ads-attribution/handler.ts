import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const APPLE_ATTRIBUTION_API_URL = "https://api-adservices.apple.com/api/v1/";
const APPLE_MAX_ATTEMPTS = 3;
const APPLE_404_RETRY_DELAY_MS = 5000;
const APPLE_REQUEST_TIMEOUT_MS = 5000;
const MAX_REQUEST_BODY_BYTES = 8192;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN_RE = /^[A-Za-z0-9+/=_-]{8,4096}$/;

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, {
    status,
    headers: {
      ...corsHeaders,
      "Cache-Control": "no-store",
    },
  });
}

export interface AppleAdsAttributionPayload {
  attribution: boolean;
  org_id: number | null;
  campaign_id: number | null;
  ad_group_id: number | null;
  keyword_id: number | null;
  ad_id: number | null;
  country_or_region: string | null;
  conversion_type: string | null;
  click_date: string | null;
  impression_date: string | null;
  claim_type: string | null;
  supply_placement: string | null;
}

export interface AppleAdsAttributionRow extends AppleAdsAttributionPayload {
  analytics_client_id: string;
  user_id: string | null;
  raw: Record<string, unknown>;
  token_hash?: string | null;
  linked_at: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface AppleAdsAttributionInsert extends AppleAdsAttributionPayload {
  analytics_client_id: string;
  user_id: string | null;
  raw: Record<string, unknown>;
  token_hash: string | null;
  linked_at: string | null;
}

export type InsertAttributionResult =
  | { kind: "inserted"; row: AppleAdsAttributionRow }
  | { kind: "conflict"; row: AppleAdsAttributionRow | null }
  | { kind: "token_reused" }
  | { kind: "error" };

export type LinkUserResult =
  | { kind: "linked"; userId: string }
  | { kind: "already_linked"; userId: string }
  | { kind: "already_linked_other" }
  | { kind: "not_found" }
  | { kind: "error" };

export interface AttributionStore {
  getUserFromJwt(jwt: string): Promise<{ id: string } | null>;
  findByClientId(clientId: string): Promise<{ row: AppleAdsAttributionRow | null; error: boolean }>;
  findByTokenHash(tokenHash: string): Promise<{ row: AppleAdsAttributionRow | null; error: boolean }>;
  insertIfAbsent(row: AppleAdsAttributionInsert): Promise<InsertAttributionResult>;
  linkUserIfNull(clientId: string, userId: string, linkedAt: string): Promise<LinkUserResult>;
}

export interface AppleAdsAttributionDeps {
  store?: AttributionStore;
  fetchFn?: typeof fetch;
  sleepMs?: (ms: number) => Promise<void>;
  now?: () => Date;
  anonKey?: string;
}

const ATTRIBUTION_SELECT_COLUMNS = [
  "analytics_client_id",
  "user_id",
  "attribution",
  "org_id",
  "campaign_id",
  "ad_group_id",
  "keyword_id",
  "ad_id",
  "country_or_region",
  "conversion_type",
  "click_date",
  "impression_date",
  "claim_type",
  "supply_placement",
  "raw",
  "token_hash",
  "linked_at",
  "created_at",
  "updated_at",
].join(", ");

function createSupabaseStore(supabaseUrl: string, serviceRoleKey: string): AttributionStore {
  const client = createClient(supabaseUrl, serviceRoleKey);

  const findByClientId = async (
    clientId: string,
  ): Promise<{ row: AppleAdsAttributionRow | null; error: boolean }> => {
    const { data, error } = await client
      .from("apple_ads_attributions")
      .select(ATTRIBUTION_SELECT_COLUMNS)
      .eq("analytics_client_id", clientId)
      .maybeSingle();

    if (error) {
      return { row: null, error: true };
    }
    return {
      row: (data as AppleAdsAttributionRow | null) ?? null,
      error: false,
    };
  };

  const findByTokenHash = async (
    tokenHash: string,
  ): Promise<{ row: AppleAdsAttributionRow | null; error: boolean }> => {
    const { data, error } = await client
      .from("apple_ads_attributions")
      .select(ATTRIBUTION_SELECT_COLUMNS)
      .eq("token_hash", tokenHash)
      .maybeSingle();

    if (error) {
      return { row: null, error: true };
    }
    return {
      row: (data as AppleAdsAttributionRow | null) ?? null,
      error: false,
    };
  };

  return {
    async getUserFromJwt(jwt: string): Promise<{ id: string } | null> {
      const { data, error } = await client.auth.getUser(jwt);
      if (error || !data?.user?.id) {
        return null;
      }
      return { id: data.user.id.toLowerCase() };
    },

    findByClientId,
    findByTokenHash,

    async insertIfAbsent(row: AppleAdsAttributionInsert): Promise<InsertAttributionResult> {
      const { data, error } = await client
        .from("apple_ads_attributions")
        .upsert(row, { onConflict: "analytics_client_id", ignoreDuplicates: true })
        .select(ATTRIBUTION_SELECT_COLUMNS);

      if (error) {
        if (error.code === "23505" && row.token_hash) {
          const tokenMatch = await findByTokenHash(row.token_hash);
          if (
            !tokenMatch.error &&
            tokenMatch.row &&
            tokenMatch.row.analytics_client_id !== row.analytics_client_id
          ) {
            return { kind: "token_reused" };
          }
        }
        return { kind: "error" };
      }

      if (Array.isArray(data) && data.length > 0) {
        return { kind: "inserted", row: (data[0] as unknown) as AppleAdsAttributionRow };
      }

      const existing = await findByClientId(row.analytics_client_id);
      if (existing.error) {
        return { kind: "error" };
      }
      return { kind: "conflict", row: existing.row };
    },

    async linkUserIfNull(
      clientId: string,
      userId: string,
      linkedAt: string,
    ): Promise<LinkUserResult> {
      const { data, error } = await client
        .from("apple_ads_attributions")
        .update({
          user_id: userId,
          linked_at: linkedAt,
          updated_at: linkedAt,
        })
        .eq("analytics_client_id", clientId)
        .is("user_id", null)
        .select("analytics_client_id, user_id");

      if (error) {
        return { kind: "error" };
      }

      if (Array.isArray(data) && data.length > 0) {
        return { kind: "linked", userId };
      }

      const existing = await findByClientId(clientId);
      if (existing.error) {
        return { kind: "error" };
      }
      if (!existing.row) {
        return { kind: "not_found" };
      }
      if (existing.row.user_id === userId) {
        return { kind: "already_linked", userId };
      }
      if (existing.row.user_id !== null) {
        return { kind: "already_linked_other" };
      }
      return { kind: "error" };
    },
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function normalizeClientId(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  return UUID_RE.test(value) ? value.toLowerCase() : null;
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function visibleLinkedUserId(
  rowUserId: string | null,
  authenticatedUserId: string | null,
): string | null {
  if (authenticatedUserId !== null && rowUserId === authenticatedUserId) {
    return rowUserId;
  }
  return null;
}

async function readJsonBodyWithLimit(
  req: Request,
  maxBytes: number,
): Promise<{ ok: true; value: unknown } | { ok: false; status: number; error: string }> {
  const contentLengthHeader = req.headers.get("Content-Length");
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return { ok: false, status: 413, error: "Payload too large" };
    }
  }

  if (!req.body) {
    return { ok: false, status: 400, error: "Invalid JSON body" };
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel();
          return { ok: false, status: 413, error: "Payload too large" };
        }
        chunks.push(value);
      }
    }
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON body" };
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder().decode(combined);
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON body" };
  }
}

function isValidAttributionToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_RE.test(value);
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.get("Authorization");
  if (!header) {
    return null;
  }
  const match = header.match(/^Bearer\s+(\S+)$/i);
  return match?.[1] ?? null;
}

function parseOptionalBigIntNumber(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    return null;
  }
  return value;
}

function parseOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseOptionalTimestamp(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) {
    return null;
  }
  return new Date(ms).toISOString();
}

function toPayload(row: AppleAdsAttributionPayload): AppleAdsAttributionPayload {
  return {
    attribution: row.attribution,
    org_id: row.org_id,
    campaign_id: row.campaign_id,
    ad_group_id: row.ad_group_id,
    keyword_id: row.keyword_id,
    ad_id: row.ad_id,
    country_or_region: row.country_or_region,
    conversion_type: row.conversion_type,
    click_date: row.click_date,
    impression_date: row.impression_date,
    claim_type: row.claim_type,
    supply_placement: row.supply_placement,
  };
}

function parseApplePayload(raw: Record<string, unknown>): AppleAdsAttributionPayload | null {
  if (typeof raw.attribution !== "boolean") {
    return null;
  }
  return {
    attribution: raw.attribution,
    org_id: parseOptionalBigIntNumber(raw.orgId),
    campaign_id: parseOptionalBigIntNumber(raw.campaignId),
    ad_group_id: parseOptionalBigIntNumber(raw.adGroupId),
    keyword_id: parseOptionalBigIntNumber(raw.keywordId),
    ad_id: parseOptionalBigIntNumber(raw.adId),
    country_or_region: parseOptionalString(raw.countryOrRegion),
    conversion_type: parseOptionalString(raw.conversionType),
    click_date: parseOptionalTimestamp(raw.clickDate),
    impression_date: parseOptionalTimestamp(raw.impressionDate),
    claim_type: parseOptionalString(raw.claimType),
    supply_placement: parseOptionalString(raw.supplyPlacement),
  };
}

type AppleFetchResult =
  | { kind: "resolved"; payload: AppleAdsAttributionPayload; raw: Record<string, unknown> }
  | { kind: "invalid"; reason: string }
  | { kind: "retry_later"; reason: string; attempts: number };

async function fetchAppleAttribution(
  token: string,
  fetchFn: typeof fetch,
  sleepMs: (ms: number) => Promise<void>,
): Promise<AppleFetchResult> {
  for (let attempt = 1; attempt <= APPLE_MAX_ATTEMPTS; attempt++) {
    let response: Response;
    try {
      response = await fetchFn(APPLE_ATTRIBUTION_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "text/plain",
        },
        body: token,
        signal: AbortSignal.timeout(APPLE_REQUEST_TIMEOUT_MS),
      });
    } catch {
      return { kind: "retry_later", reason: "apple_network_error", attempts: attempt };
    }

    if (response.status === 200) {
      let json: unknown;
      try {
        json = await response.json();
      } catch {
        return { kind: "retry_later", reason: "apple_malformed_response", attempts: attempt };
      }
      const record = asRecord(json);
      if (!record) {
        return { kind: "retry_later", reason: "apple_malformed_response", attempts: attempt };
      }
      const payload = parseApplePayload(record);
      if (!payload) {
        return { kind: "retry_later", reason: "apple_malformed_response", attempts: attempt };
      }
      return { kind: "resolved", payload, raw: record };
    }

    await response.body?.cancel();

    if (response.status === 400) {
      return { kind: "invalid", reason: "apple_invalid_token" };
    }

    if (response.status === 404) {
      if (attempt < APPLE_MAX_ATTEMPTS) {
        await sleepMs(APPLE_404_RETRY_DELAY_MS);
        continue;
      }
      return { kind: "retry_later", reason: "apple_not_ready", attempts: attempt };
    }

    return { kind: "retry_later", reason: "apple_upstream_error", attempts: attempt };
  }

  return { kind: "retry_later", reason: "apple_not_ready", attempts: APPLE_MAX_ATTEMPTS };
}

export async function handleAppleAdsAttributionRequest(
  req: Request,
  deps: AppleAdsAttributionDeps = {},
): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const parsedBody = await readJsonBodyWithLimit(req, MAX_REQUEST_BODY_BYTES);
  if (!parsedBody.ok) {
    return jsonResponse({ status: "invalid", error: parsedBody.error }, parsedBody.status);
  }

  const body = asRecord(parsedBody.value);
  if (!body) {
    return jsonResponse({ status: "invalid", error: "Invalid JSON body" }, 400);
  }

  const action = body.action === undefined ? "record" : body.action;
  if (action !== "record" && action !== "link") {
    return jsonResponse({ status: "invalid", error: "Invalid action" }, 400);
  }

  const clientId = normalizeClientId(body.analytics_client_id);
  if (!clientId) {
    return jsonResponse({ status: "invalid", error: "Invalid analytics_client_id" }, 400);
  }

  const store =
    deps.store ??
    createSupabaseStore(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );
  const fetchFn = deps.fetchFn ?? globalThis.fetch;
  const sleepMs = deps.sleepMs ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const nowIso = (deps.now ?? (() => new Date()))().toISOString();
  const anonKey = deps.anonKey ?? Deno.env.get("SUPABASE_ANON_KEY")?.trim() ?? "";

  const bearerToken = extractBearerToken(req);
  const candidateUserJwt =
    bearerToken && bearerToken !== anonKey ? bearerToken : null;

  let authenticatedUserId: string | null = null;
  if (candidateUserJwt) {
    const user = await store.getUserFromJwt(candidateUserJwt);
    authenticatedUserId = user?.id ?? null;
  }

  if (action === "link") {
    if (!authenticatedUserId) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const linkResult = await store.linkUserIfNull(clientId, authenticatedUserId, nowIso);
    switch (linkResult.kind) {
      case "linked":
        return jsonResponse({ status: "linked", user_id: linkResult.userId });
      case "already_linked":
        return jsonResponse({ status: "already_linked", user_id: linkResult.userId });
      case "already_linked_other":
        return jsonResponse({ status: "already_linked_other" });
      case "not_found":
        return jsonResponse({ status: "not_found" });
      case "error":
        return jsonResponse({ status: "retry_later", reason: "db_error" });
    }
  }

  // action === "record"
  const token = body.attribution_token;
  if (!isValidAttributionToken(token)) {
    return jsonResponse({ status: "invalid", error: "Invalid attribution_token" }, 400);
  }

  const existingLookup = await store.findByClientId(clientId);
  if (existingLookup.error) {
    return jsonResponse({ status: "retry_later", reason: "db_error" });
  }

  const resolveExistingRow = async (existingRow: AppleAdsAttributionRow) => {
    let linkedUserId = existingRow.user_id;
    if (linkedUserId === null && authenticatedUserId !== null) {
      const linkResult = await store.linkUserIfNull(clientId, authenticatedUserId, nowIso);
      if (linkResult.kind === "linked" || linkResult.kind === "already_linked") {
        linkedUserId = linkResult.userId;
      }
    }
    return jsonResponse({
      status: "resolved",
      already_recorded: true,
      linked_user_id: visibleLinkedUserId(linkedUserId, authenticatedUserId),
      payload: toPayload(existingRow),
    });
  };

  if (existingLookup.row) {
    return await resolveExistingRow(existingLookup.row);
  }

  const tokenHash = await sha256Hex(token);
  const tokenLookup = await store.findByTokenHash(tokenHash);
  if (tokenLookup.error) {
    return jsonResponse({ status: "retry_later", reason: "db_error" });
  }
  if (tokenLookup.row) {
    if (tokenLookup.row.analytics_client_id !== clientId) {
      return jsonResponse({
        status: "invalid",
        reason: "token_reused",
      });
    }
    return await resolveExistingRow(tokenLookup.row);
  }

  const appleResult = await fetchAppleAttribution(token, fetchFn, sleepMs);
  if (appleResult.kind === "invalid") {
    return jsonResponse({
      status: "invalid",
      reason: appleResult.reason,
    });
  }
  if (appleResult.kind === "retry_later") {
    return jsonResponse({
      status: "retry_later",
      reason: appleResult.reason,
      attempts: appleResult.attempts,
    });
  }

  const insertResult = await store.insertIfAbsent({
    analytics_client_id: clientId,
    user_id: authenticatedUserId,
    ...appleResult.payload,
    raw: appleResult.raw,
    token_hash: tokenHash,
    linked_at: authenticatedUserId ? nowIso : null,
  });

  if (insertResult.kind === "error") {
    return jsonResponse({ status: "retry_later", reason: "db_error" });
  }

  if (insertResult.kind === "token_reused") {
    return jsonResponse({
      status: "invalid",
      reason: "token_reused",
    });
  }

  if (insertResult.kind === "conflict") {
    const existingRow = insertResult.row;
    if (!existingRow) {
      return jsonResponse({ status: "retry_later", reason: "db_error" });
    }
    return await resolveExistingRow(existingRow);
  }

  return jsonResponse({
    status: "resolved",
    already_recorded: false,
    linked_user_id: visibleLinkedUserId(insertResult.row.user_id, authenticatedUserId),
    payload: toPayload(insertResult.row),
  });
}
