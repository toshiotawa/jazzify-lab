-- Apple Ads (AdServices) attribution records & campaign funnel view.

CREATE TABLE IF NOT EXISTS public.apple_ads_attributions (
  analytics_client_id text PRIMARY KEY,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  attribution boolean NOT NULL,
  org_id bigint,
  campaign_id bigint,
  ad_group_id bigint,
  keyword_id bigint,
  ad_id bigint,
  country_or_region text,
  conversion_type text,
  click_date timestamptz,
  impression_date timestamptz,
  claim_type text,
  supply_placement text,
  raw jsonb NOT NULL,
  token_hash text,
  linked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.apple_ads_attributions
  ADD COLUMN IF NOT EXISTS token_hash text;

COMMENT ON TABLE public.apple_ads_attributions IS
  'Apple Ads (AdServices) install attribution payloads keyed by iOS AnalyticsClientID. Includes organic (attribution = false) installs.';

CREATE INDEX IF NOT EXISTS apple_ads_attributions_user_id_idx
  ON public.apple_ads_attributions (user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS apple_ads_attributions_created_at_idx
  ON public.apple_ads_attributions (created_at DESC);

CREATE INDEX IF NOT EXISTS apple_ads_attributions_campaign_keyword_idx
  ON public.apple_ads_attributions (campaign_id, keyword_id, created_at DESC)
  WHERE attribution = true;

CREATE UNIQUE INDEX IF NOT EXISTS apple_ads_attributions_token_hash_uidx
  ON public.apple_ads_attributions (token_hash)
  WHERE token_hash IS NOT NULL;

-- Support fast join from apple_ads_attributions to profiles via ga_client_id
CREATE INDEX IF NOT EXISTS profiles_ga_client_id_idx
  ON public.profiles (ga_client_id)
  WHERE ga_client_id IS NOT NULL;

-- Support fast paid-event lookup for Apple IAP funnel analysis
CREATE INDEX IF NOT EXISTS subscription_events_apple_user_created_idx
  ON public.subscription_events (user_id, created_at)
  WHERE provider = 'apple' AND user_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.update_apple_ads_attributions_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_apple_ads_attributions_updated_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS apple_ads_attributions_updated_at ON public.apple_ads_attributions;
CREATE TRIGGER apple_ads_attributions_updated_at
  BEFORE UPDATE ON public.apple_ads_attributions
  FOR EACH ROW EXECUTE FUNCTION public.update_apple_ads_attributions_updated_at();

-- RLS: Edge Function (service_role) only; deny anon & authenticated direct access
ALTER TABLE public.apple_ads_attributions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.apple_ads_attributions FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.apple_ads_attributions TO service_role;

-- Analytics view: 1 row per recorded install (no fan-out even if multiple profiles share ga_client_id).
-- Definitions:
-- - is_signed_up: any linked profile exists (including existing accounts logging in after reinstall).
-- - is_new_signup: profile exists AND p.created_at >= a.created_at - interval '1 hour'. Funnel counts use this.
-- - is_trial_started: only for new signups, derived from user_milestones.trial_start_at or subscriptions trial flags.
-- - is_purchased / first_paid_at: only for new signups, derived from public.subscription_events (provider = 'apple')
--   rather than user_milestones.paid_at (since the iOS client also records 'paid' on free-trial starts).
-- Note: iOS IAP purchase amounts are not stored in billing_invoices (Stripe/Lemon/Gumroad only),
-- so revenue analysis uses GA4 purchase events joined by campaign/ad_group/keyword parameters.
DROP VIEW IF EXISTS public.view_apple_ads_attribution_funnel;
CREATE VIEW public.view_apple_ads_attribution_funnel
WITH (security_invoker = true) AS
SELECT
  a.analytics_client_id,
  a.created_at AS installed_at,
  a.attribution,
  a.org_id,
  a.campaign_id,
  a.ad_group_id,
  a.keyword_id,
  a.ad_id,
  a.country_or_region,
  a.conversion_type,
  a.claim_type,
  a.supply_placement,
  a.click_date,
  a.impression_date,
  a.linked_at,
  COALESCE(a.user_id, p.id) AS user_id,
  p.id AS profile_id,
  p.created_at AS signed_up_at,
  p.signup_platform,
  p.preferred_locale,
  m.trial_start_at AS milestone_trial_start_at,
  m.paid_at AS milestone_paid_at,
  s.provider AS subscription_provider,
  s.status AS subscription_status,
  s.entitlement_state AS subscription_entitlement_state,
  s.plan_code AS subscription_plan_code,
  COALESCE(s.trial_used, false) AS subscription_trial_used,
  s.trial_used_at AS subscription_trial_used_at,
  (p.id IS NOT NULL) AS is_signed_up,
  (p.id IS NOT NULL AND p.created_at >= a.created_at - interval '1 hour') AS is_new_signup,
  (
    p.id IS NOT NULL
    AND p.created_at >= a.created_at - interval '1 hour'
    AND (
      m.trial_start_at IS NOT NULL
      OR COALESCE(s.trial_used, false) = true
      OR s.trial_used_at IS NOT NULL
      OR s.status = 'trial'
    )
  ) AS is_trial_started,
  CASE
    WHEN p.id IS NOT NULL AND p.created_at >= a.created_at - interval '1 hour'
    THEN pe.first_paid_at
    ELSE NULL
  END AS first_paid_at,
  (
    p.id IS NOT NULL
    AND p.created_at >= a.created_at - interval '1 hour'
    AND pe.first_paid_at IS NOT NULL
  ) AS is_purchased
FROM public.apple_ads_attributions a
LEFT JOIN LATERAL (
  SELECT pr.id, pr.created_at, pr.signup_platform, pr.preferred_locale
  FROM public.profiles pr
  WHERE (a.user_id IS NOT NULL AND pr.id = a.user_id)
     OR (a.user_id IS NULL AND pr.ga_client_id = a.analytics_client_id)
  ORDER BY (pr.id = a.user_id) DESC NULLS LAST, pr.created_at ASC
  LIMIT 1
) p ON true
LEFT JOIN public.user_milestones m
  ON m.user_id = p.id
LEFT JOIN public.subscriptions s
  ON s.user_id = p.id
 AND s.provider = 'apple'
LEFT JOIN LATERAL (
  SELECT min(se.created_at) AS first_paid_at
  FROM public.subscription_events se
  WHERE se.user_id = p.id
    AND se.provider = 'apple'
    AND se.created_at >= p.created_at - interval '1 hour'
    AND (
      (
        (
          se.event_type IN ('SUBSCRIBED', 'SUBSCRIBED:INITIAL_BUY', 'SUBSCRIBED:RESUBSCRIBE', 'OFFER_REDEEMED')
          OR se.event_type LIKE 'OFFER_REDEEMED:%'
        )
        AND (se.payload->'transactionInfo'->>'offerDiscountType') IS DISTINCT FROM 'FREE_TRIAL'
      )
      OR (
        (se.event_type = 'DID_RENEW' OR se.event_type LIKE 'DID_RENEW:%')
        AND (se.payload->'transactionInfo'->>'offerDiscountType') IS DISTINCT FROM 'FREE_TRIAL'
      )
    )
) pe ON true;

REVOKE ALL ON public.view_apple_ads_attribution_funnel FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.view_apple_ads_attribution_funnel TO service_role;
