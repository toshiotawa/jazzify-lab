-- Include i18n jsonb in get_active_billing_campaigns() RPC response.
-- Keeps existing columns and permissions identical for backwards compatibility.

BEGIN;

DROP FUNCTION IF EXISTS public.get_active_billing_campaigns();

CREATE FUNCTION public.get_active_billing_campaigns()
 RETURNS TABLE(
   id uuid,
   name text,
   billing_currency text,
   target_plans text[],
   starts_at timestamp with time zone,
   ends_at timestamp with time zone,
   priority integer,
   allow_with_trial boolean,
   badge_text_ja text,
   badge_text_en text,
   copy_ja text,
   copy_en text,
   discounted_price_label_ja text,
   discounted_price_label_en text,
   i18n jsonb
 )
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select
    c.id,
    c.name,
    c.billing_currency,
    c.target_plans,
    c.starts_at,
    c.ends_at,
    c.priority,
    c.allow_with_trial,
    c.badge_text_ja,
    c.badge_text_en,
    c.copy_ja,
    c.copy_en,
    c.discounted_price_label_ja,
    c.discounted_price_label_en,
    coalesce(c.i18n, '{}'::jsonb) as i18n
  from public.billing_campaigns c
  where c.is_active is true
    and c.starts_at <= now()
    and (c.ends_at is null or c.ends_at > now())
  order by c.priority asc, c.created_at desc;
$function$;

GRANT EXECUTE ON FUNCTION public.get_active_billing_campaigns() TO anon, authenticated, service_role;

COMMIT;
