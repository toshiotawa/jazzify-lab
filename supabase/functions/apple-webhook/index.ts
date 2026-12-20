import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  APPLE_DEFAULT_BUNDLE_ID,
  ACTIVE_APPLE_ENTITLEMENT_LIST,
  BLOCKING_ENTITLEMENT_LIST,
  decideAppleClientSync,
  effectiveApplePeriodEndMs,
  isAppleCoachingProduct,
  isAppleFreeTrialOffer,
  mapAppleNotification,
  nextAppleTrialUsed,
  normalizeUuidString,
  planCodeForAppleProduct,
  rankForAppleSubscription,
  resolveAllowedAppleEnvironments,
  shouldExpireAppleCoachingOnNotification,
  shouldSkipAppleMirrorForExistingProvider,
  validateVerifiedAppleTransaction,
  type AppleEntitlementState,
  type AppleNotificationPayload,
  type AppleRenewalInfo,
  type AppleTransactionInfo,
  type ExistingAppleCoachingSnapshot,
  type ExistingAppleSubscriptionSnapshot,
} from "../_shared/appleBilling.ts";
import {
  AppleJwsVerificationError,
  verifyAppleJws,
} from "../_shared/appleJwsVerifier.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getExpectedBundleId(): string {
  const configured = Deno.env.get("APPLE_BUNDLE_ID")?.trim();
  return configured && configured.length > 0 ? configured : APPLE_DEFAULT_BUNDLE_ID;
}

function getAllowedEnvironments(): Set<string> {
  return resolveAllowedAppleEnvironments(Deno.env.get("APPLE_ALLOWED_ENVIRONMENTS"));
}

async function recordUserMilestoneSafe(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  milestone: "trial_start",
): Promise<void> {
  try {
    const { error } = await supabase.rpc("record_user_milestone", {
      p_user_id: userId,
      p_milestone: milestone,
      p_source: null,
    });
    if (error) {
      /* analytics must not block webhook processing */
    }
  } catch {
    /* analytics must not block webhook processing */
  }
}

async function isOriginalTransactionOwnedByOtherUser(
  supabase: ReturnType<typeof createClient>,
  originalTransactionId: string,
  userId: string,
): Promise<boolean> {
  const [{ data: otherSub, error: subErr }, { data: otherCoaching, error: coachingErr }] =
    await Promise.all([
      supabase
        .from("subscriptions")
        .select("user_id")
        .eq("provider", "apple")
        .eq("provider_subscription_id", originalTransactionId)
        .neq("user_id", userId)
        .limit(1)
        .maybeSingle(),
      supabase
        .from("coaching_subscriptions")
        .select("user_id")
        .eq("provider", "apple")
        .eq("provider_subscription_id", originalTransactionId)
        .neq("user_id", userId)
        .limit(1)
        .maybeSingle(),
    ]);

  if (subErr || coachingErr) {
    throw new Error(
      `Ownership lookup failed: ${subErr?.message ?? coachingErr?.message ?? "unknown"}`,
    );
  }
  return otherSub != null || otherCoaching != null;
}

async function resolveUserIdFromOriginalTransactionId(
  supabase: ReturnType<typeof createClient>,
  originalTransactionId: string,
): Promise<string | null> {
  const { data: subRow } = await supabase
    .from("subscriptions")
    .select("user_id")
    .eq("provider", "apple")
    .eq("provider_subscription_id", originalTransactionId)
    .limit(1)
    .maybeSingle();
  if (typeof subRow?.user_id === "string") {
    return normalizeUuidString(subRow.user_id);
  }

  const { data: coachingRow } = await supabase
    .from("coaching_subscriptions")
    .select("user_id")
    .eq("provider", "apple")
    .eq("provider_subscription_id", originalTransactionId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (typeof coachingRow?.user_id === "string") {
    return normalizeUuidString(coachingRow.user_id);
  }

  return null;
}

async function syncAppleCoachingSubscription(
  supabase: ReturnType<typeof createClient>,
  input: {
    userId: string;
    originalTransactionId: string;
    productId: string;
    status: string;
    entitlementState: AppleEntitlementState;
    expiresDateMs?: number;
    nowIso: string;
    clearPendingCancel?: boolean;
    pendingCancelEffectiveAt?: string | null;
    pendingCancelStatus?: "scheduled" | null;
  },
): Promise<{ synced: boolean; skipped?: "active_other_provider_coaching" }> {
  const { data: activeOtherCoaching, error: otherErr } = await supabase
    .from("coaching_subscriptions")
    .select("id")
    .eq("user_id", input.userId)
    .neq("provider", "apple")
    .in("entitlement_state", [...BLOCKING_ENTITLEMENT_LIST])
    .limit(1)
    .maybeSingle();

  if (otherErr) {
    throw new Error(`coaching_subscriptions lookup failed: ${otherErr.message}`);
  }

  if (activeOtherCoaching) {
    return { synced: false, skipped: "active_other_provider_coaching" };
  }

  const payload: Record<string, unknown> = {
    user_id: input.userId,
    provider: "apple",
    provider_subscription_id: input.originalTransactionId,
    provider_product_id: input.productId,
    status: input.status,
    entitlement_state: input.entitlementState,
    billing_currency: "JPY",
    billing_interval: "month",
    last_verified_at: input.nowIso,
    provider_updated_at: input.nowIso,
    updated_at: input.nowIso,
  };

  if (input.expiresDateMs !== undefined) {
    payload.current_period_ends_at = new Date(input.expiresDateMs).toISOString();
  }

  if (input.clearPendingCancel) {
    payload.pending_cancel_effective_at = null;
    payload.pending_cancel_status = null;
  } else if (input.pendingCancelEffectiveAt !== undefined) {
    payload.pending_cancel_effective_at = input.pendingCancelEffectiveAt;
    payload.pending_cancel_status = input.pendingCancelStatus ?? null;
  }

  const { data: existingByTx, error: txLookupErr } = await supabase
    .from("coaching_subscriptions")
    .select("id")
    .eq("provider", "apple")
    .eq("provider_subscription_id", input.originalTransactionId)
    .eq("user_id", input.userId)
    .maybeSingle();

  if (txLookupErr) {
    throw new Error(`coaching_subscriptions lookup by tx failed: ${txLookupErr.message}`);
  }

  let existingRow = existingByTx;
  if (!existingRow) {
    const { data: latestAppleCoaching, error: latestErr } = await supabase
      .from("coaching_subscriptions")
      .select("id")
      .eq("user_id", input.userId)
      .eq("provider", "apple")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latestErr) {
      throw new Error(`coaching_subscriptions latest lookup failed: ${latestErr.message}`);
    }
    existingRow = latestAppleCoaching;
  }

  if (existingRow?.id !== undefined) {
    const { error } = await supabase
      .from("coaching_subscriptions")
      .update(payload)
      .eq("id", existingRow.id);
    if (error) {
      throw new Error(`coaching_subscriptions update failed: ${error.message}`);
    }
    return { synced: true };
  }

  const { error } = await supabase.from("coaching_subscriptions").insert(payload);
  if (error) {
    throw new Error(`coaching_subscriptions insert failed: ${error.message}`);
  }
  return { synced: true };
}

async function expireAppleCoachingSubscriptionIfActive(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  nowIso: string,
): Promise<void> {
  const { error } = await supabase
    .from("coaching_subscriptions")
    .update({
      status: "expired",
      entitlement_state: "expired",
      pending_cancel_effective_at: null,
      pending_cancel_status: null,
      last_verified_at: nowIso,
      provider_updated_at: nowIso,
      updated_at: nowIso,
    })
    .eq("user_id", userId)
    .eq("provider", "apple")
    .neq("entitlement_state", "expired");

  if (error) {
    throw new Error(`coaching_subscriptions expire failed: ${error.message}`);
  }
}

async function updateAppleCoachingPendingCancel(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  pendingCancelEffectiveAt: string | null,
  pendingCancelStatus: "scheduled" | null,
  nowIso: string,
): Promise<void> {
  const { error } = await supabase
    .from("coaching_subscriptions")
    .update({
      pending_cancel_effective_at: pendingCancelEffectiveAt,
      pending_cancel_status: pendingCancelStatus,
      last_verified_at: nowIso,
      provider_updated_at: nowIso,
      updated_at: nowIso,
    })
    .eq("user_id", userId)
    .eq("provider", "apple")
    .in("entitlement_state", [...ACTIVE_APPLE_ENTITLEMENT_LIST]);

  if (error) {
    throw new Error(`coaching_subscriptions pending cancel update failed: ${error.message}`);
  }
}

async function handleClientSync(
  req: Request,
  supabase: ReturnType<typeof createClient>,
  body: Record<string, unknown>,
): Promise<Response> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }
  const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
  if (authErr || !user) {
    return jsonResponse({ error: "Invalid token" }, 401);
  }
  const authUserId = normalizeUuidString(user.id);
  if (!authUserId) {
    return jsonResponse({ error: "Invalid user id" }, 401);
  }

  const signedTransactionInfo =
    typeof body.signedTransactionInfo === "string" ? body.signedTransactionInfo.trim() : "";
  if (!signedTransactionInfo) {
    return jsonResponse({ error: "Missing signedTransactionInfo" }, 400);
  }

  const nowMs = Date.now();
  let verifiedTx: AppleTransactionInfo;
  try {
    const verified = await verifyAppleJws<AppleTransactionInfo>(signedTransactionInfo, { nowMs });
    verifiedTx = verified.payload;
  } catch (err) {
    const code = err instanceof AppleJwsVerificationError ? err.code : "jws_verification_failed";
    return jsonResponse({ error: "Invalid Apple transaction signature", code }, 401);
  }

  const validation = validateVerifiedAppleTransaction(verifiedTx, {
    expectedBundleId: getExpectedBundleId(),
    allowedEnvironments: getAllowedEnvironments(),
    forClientSync: true,
    authUserId,
    nowMs,
  });

  if (!validation.ok) {
    return jsonResponse({ error: validation.error }, validation.statusCode);
  }

  if (
    await isOriginalTransactionOwnedByOtherUser(
      supabase,
      validation.originalTransactionId,
      user.id,
    )
  ) {
    return jsonResponse({ error: "transaction_belongs_to_another_account" }, 403);
  }

  const [{ data: existing, error: existingErr }, { data: otherCoaching, error: otherCoachingErr }] =
    await Promise.all([
      supabase
        .from("subscriptions")
        .select(
          "provider, provider_subscription_id, entitlement_state, status, provider_product_id, plan_code, current_period_ends_at, trial_used, trial_used_at",
        )
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("coaching_subscriptions")
        .select("provider, provider_subscription_id, entitlement_state, status, current_period_ends_at")
        .eq("user_id", user.id)
        .neq("provider", "apple")
        .in("entitlement_state", [...BLOCKING_ENTITLEMENT_LIST])
        .limit(1)
        .maybeSingle(),
    ]);

  if (existingErr || otherCoachingErr) {
    return jsonResponse({ error: "subscription_lookup_failed" }, 500);
  }

  const expiresDateMs = validation.expiresDateMs as number;
  const decision = decideAppleClientSync(
    (existing as ExistingAppleSubscriptionSnapshot | null) ?? null,
    (otherCoaching as ExistingAppleCoachingSnapshot | null) ?? null,
    {
      originalTransactionId: validation.originalTransactionId,
      productId: validation.productId,
      expiresDateMs,
      isFreeTrial: validation.isFreeTrial,
    },
  );

  if (decision.action === "conflict") {
    return jsonResponse({ error: decision.reason }, 409);
  }

  if (decision.action === "skip") {
    return jsonResponse({ success: true, skipped: decision.reason }, 200);
  }

  const nowIso = new Date(nowMs).toISOString();
  const upsertData: Record<string, unknown> = {
    user_id: user.id,
    provider: "apple",
    provider_subscription_id: validation.originalTransactionId,
    provider_product_id: validation.productId,
    plan_code: decision.planCode,
    status: decision.status,
    entitlement_state: decision.entitlementState,
    current_period_ends_at: new Date(expiresDateMs).toISOString(),
    trial_used: decision.trialUsed,
    updated_at: nowIso,
  };
  if (decision.trialBecameUsed) {
    upsertData.trial_used_at = nowIso;
  }

  const { error: upsertErr } = await supabase
    .from("subscriptions")
    .upsert(upsertData, { onConflict: "user_id" });

  if (upsertErr) {
    return jsonResponse({ error: "upsert_failed", details: upsertErr.message }, 500);
  }

  const nextRank = rankForAppleSubscription(decision.entitlementState);
  const { error: profileErr } = await supabase
    .from("profiles")
    .update({ rank: nextRank })
    .eq("id", user.id);

  if (profileErr) {
    return jsonResponse({ error: "profile_update_failed", details: profileErr.message }, 500);
  }

  if (decision.syncCoaching) {
    const coachingResult = await syncAppleCoachingSubscription(supabase, {
      userId: user.id,
      originalTransactionId: validation.originalTransactionId,
      productId: validation.productId,
      status: decision.status,
      entitlementState: decision.entitlementState,
      expiresDateMs,
      nowIso,
      clearPendingCancel: decision.clearCoachingPendingCancel,
    });
    if (!coachingResult.synced) {
      return jsonResponse(
        { error: coachingResult.skipped ?? "coaching_sync_blocked" },
        409,
      );
    }
  } else if (decision.expireAppleCoaching) {
    await expireAppleCoachingSubscriptionIfActive(supabase, user.id, nowIso);
  }

  if (decision.trialBecameUsed) {
    await recordUserMilestoneSafe(supabase, user.id, "trial_start");
  }

  return jsonResponse({
    success: true,
    productId: validation.productId,
    entitlementState: decision.entitlementState,
    coachingSynced: decision.syncCoaching,
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    const rawBody: unknown = await req.json();
    if (typeof rawBody !== "object" || rawBody === null || Array.isArray(rawBody)) {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }
    const body = rawBody as Record<string, unknown>;

    if (body.action === "client_sync") {
      return await handleClientSync(req, supabase, body);
    }

    const signedPayload = typeof body.signedPayload === "string" ? body.signedPayload.trim() : "";
    if (!signedPayload) {
      return jsonResponse({ error: "Missing signedPayload" }, 400);
    }

    const nowMs = Date.now();
    const expectedBundleId = getExpectedBundleId();
    const allowedEnvironments = getAllowedEnvironments();

    let notification: AppleNotificationPayload;
    try {
      const verifiedNotification = await verifyAppleJws<AppleNotificationPayload>(signedPayload, {
        nowMs,
      });
      notification = verifiedNotification.payload;
    } catch (err) {
      const code = err instanceof AppleJwsVerificationError ? err.code : "jws_verification_failed";
      return jsonResponse({ error: "Invalid Apple notification signature", code }, 401);
    }

    const { notificationType, subtype, data, notificationUUID } = notification;
    if (typeof notificationType !== "string" || notificationType.length === 0) {
      return jsonResponse({ error: "Missing notificationType" }, 400);
    }

    if (data?.bundleId && data.bundleId !== expectedBundleId) {
      return jsonResponse({ error: "bundle_id_mismatch" }, 403);
    }
    if (data?.environment && (data.environment === "Xcode" || !allowedEnvironments.has(data.environment))) {
      return jsonResponse({ error: "disallowed_apple_environment" }, 403);
    }

    let transactionInfo: AppleTransactionInfo = {};
    if (typeof data?.signedTransactionInfo === "string" && data.signedTransactionInfo.trim().length > 0) {
      try {
        const verifiedTx = await verifyAppleJws<AppleTransactionInfo>(
          data.signedTransactionInfo.trim(),
          { nowMs },
        );
        transactionInfo = verifiedTx.payload;
      } catch (err) {
        const code = err instanceof AppleJwsVerificationError ? err.code : "jws_verification_failed";
        return jsonResponse({ error: "Invalid signedTransactionInfo signature", code }, 401);
      }

      const txValidation = validateVerifiedAppleTransaction(transactionInfo, {
        expectedBundleId,
        allowedEnvironments,
        forClientSync: false,
        nowMs,
      });
      if (!txValidation.ok) {
        return jsonResponse({ error: txValidation.error }, txValidation.statusCode);
      }
    }

    let renewalInfo: AppleRenewalInfo = {};
    if (typeof data?.signedRenewalInfo === "string" && data.signedRenewalInfo.trim().length > 0) {
      try {
        const verifiedRenewal = await verifyAppleJws<AppleRenewalInfo>(
          data.signedRenewalInfo.trim(),
          { nowMs },
        );
        renewalInfo = verifiedRenewal.payload;
      } catch (err) {
        const code = err instanceof AppleJwsVerificationError ? err.code : "jws_verification_failed";
        return jsonResponse({ error: "Invalid signedRenewalInfo signature", code }, 401);
      }
    }

    const originalTransactionId =
      typeof transactionInfo.originalTransactionId === "string"
        ? transactionInfo.originalTransactionId.trim()
        : undefined;
    const rawAppAccountToken =
      typeof transactionInfo.appAccountToken === "string"
        ? normalizeUuidString(transactionInfo.appAccountToken)
        : null;
    const resolvedUserId =
      rawAppAccountToken ??
      (originalTransactionId
        ? await resolveUserIdFromOriginalTransactionId(supabase, originalTransactionId)
        : null);

    const productId =
      typeof transactionInfo.productId === "string" ? transactionInfo.productId.trim() : undefined;
    const rawExpiresDate =
      typeof transactionInfo.expiresDate === "number" && Number.isFinite(transactionInfo.expiresDate)
        ? transactionInfo.expiresDate
        : undefined;
    const isFreeTrial = isAppleFreeTrialOffer(transactionInfo);

    await supabase.from("subscription_events").insert({
      user_id: resolvedUserId,
      provider: "apple",
      event_type: notificationType + (subtype ? `:${subtype}` : ""),
      provider_event_id:
        typeof notificationUUID === "string" && notificationUUID.length > 0
          ? notificationUUID
          : (originalTransactionId ?? null),
      payload: {
        notification: notificationType,
        subtype: subtype ?? null,
        environment: data?.environment ?? transactionInfo.environment ?? null,
        transactionInfo,
        renewalInfo,
      },
    });

    if (notificationType === "TEST") {
      return jsonResponse({ received: true, skipped: "test_notification" });
    }

    if (!resolvedUserId || !originalTransactionId) {
      return jsonResponse({ received: true, skipped: "no_user_mapping" });
    }

    const { data: existingSub, error: existingSubErr } = await supabase
      .from("subscriptions")
      .select(
        "provider, provider_subscription_id, entitlement_state, status, plan_code, provider_product_id, current_period_ends_at, trial_used, trial_used_at",
      )
      .eq("user_id", resolvedUserId)
      .maybeSingle();

    if (existingSubErr) {
      throw new Error(`subscriptions lookup failed: ${existingSubErr.message}`);
    }

    if (shouldSkipAppleMirrorForExistingProvider(existingSub as ExistingAppleSubscriptionSnapshot | null)) {
      return jsonResponse({ received: true, skipped: "active_other_provider" });
    }

    const nowIso = new Date(nowMs).toISOString();

    if (notificationType === "DID_CHANGE_RENEWAL_PREF" && subtype !== "UPGRADE") {
      const nextProductId =
        typeof renewalInfo.autoRenewProductId === "string"
          ? renewalInfo.autoRenewProductId.trim()
          : undefined;
      if (subtype === "DOWNGRADE" && !isAppleCoachingProduct(nextProductId) && rawExpiresDate !== undefined) {
        await updateAppleCoachingPendingCancel(
          supabase,
          resolvedUserId,
          new Date(rawExpiresDate).toISOString(),
          "scheduled",
          nowIso,
        );
      } else if (isAppleCoachingProduct(nextProductId)) {
        await updateAppleCoachingPendingCancel(supabase, resolvedUserId, null, null, nowIso);
      }
      return jsonResponse({ received: true, skipped: "renewal_pref_change" });
    }

    const mapped = mapAppleNotification(notificationType, subtype, rawExpiresDate, isFreeTrial, nowMs);
    if (!mapped) {
      return jsonResponse({ received: true, skipped: "non_entitlement_notification" });
    }

    const effectiveExpiresDateMs = effectiveApplePeriodEndMs(mapped, transactionInfo, renewalInfo);

    const planCode =
      planCodeForAppleProduct(productId) ??
      (existingSub as ExistingAppleSubscriptionSnapshot | null)?.plan_code ??
      "core_monthly";

    const existingTrialUsed = existingSub?.trial_used === true;
    const nextTrialUsed = nextAppleTrialUsed(existingTrialUsed, mapped.trialUsed);
    const trialBecameUsed = nextTrialUsed && !existingTrialUsed;

    const upsertData: Record<string, unknown> = {
      user_id: resolvedUserId,
      provider: "apple",
      provider_subscription_id: originalTransactionId,
      plan_code: planCode,
      status: mapped.status,
      entitlement_state: mapped.entitlementState,
      trial_used: nextTrialUsed,
      updated_at: nowIso,
    };

    if (productId) {
      upsertData.provider_product_id = productId;
    }

    if (effectiveExpiresDateMs !== undefined) {
      upsertData.current_period_ends_at = new Date(effectiveExpiresDateMs).toISOString();
    }

    if (mapped.entitlementState === "cancelled_but_active_until_end" && effectiveExpiresDateMs !== undefined) {
      upsertData.pending_cancel_effective_at = new Date(effectiveExpiresDateMs).toISOString();
      upsertData.pending_cancel_status = "scheduled";
    } else if (mapped.entitlementState === "active" || mapped.entitlementState === "expired") {
      upsertData.pending_cancel_effective_at = null;
      upsertData.pending_cancel_status = null;
    }

    if (trialBecameUsed) {
      upsertData.trial_used_at = nowIso;
    }

    const { error: upsertErr } = await supabase
      .from("subscriptions")
      .upsert(upsertData, { onConflict: "user_id" });

    if (upsertErr) {
      throw new Error(`subscriptions upsert failed: ${upsertErr.message}`);
    }

    const rank = rankForAppleSubscription(mapped.entitlementState);
    const { error: profileErr } = await supabase
      .from("profiles")
      .update({ rank })
      .eq("id", resolvedUserId);

    if (profileErr) {
      throw new Error(`profiles rank update failed: ${profileErr.message}`);
    }

    if (isAppleCoachingProduct(productId) && productId) {
      const shouldSetCancelSchedule =
        mapped.entitlementState === "cancelled_but_active_until_end" &&
        effectiveExpiresDateMs !== undefined;
      await syncAppleCoachingSubscription(supabase, {
        userId: resolvedUserId,
        originalTransactionId,
        productId,
        status: mapped.status,
        entitlementState: mapped.entitlementState,
        expiresDateMs: effectiveExpiresDateMs,
        nowIso,
        clearPendingCancel:
          mapped.entitlementState === "active" || mapped.entitlementState === "expired",
        pendingCancelEffectiveAt: shouldSetCancelSchedule
          ? new Date(effectiveExpiresDateMs).toISOString()
          : undefined,
        pendingCancelStatus: shouldSetCancelSchedule ? "scheduled" : undefined,
      });
    } else if (
      shouldExpireAppleCoachingOnNotification(
        notificationType,
        productId,
        mapped.entitlementState,
      )
    ) {
      await expireAppleCoachingSubscriptionIfActive(supabase, resolvedUserId, nowIso);
    }

    if (trialBecameUsed) {
      await recordUserMilestoneSafe(supabase, resolvedUserId, "trial_start");
    }

    return jsonResponse({ received: true, status: mapped.status, entitlementState: mapped.entitlementState });
  } catch (_err) {
    return jsonResponse({ error: "Internal server error" }, 500);
  }
});
