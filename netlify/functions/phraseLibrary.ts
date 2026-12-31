import type { HandlerEvent } from '@netlify/functions';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | undefined;

const stageColumns = `
  id,slug,title,title_en,bpm,key_fifths,beats_per_measure,beat_type,loop_measures,
  max_loops_per_phrase,count_in_beats,time_limit_sec,player_hp,enemy_hp,
  per_correct_note_damage,good_completion_damage,great_completion_damage,
  perfect_completion_damage,miss_damage,fail_damage,perfect_max_misses,great_max_misses,
  background_theme,is_active,mode,osmd_targets_from_score,is_swing,hammer_lead_measures
`;
const phraseColumns = `
  id,stage_id,order_index,key_fifths,music_xml_url,audio_url,audio_anchor_ms,
  loop_duration_sec,audio_duration_sec,note_count
`;

function json(statusCode: number, body: unknown) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
    body: JSON.stringify(body),
  };
}

const unavailable = () => json(503, { error: 'unavailable' });
const unauthorized = () => json(401, { error: 'unauthorized' });

async function checkAccess(db: SupabaseClient, token: string) {
  const { data, error } = await db.auth.getUser(token);
  if (error) {
    return [400, 401, 403].includes(error.status ?? 0) ? unauthorized() : unavailable();
  }
  if (!data.user) return unauthorized();

  const states = ['active', 'payment_issue_with_access', 'cancelled_but_active_until_end'];
  const columns = 'entitlement_state,current_period_ends_at,pending_cancel_effective_at';
  const [base, coaching] = await Promise.all([
    db.from('subscriptions').select(columns).eq('user_id', data.user.id).maybeSingle(),
    db.from('coaching_subscriptions').select(columns).eq('user_id', data.user.id)
      .in('entitlement_state', states),
  ]);

  // Mirror effective_coaching_entitlement_state for both products. A renewal
  // date alone does not end an active subscription or its payment grace period.
  const now = Date.now();
  const grantsAccess = (row: {
    entitlement_state: string;
    current_period_ends_at: string | null;
    pending_cancel_effective_at: string | null;
  }) => states.includes(row.entitlement_state) &&
    (row.pending_cancel_effective_at == null || Date.parse(row.pending_cancel_effective_at) > now) &&
    (row.entitlement_state !== 'cancelled_but_active_until_end' ||
      row.current_period_ends_at == null || Date.parse(row.current_period_ends_at) > now);
  if ((base.data && grantsAccess(base.data)) || coaching.data?.some(grantsAccess)) return null;
  if (base.error || coaching.error) return unavailable();
  return json(403, { error: 'subscription_required' });
}

function stageSlugs(phrase: string, bpm: string) {
  const id = `05-major-7th-p${phrase}`;
  const tempos = [bpm, `bpm${bpm}`, `bpm-${bpm}`, `${bpm}bpm`, `${bpm}-bpm`];
  return tempos.flatMap(tempo => [
    `defense-osmd-${tempo}-${id}`,
    `defense-osmd-${id}-${tempo}`,
    `defense-osmd-05-major-7th-${tempo}-p${phrase}`,
  ]);
}

export async function handler(event: Pick<HandlerEvent, 'httpMethod' | 'headers' | 'queryStringParameters'>) {
  if (event.httpMethod !== 'GET') return json(405, { error: 'method_not_allowed' });
  const { phrase, bpm, mode } = event.queryStringParameters ?? {};
  if ((phrase !== '01' && phrase !== '02') ||
      (mode !== 'practice' && mode !== 'preview') ||
      !bpm || !['120', '160', '200', '240'].includes(bpm) ||
      (mode === 'preview' && bpm !== '160')) {
    return json(400, { error: 'invalid_request' });
  }
  const paid = phrase === '02' && mode === 'practice';
  const token = /^Bearer (\S+)$/i.exec(event.headers.authorization ?? event.headers.Authorization ?? '')?.[1];
  if (paid && !token) return unauthorized();

  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_SERVICE_ROLE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return unavailable();
  try {
    client ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    if (paid && token) {
      const denial = await checkAccess(client, token);
      if (denial) return denial;
    }

    const { data: stage, error } = await client.from('ear_training_stages')
      .select(stageColumns).in('slug', stageSlugs(phrase, bpm)).eq('bpm', Number(bpm))
      .eq('is_active', true).eq('mode', 'chord_osmd').eq('osmd_targets_from_score', true)
      .single();
    if (error || !stage) return unavailable();
    const expectedSlug = `05-major-7th-p${phrase}`;
    if (!stage.slug.includes(expectedSlug) || stage.bpm !== Number(bpm)
      || stage.mode !== 'chord_osmd' || stage.osmd_targets_from_score !== true
      || !(stage.loop_measures > 0)) {
      return unavailable();
    }

    // Storage order is C, then descending semitones. Preview must stay on concert C.
    const { data: rows, error: phraseError } = await client.from('ear_training_phrases')
      .select(phraseColumns).eq('stage_id', stage.id).order('order_index').limit(13);
    if (phraseError || rows?.length !== 12) return unavailable();
    if (rows.some((row, index) => row.order_index !== index || row.stage_id !== stage.id)) {
      return unavailable();
    }
    const phrases = mode === 'preview' ? rows.slice(0, 1) : rows;
    if (phrases.some(row => !row.music_xml_url?.trim() || !row.audio_url?.trim()
      || !(row.loop_duration_sec > 0))) {
      return unavailable();
    }
    return json(200, { stage, phrases });
  } catch {
    return unavailable();
  }
}
