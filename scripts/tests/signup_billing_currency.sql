-- Use a dedicated, empty PostgreSQL 13+ database only. From the repository root:
-- psql -X -v ON_ERROR_STOP=1 -d jazzify_signup_test -f scripts/tests/signup_billing_currency.sql
BEGIN;

DO $$
BEGIN
  IF current_database() <> 'jazzify_signup_test'
     OR EXISTS (
       SELECT 1 FROM pg_catalog.pg_namespace
       WHERE nspname NOT IN ('public', 'information_schema') AND nspname !~ '^pg_'
     )
     OR EXISTS (SELECT 1 FROM pg_catalog.pg_class WHERE relnamespace = 'public'::regnamespace)
     OR EXISTS (SELECT 1 FROM pg_catalog.pg_proc WHERE pronamespace = 'public'::regnamespace)
     OR EXISTS (SELECT 1 FROM pg_catalog.pg_type WHERE typnamespace = 'public'::regnamespace)
  THEN
    RAISE EXCEPTION 'Expected an empty, dedicated jazzify_signup_test database';
  END IF;
END;
$$;

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY,
  country text,
  preferred_locale text,
  billing_currency text,
  lemon_customer_id text,
  lemon_subscription_id text
);
CREATE TABLE public.subscriptions (user_id uuid, provider text);

\ir ../../supabase/migrations/20260906102000_add_billing_currency_to_profiles.sql
\ir ../../supabase/migrations/20261230113756_derive_signup_billing_currency_from_country.sql

DO $$
DECLARE
  sample record;
  uid uuid;
  actual text;
BEGIN
  FOR sample IN
    SELECT * FROM (VALUES
      ('JP', 'en', NULL, 'JPY'),
      ('US', 'ja', NULL, 'USD'),
      (' jp ', 'ko', 'USD', 'JPY'),
      ('fr', 'ja', 'JPY', 'USD'),
      (NULL, 'ja', 'USD', 'USD'),
      ('', 'en', 'JPY', 'JPY'),
      ('  ', 'ja', NULL, NULL),
      ('ZZ', 'ja', 'JPY', 'JPY'),
      ('XX', 'en', NULL, NULL),
      ('unknown', 'en', NULL, NULL),
      (NULL, 'en', NULL, NULL)
    ) AS cases(country, locale, supplied, expected)
  LOOP
    uid := gen_random_uuid();
    INSERT INTO public.profiles (id, country, preferred_locale, billing_currency)
    VALUES (uid, sample.country, sample.locale, sample.supplied)
    RETURNING billing_currency INTO actual;
    IF actual IS DISTINCT FROM sample.expected THEN
      RAISE EXCEPTION 'Signup % returned %', sample, actual;
    END IF;

    UPDATE public.profiles
    SET preferred_locale = CASE WHEN preferred_locale = 'ja' THEN 'en' ELSE 'ja' END
    WHERE id = uid RETURNING billing_currency INTO actual;
    IF actual IS DISTINCT FROM sample.expected THEN
      RAISE EXCEPTION 'Locale change % returned %', sample, actual;
    END IF;
  END LOOP;

  -- Resolve a previously unknown region explicitly, then switch UI language.
  UPDATE public.profiles SET country = 'US', billing_currency = 'USD' WHERE id = uid;
  UPDATE public.profiles SET preferred_locale = 'ja' WHERE id = uid
    RETURNING billing_currency INTO actual;
  IF actual IS DISTINCT FROM 'USD' THEN
    RAISE EXCEPTION 'Region sync lost USD';
  END IF;

  INSERT INTO public.profiles (id, country, preferred_locale, lemon_customer_id)
  VALUES (gen_random_uuid(), 'US', 'en', 'legacy') RETURNING billing_currency INTO actual;
  IF actual IS DISTINCT FROM 'JPY' THEN
    RAISE EXCEPTION 'Legacy Lemon fallback changed';
  END IF;
END;
$$;

ROLLBACK;
