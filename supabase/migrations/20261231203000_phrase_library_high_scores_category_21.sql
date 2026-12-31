-- Allow phrase-library category 21 in high-score phrase ids. Category 13 stays unused.
BEGIN;

ALTER TABLE public.phrase_library_high_scores
  DROP CONSTRAINT phrase_library_high_scores_phrase_id_check;

ALTER TABLE public.phrase_library_high_scores
  ADD CONSTRAINT phrase_library_high_scores_phrase_id_check CHECK (
    phrase_id IN ('01', '02')
    OR phrase_id ~ '^(?:0[1-9]|1[0-2]|1[4-9]|2[01])-[a-z0-9-]+-(?:p(?:0[1-9]|[1-9][0-9])|all)$'
  );

COMMIT;
