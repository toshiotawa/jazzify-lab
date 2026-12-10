-- Record the production change already applied on 2026-12-11 08:20 JST:
-- set public latest marketing version for native update notices to the App Store release 1.5.7.
-- Idempotent: only updates the ios row.

UPDATE public.app_release_versions
SET
  latest_version = '1.5.7',
  updated_at = now()
WHERE platform = 'ios';
