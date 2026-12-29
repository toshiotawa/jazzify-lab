-- Switch the Jan 2027 Coaching plan campaign from "first 2 months"
-- to "first paid month only", and point billing_campaigns at the live coupons:
--   jazzify_2027_coaching_first1_500_jpy_20270131  amount_off=5480 JPY, repeating 1 month
--   jazzify_2027_coaching_first1_499_usd_20270131  amount_off=3500 USD cents, repeating 1 month
--
-- Deadlines stay:
--   Domestic (JPY / JST): 2027-01-31 23:59:59 +09:00
--   Overseas (USD / PT):  2027-01-31 23:59:59 -08:00
--
-- Idempotent. Do not apply from this PR; apply at deploy time.
-- Keep in sync with MARKETING_CAMPAIGN in src/utils/marketingCampaign.ts.

update public.billing_campaigns
set
  name = 'Coaching plan first-month JPY Jan 2027',
  stripe_coupon_id = 'jazzify_2027_coaching_first1_500_jpy_20270131',
  ends_at = '2027-01-31T23:59:59+09:00'::timestamptz,
  allow_with_trial = true,
  badge_text_ja = '期間限定キャンペーン',
  badge_text_en = 'Limited-time campaign',
  copy_ja = '期間限定。7日間無料のあと、初月は¥500。コーチングプラン（月額）の新規申し込み向け。プレミアム単体は対象外。',
  copy_en = 'Limited-time. 7-day free trial, then ¥500 for your first month. For new Coaching plan monthly signups. Standalone Premium is not eligible.',
  discounted_price_label_ja = '¥500（初月）',
  discounted_price_label_en = '¥500 for the first month',
  i18n = coalesce(i18n, '{}'::jsonb)
    || jsonb_build_object(
      'de', jsonb_build_object(
        'badge_text', 'Zeitlich begrenzte Aktion',
        'copy', '7 Tage kostenlos testen, danach ¥500 im ersten Monat. Nur für neue Coaching-Tarif-Monatsabos.',
        'discounted_price_label', '¥500 im ersten Monat'
      ),
      'fr', jsonb_build_object(
        'badge_text', 'Offre à durée limitée',
        'copy', 'Essai gratuit de 7 jours, puis 500 ¥ le premier mois. Réservée aux nouvelles souscriptions mensuelles à la formule Coaching.',
        'discounted_price_label', '500 ¥ le premier mois'
      ),
      'ko', jsonb_build_object(
        'badge_text', '기간 한정 캠페인',
        'copy', '7일 무료 체험 후 첫 달 ¥500. 코칭 플랜 월간 신규 가입에만 적용됩니다.',
        'discounted_price_label', '첫 달 ¥500'
      ),
      'zh-Hant', jsonb_build_object(
        'badge_text', '期間限定優惠',
        'copy', '7 天免費試用後，首月 ¥500。僅限 Coaching 方案月繳新訂閱。',
        'discounted_price_label', '首月 ¥500'
      ),
      'it', jsonb_build_object(
        'badge_text', 'Promozione a tempo limitato',
        'copy', '7 giorni di prova gratuita, poi ¥500 il primo mese. Solo per i nuovi abbonamenti mensili al piano Coaching.',
        'discounted_price_label', '¥500 il primo mese'
      ),
      'es', jsonb_build_object(
        'badge_text', 'Campaña por tiempo limitado',
        'copy', 'Prueba gratis de 7 días y luego ¥500 el primer mes. Solo para nuevas suscripciones mensuales al plan Coaching.',
        'discounted_price_label', '¥500 el primer mes'
      )
    ),
  updated_at = now()
where billing_currency = 'JPY'
  and stripe_coupon_id in (
    'jazzify_2027_coaching_first2_jpy',
    'jazzify_2027_coaching_first2_jpy_20270131',
    'jazzify_2027_coaching_first1_500_jpy_20270131'
  );

update public.billing_campaigns
set
  name = 'Coaching plan first-month USD Jan 2027',
  stripe_coupon_id = 'jazzify_2027_coaching_first1_499_usd_20270131',
  ends_at = '2027-01-31T23:59:59-08:00'::timestamptz,
  allow_with_trial = true,
  badge_text_ja = '期間限定キャンペーン',
  badge_text_en = 'Limited-time campaign',
  copy_ja = '期間限定。7日間無料のあと、初月は$4.99。コーチングプラン（月額）の新規申し込み向け。プレミアム単体は対象外。',
  copy_en = 'Limited-time. 7-day free trial, then $4.99 for your first month. For new Coaching plan monthly signups. Standalone Premium is not eligible.',
  discounted_price_label_ja = '$4.99（初月）',
  discounted_price_label_en = '$4.99 for the first month',
  i18n = coalesce(i18n, '{}'::jsonb)
    || jsonb_build_object(
      'de', jsonb_build_object(
        'badge_text', 'Zeitlich begrenzte Aktion',
        'copy', '7 Tage kostenlos testen, danach $4.99 im ersten Monat. Nur für neue Coaching-Tarif-Monatsabos.',
        'discounted_price_label', '$4.99 im ersten Monat'
      ),
      'fr', jsonb_build_object(
        'badge_text', 'Offre à durée limitée',
        'copy', 'Essai gratuit de 7 jours, puis 4,99 $ le premier mois. Réservée aux nouvelles souscriptions mensuelles à la formule Coaching.',
        'discounted_price_label', '4,99 $ le premier mois'
      ),
      'ko', jsonb_build_object(
        'badge_text', '기간 한정 캠페인',
        'copy', '7일 무료 체험 후 첫 달 $4.99. 코칭 플랜 월간 신규 가입에만 적용됩니다.',
        'discounted_price_label', '첫 달 $4.99'
      ),
      'zh-Hant', jsonb_build_object(
        'badge_text', '期間限定優惠',
        'copy', '7 天免費試用後，首月 $4.99。僅限 Coaching 方案月繳新訂閱。',
        'discounted_price_label', '首月 $4.99'
      ),
      'it', jsonb_build_object(
        'badge_text', 'Promozione a tempo limitato',
        'copy', '7 giorni di prova gratuita, poi $4.99 il primo mese. Solo per i nuovi abbonamenti mensili al piano Coaching.',
        'discounted_price_label', '$4.99 il primo mese'
      ),
      'es', jsonb_build_object(
        'badge_text', 'Campaña por tiempo limitado',
        'copy', 'Prueba gratis de 7 días y luego $4.99 el primer mes. Solo para nuevas suscripciones mensuales al plan Coaching.',
        'discounted_price_label', '$4.99 el primer mes'
      )
    ),
  updated_at = now()
where billing_currency = 'USD'
  and stripe_coupon_id in (
    'jazzify_2027_coaching_first2_usd',
    'jazzify_2027_coaching_first2_usd_20270131',
    'jazzify_2027_coaching_first1_499_usd_20270131'
  );
