-- Allow "other", which iOS sends when the user selects another instrument at signup.
-- iOS writes the same value to both instrument and notation_instrument.
-- Already applied to production.

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.profiles
DROP CONSTRAINT profiles_instrument_check,
ADD CONSTRAINT profiles_instrument_check
CHECK (
  instrument IS NULL OR instrument IN (
    'piano', 'concert_melody', 'flute', 'oboe', 'violin', 'guitar', 'ukulele',
    'trumpet_bb', 'clarinet_bb', 'soprano_sax', 'alto_sax', 'tenor_sax', 'baritone_sax',
    'french_horn_f', 'bass_clarinet_bb',
    'trombone', 'euphonium', 'tuba', 'cello', 'bassoon', 'electric_bass', 'double_bass',
    'other'
  )
),
DROP CONSTRAINT profiles_notation_instrument_check,
ADD CONSTRAINT profiles_notation_instrument_check
CHECK (
  notation_instrument IS NULL OR notation_instrument IN (
    'piano', 'concert_melody', 'flute', 'oboe', 'violin', 'guitar', 'ukulele',
    'trumpet_bb', 'clarinet_bb', 'soprano_sax', 'alto_sax', 'tenor_sax', 'baritone_sax',
    'french_horn_f', 'bass_clarinet_bb',
    'trombone', 'euphonium', 'tuba', 'cello', 'bassoon', 'electric_bass', 'double_bass',
    'other'
  )
);
