-- Extend Jan 2027 Coaching plan marketing campaign signup deadline
-- from 2027-01-15 23:59 (regional) to 2027-01-31 23:59 (regional).
--
-- Domestic (JPY / JST): 2027-01-31 23:59:59 +09:00 = 2027-01-31 14:59:59 UTC
-- Overseas (USD / PT):  2027-01-31 23:59:59 -08:00 = 2027-02-01 07:59:59 UTC
--
-- Keep in sync with MARKETING_CAMPAIGN.endsAtDomesticIso / endsAtOverseasIso
-- in src/utils/marketingCampaign.ts.

update public.billing_campaigns
set
  ends_at = '2027-01-31T23:59:59+09:00'::timestamptz,
  updated_at = now()
where stripe_coupon_id = 'jazzify_2027_coaching_first2_jpy'
  and billing_currency = 'JPY';

update public.billing_campaigns
set
  ends_at = '2027-01-31T23:59:59-08:00'::timestamptz,
  updated_at = now()
where stripe_coupon_id = 'jazzify_2027_coaching_first2_usd'
  and billing_currency = 'USD';
