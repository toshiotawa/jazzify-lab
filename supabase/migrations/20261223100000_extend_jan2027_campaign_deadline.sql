-- Extend Jan 2027 Coaching plan marketing campaign signup deadline
-- from 2027-01-15 23:59 (regional) to 2027-01-31 23:59 (regional),
-- and point billing_campaigns at the new Stripe coupons whose redeem_by
-- matches that cutoff:
--   jazzify_2027_coaching_first2_jpy_20270131  redeem_by=1801407599 (2027-01-31T14:59:59Z)
--   jazzify_2027_coaching_first2_usd_20270131  redeem_by=1801468799 (2027-02-01T07:59:59Z)
--
-- Domestic (JPY / JST): 2027-01-31 23:59:59 +09:00 = 2027-01-31 14:59:59 UTC
-- Overseas (USD / PT):  2027-01-31 23:59:59 -08:00 = 2027-02-01 07:59:59 UTC
--
-- Keep in sync with MARKETING_CAMPAIGN in src/utils/marketingCampaign.ts.

update public.billing_campaigns
set
  stripe_coupon_id = 'jazzify_2027_coaching_first2_jpy_20270131',
  ends_at = '2027-01-31T23:59:59+09:00'::timestamptz,
  updated_at = now()
where billing_currency = 'JPY'
  and stripe_coupon_id in (
    'jazzify_2027_coaching_first2_jpy',
    'jazzify_2027_coaching_first2_jpy_20270131'
  );

update public.billing_campaigns
set
  stripe_coupon_id = 'jazzify_2027_coaching_first2_usd_20270131',
  ends_at = '2027-01-31T23:59:59-08:00'::timestamptz,
  updated_at = now()
where billing_currency = 'USD'
  and stripe_coupon_id in (
    'jazzify_2027_coaching_first2_usd',
    'jazzify_2027_coaching_first2_usd_20270131'
  );
