import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type EntitlementState =
  | "active"
  | "payment_issue_with_access"
  | "payment_issue_no_access"
  | "cancelled_but_active_until_end"
  | "expired";

interface AppleNotification {
  notificationType: string;
  subtype?: string;
  data?: {
    signedTransactionInfo?: string;
    signedRenewalInfo?: string;
  };
}

interface AppleTransactionInfo {
  appAccountToken?: string;
  originalTransactionId?: string;
  expiresDate?: number;
  productId?: string;
  offerDiscountType?: string;
}

interface AppleRenewalInfo {
  autoRenewProductId?: string;
}

interface ExistingSubscriptionRow {
  provider?: string | null;
  entitlement_state?: string | null;
  plan_code?: string | null;
  provider_product_id?: string | null;
  trial_used?: boolean | null;
  trial_used_at?: string | null;
}

function decodeJWSPayload(jws: string): Record<string, unknown> {
  const parts = jws.split(".");
  if (parts.length !== 3) throw new Error("Invalid JWS");
  const payload = atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"));
  return JSON.parse(payload);
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** App Store の月額サブスク Product ID（iOS Config.iapMonthlyProductID と一致させる） */
const APPLE_MONTHLY_PRODUCT_ID = "jp.jazzify.premium.monthly";

/** App Store の年額サブスク Product ID（iOS Config.iapYearlyProductID と一致させる） */
const APPLE_YEARLY_PRODUCT_ID = "jp.jazzify.premium.yearly";

/** App Store のプレミアム＋コーチング上位プラン Product ID */
const APPLE_COACHING_PRODUCT_ID = "jp.jazzify.coaching.monthly";

const ACTIVE_ENTITLEMENT_LIST: EntitlementState[] = [
  "active",
  "payment_issue_with_access",
  "cancelled_but_active_until_end",
];

const ACTIVE_ENTITLEMENT_STATES = new Set<string>(ACTIVE_ENTITLEMENT_LIST);

const COACHING_EXPIRE_ON_NON_COACHING_NOTIFICATION_TYPES = new Set<string>([
  "SUBSCRIBED",
  "DID_RENEW",
  "EXPIRED",
  "REFUND",
  "REVOKE",
]);

function isAppleCoachingProduct(productId: string | undefined): boolean {
  return productId === APPLE_COACHING_PRODUCT_ID;
}

function planCodeForAppleProduct(productId: string | undefined): string | null {
  if (!productId) return null;
  if (productId === APPLE_YEARLY_PRODUCT_ID) return "core_yearly";
  if (productId === APPLE_MONTHLY_PRODUCT_ID || productId === APPLE_COACHING_PRODUCT_ID) {
    return "core_monthly";
  }
  return "core_monthly";
}

function isActiveEntitlementState(entitlementState: string | null | undefined): boolean {
  return entitlementState != null && ACTIVE_ENTITLEMENT_STATES.has(entitlementState);
}

function shouldSkipAppleMirrorForExistingProvider(
  existing: Pick<ExistingSubscriptionRow, "provider" | "entitlement_state"> | null | undefined,
): boolean {
  if (!existing?.provider || existing.provider === "apple" || existing.provider === "none") {
    return false;
  }
  return isActiveEntitlementState(existing.entitlement_state);
}

function shouldExpireAppleCoachingOnNotification(
  notificationType: string,
  productId: string | undefined,
  mappedEntitlementState: EntitlementState,
): boolean {
  if (isAppleCoachingProduct(productId)) {
    return false;
  }
  if (notificationType === "DID_CHANGE_RENEWAL_PREF") {
    return false;
  }
  if (mappedEntitlementState === "expired") {
    return true;
  }
  return (
    typeof productId === "string" &&
    productId.length > 0 &&
    COACHING_EXPIRE_ON_NON_COACHING_NOTIFICATION_TYPES.has(notificationType)
  );
}

function normalizeUuidString(value: string): string | null {
  const lower = value.trim().toLowerCase();
  return UUID_RE.test(lower) ? lower : null;
}

function isAppleFreeTrialOffer(transactionInfo: AppleTransactionInfo | undefined): boolean {
  return transactionInfo?.offerDiscountType === "FREE_TRIAL";
}

function mapAppleNotification(
  notificationType: string,
  subtype: string | undefined,
  expiresDateMs: number | undefined,
  isFreeTrial: boolean,
  nowMs: number = Date.now(),
): { status: string; entitlementState: EntitlementState; trialUsed?: boolean } {
  const periodEndMs = expiresDateMs ?? 0;
  const periodStillActive = expiresDateMs !== undefined && periodEndMs > nowMs;

  switch (notificationType) {
    case "SUBSCRIBED":
      if (subtype === "INITIAL_BUY" && isFreeTrial) {
        return { status: "trial", entitlementState: "active", trialUsed: true };
      }
      return { status: "active", entitlementState: "active" };
    case "DID_RENEW":
      return { status: "active", entitlementState: "active" };
    case "DID_FAIL_TO_RENEW":
      return { status: "billing_retry", entitlementState: "payment_issue_no_access" };
    case "GRACE_PERIOD_STARTED":
      return { status: "grace", entitlementState: "active" };
    case "EXPIRED":
      return { status: "expired", entitlementState: "expired" };
    case "DID_CHANGE_RENEWAL_STATUS":
      if (subtype === "AUTO_RENEW_DISABLED") {
        if (expiresDateMs === undefined || periodStillActive) {
          return { status: "canceled", entitlementState: "cancelled_but_active_until_end" };
        }
        return { status: "canceled", entitlementState: "expired" };
      }
      if (subtype === "AUTO_RENEW_ENABLED") {
        return { status: "active", entitlementState: "active" };
      }
      return { status: "active", entitlementState: "active" };
    case "REVOKE":
    case "REFUND":
      return { status: "expired", entitlementState: "expired" };
    case "OFFER_REDEEMED":
      return { status: "trial", entitlementState: "active", trialUsed: true };
    case "DID_CHANGE_RENEWAL_PREF":
      if (subtype === "UPGRADE" && isFreeTrial) {
        return { status: "trial", entitlementState: "active", trialUsed: true };
      }
      return { status: "active", entitlementState: "active" };
    default:
      return { status: "active", entitlementState: "active" };
  }
}

function nextAppleTrialUsed(
  existingTrialUsed: boolean,
  mappedTrialUsed: boolean | undefined,
): boolean {
  if (existingTrialUsed) {
    return true;
  }
  return mappedTrialUsed === true;
}

function rankForSubscription(provider: string, entitlementState: EntitlementState): string {
  if (
    entitlementState === "active" ||
    entitlementState === "payment_issue_with_access" ||
    entitlementState === "cancelled_but_active_until_end"
  ) {
    return provider === "lemon" ? "standard_global" : "standard";
  }
  return "free";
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

async function syncAppleCoachingSubscription(
  supabase: ReturnType<typeof createClient>,
  input: {
    userId: string;
    originalTransactionId: string;
    productId: string;
    status: string;
    entitlementState: EntitlementState;
    expiresDateMs?: number;
    nowIso: string;
    clearPendingCancel?: boolean;
  },
): Promise<{ synced: boolean; skipped?: "active_other_provider_coaching" }> {
  const { data: activeOtherCoaching } = await supabase
    .from("coaching_subscriptions")
    .select("id")
    .eq("user_id", input.userId)
    .neq("provider", "apple")
    .in("entitlement_state", ACTIVE_ENTITLEMENT_LIST)
    .limit(1)
    .maybeSingle();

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
    updated_at: input.nowIso,
  };

  if (input.expiresDateMs !== undefined) {
    payload.current_period_ends_at = new Date(input.expiresDateMs).toISOString();
  }

  if (input.clearPendingCancel) {
    payload.pending_cancel_effective_at = null;
  }

  const { data: existingByTx } = await supabase
    .from("coaching_subscriptions")
    .select("id")
    .eq("provider", "apple")
    .eq("provider_subscription_id", input.originalTransactionId)
    .maybeSingle();

  const existingRow =
    existingByTx ??
    (
      await supabase
        .from("coaching_subscriptions")
        .select("id")
        .eq("user_id", input.userId)
        .eq("provider", "apple")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
    ).data;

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
  nowIso: string,
): Promise<void> {
  const { error } = await supabase
    .from("coaching_subscriptions")
    .update({
      pending_cancel_effective_at: pendingCancelEffectiveAt,
      updated_at: nowIso,
    })
    .eq("user_id", userId)
    .eq("provider", "apple")
    .in("entitlement_state", ACTIVE_ENTITLEMENT_LIST);

  if (error) {
    throw new Error(`coaching_subscriptions pending cancel update failed: ${error.message}`);
  }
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

    const body = await req.json();

    if (body.action === "client_sync") {
      const authHeader = req.headers.get("Authorization");
      if (!authHeader) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const token = authHeader.replace("Bearer ", "");
      const { data: { user } } = await supabase.auth.getUser(token);
      if (!user) {
        return new Response(JSON.stringify({ error: "Invalid token" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const tokenFromBody =
        typeof body.appAccountToken === "string"
          ? normalizeUuidString(body.appAccountToken)
          : null;
      const authUserId = normalizeUuidString(user.id);
      if (!tokenFromBody || !authUserId || tokenFromBody !== authUserId) {
        return new Response(JSON.stringify({ error: "appAccountToken mismatch" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: existing } = await supabase
        .from("subscriptions")
        .select("user_id, provider, entitlement_state, provider_product_id, plan_code, trial_used")
        .eq("user_id", user.id)
        .maybeSingle();

      if (shouldSkipAppleMirrorForExistingProvider(existing)) {
        return new Response(JSON.stringify({ received: true, skipped: "active_other_provider" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const incomingProductId =
        typeof body.productId === "string" && body.productId.trim().length > 0
          ? body.productId.trim()
          : undefined;
      const incomingIsCoaching = isAppleCoachingProduct(incomingProductId);

      if (
        existing &&
        existing.provider === "apple" &&
        isActiveEntitlementState(existing.entitlement_state)
      ) {
        const existingIsCoaching = isAppleCoachingProduct(
          existing.provider_product_id ?? undefined,
        );
        if (existingIsCoaching && !incomingIsCoaching) {
          return new Response(JSON.stringify({ received: true, skipped: "subscription_row_exists" }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        if (!incomingProductId || existing.provider_product_id === incomingProductId) {
          return new Response(JSON.stringify({ received: true, skipped: "subscription_row_exists" }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }

      const clientPlanCode = planCodeForAppleProduct(incomingProductId) ?? "core_monthly";
      const nowIso = new Date().toISOString();

      const upsertData: Record<string, unknown> = {
        user_id: user.id,
        provider: "apple",
        provider_subscription_id: body.originalTransactionId,
        provider_product_id: incomingProductId ?? null,
        plan_code: clientPlanCode,
        status: "active",
        entitlement_state: "active",
        trial_used: existing?.trial_used === true,
        updated_at: nowIso,
      };

      const { error: upsertErr } = await supabase
        .from("subscriptions")
        .upsert(upsertData, { onConflict: "user_id" });

      if (upsertErr) {
        return new Response(JSON.stringify({ error: "upsert_failed", details: upsertErr.message }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      await supabase.from("profiles").update({ rank: "standard" }).eq("id", user.id);

      if (
        incomingIsCoaching &&
        incomingProductId &&
        typeof body.originalTransactionId === "string" &&
        body.originalTransactionId.length > 0
      ) {
        await syncAppleCoachingSubscription(supabase, {
          userId: user.id,
          originalTransactionId: body.originalTransactionId,
          productId: incomingProductId,
          status: "active",
          entitlementState: "active",
          expiresDateMs: typeof body.expiresDate === "number" ? body.expiresDate : undefined,
          nowIso,
          clearPendingCancel: true,
        });
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const signedPayload = body.signedPayload;
    if (!signedPayload) {
      return new Response(JSON.stringify({ error: "Missing signedPayload" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const notification = decodeJWSPayload(signedPayload) as unknown as AppleNotification;
    const { notificationType, subtype, data } = notification;

    let transactionInfo: AppleTransactionInfo = {};
    if (data?.signedTransactionInfo) {
      transactionInfo = decodeJWSPayload(data.signedTransactionInfo) as AppleTransactionInfo;
    }

    let renewalInfo: AppleRenewalInfo = {};
    if (data?.signedRenewalInfo) {
      try {
        renewalInfo = decodeJWSPayload(data.signedRenewalInfo) as AppleRenewalInfo;
      } catch {
        renewalInfo = {};
      }
    }

    const appAccountTokenRaw = transactionInfo.appAccountToken;
    const appAccountToken = appAccountTokenRaw
      ? normalizeUuidString(appAccountTokenRaw)
      : null;
    const originalTransactionId = transactionInfo.originalTransactionId;
    const expiresDate = transactionInfo.expiresDate;
    const productId = transactionInfo.productId;
    const isFreeTrial = isAppleFreeTrialOffer(transactionInfo);

    await supabase.from("subscription_events").insert({
      user_id: appAccountToken,
      provider: "apple",
      event_type: notificationType + (subtype ? `:${subtype}` : ""),
      provider_event_id: originalTransactionId ?? null,
      payload: { notification: notificationType, subtype, transactionInfo },
    });

    if (!appAccountToken || !originalTransactionId) {
      return new Response(JSON.stringify({ received: true, skipped: "no_user_mapping" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: existingSub } = await supabase
      .from("subscriptions")
      .select("provider, entitlement_state, plan_code, provider_product_id, trial_used, trial_used_at")
      .eq("user_id", appAccountToken)
      .maybeSingle();

    if (shouldSkipAppleMirrorForExistingProvider(existingSub)) {
      return new Response(JSON.stringify({ received: true, skipped: "active_other_provider" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const nowIso = new Date().toISOString();

    if (notificationType === "DID_CHANGE_RENEWAL_PREF" && subtype !== "UPGRADE") {
      const nextProductId = renewalInfo.autoRenewProductId;
      if (subtype === "DOWNGRADE" && !isAppleCoachingProduct(nextProductId) && expiresDate !== undefined) {
        await updateAppleCoachingPendingCancel(
          supabase,
          appAccountToken,
          new Date(expiresDate).toISOString(),
          nowIso,
        );
      } else if (isAppleCoachingProduct(nextProductId)) {
        await updateAppleCoachingPendingCancel(supabase, appAccountToken, null, nowIso);
      }
      return new Response(JSON.stringify({ received: true, skipped: "renewal_pref_change" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const mapped = mapAppleNotification(notificationType, subtype, expiresDate, isFreeTrial);

    let planCode = planCodeForAppleProduct(productId);
    if (!planCode) {
      planCode = existingSub?.plan_code ?? "core_monthly";
    }

    const existingTrialUsed = existingSub?.trial_used === true;
    const nextTrialUsed = nextAppleTrialUsed(existingTrialUsed, mapped.trialUsed);
    const trialBecameUsed = nextTrialUsed && !existingTrialUsed;

    const upsertData: Record<string, unknown> = {
      user_id: appAccountToken,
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

    if (expiresDate) {
      upsertData.current_period_ends_at = new Date(expiresDate).toISOString();
    }

    if (trialBecameUsed) {
      upsertData.trial_used_at = nowIso;
    }

    await supabase.from("subscriptions").upsert(upsertData, { onConflict: "user_id" });

    const rank = rankForSubscription("apple", mapped.entitlementState);
    await supabase.from("profiles").update({ rank }).eq("id", appAccountToken);

    if (isAppleCoachingProduct(productId) && productId) {
      await syncAppleCoachingSubscription(supabase, {
        userId: appAccountToken,
        originalTransactionId,
        productId,
        status: mapped.status,
        entitlementState: mapped.entitlementState,
        expiresDateMs: expiresDate,
        nowIso,
        clearPendingCancel: mapped.status === "active" && mapped.entitlementState === "active",
      });
    } else if (
      shouldExpireAppleCoachingOnNotification(
        notificationType,
        productId,
        mapped.entitlementState,
      )
    ) {
      await expireAppleCoachingSubscriptionIfActive(supabase, appAccountToken, nowIso);
    }

    if (trialBecameUsed) {
      await recordUserMilestoneSafe(supabase, appAccountToken, "trial_start");
    }

    return new Response(JSON.stringify({ received: true, status: mapped.status }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (_err) {
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
