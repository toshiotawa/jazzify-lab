-- Ad measurement identifiers for GA4 session stitching and Meta CAPI matching.
-- Apply separately to production (do not auto-apply from this PR).

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS ga_session_id text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS meta_fbp text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS meta_fbc text;

COMMENT ON COLUMN profiles.ga_session_id IS
  'GA4 session_id captured at signup (or refreshed at checkout) for Measurement Protocol session stitching';
COMMENT ON COLUMN profiles.meta_fbp IS
  'Meta _fbp browser cookie for Conversions API matching';
COMMENT ON COLUMN profiles.meta_fbc IS
  'Meta _fbc click cookie (or fbclid-derived) for Conversions API matching';
