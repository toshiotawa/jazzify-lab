import { createHash } from 'node:crypto';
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
  loop_duration_sec,audio_duration_sec,note_count,updated_at
`;

// Keep the original keys through the first offline bundle (#1206). A later
// UPDATE may replace either file in place, so invalidate the pair together.
const firstBundleSnapshot = Date.parse('2026-12-31T15:07:25Z');
function versionedAsset(raw: string, updatedAt?: string | null): string {
  const url = raw.trim();
  if (!url.startsWith('https://jazzify-cdn.com/') || !updatedAt ||
      !(Date.parse(updatedAt) > firstBundleSnapshot)) return url;
  const fragment = url.indexOf('#');
  const path = fragment < 0 ? url : url.slice(0, fragment);
  return path + (path.includes('?') ? '&' : '?') + 'jzrev=' + encodeURIComponent(updatedAt)
    + (fragment < 0 ? '' : url.slice(fragment));
}

interface AssetRow {
  order_index: number;
  audio_url: string;
  music_xml_url: string;
  updated_at?: string | null;
}

function versionedRow<T extends AssetRow>(row: T) {
  const { updated_at, ...rest } = row;
  return {
    ...rest,
    audio_url: versionedAsset(row.audio_url, updated_at),
    music_xml_url: versionedAsset(row.music_xml_url, updated_at),
  };
}

// Only return opaque fingerprints for saved phrases, never paid material.
// Keep tempo, key and audio/XML ordering in sync with PhraseLibraryOfflineStore.
async function offlineRevisions(db: SupabaseClient, category: string,
  entries: { id: string; number: number }[], requested: string) {
  const numbers = new Set(requested.split(','));
  const saved = entries.filter(entry => numbers.has(String(entry.number)));
  const tempos = [120, 160, 200, 240];
  const slugs = (number: number) => tempos.map(tempo =>
    'defense-osmd-' + tempo + '-' + category + '-p' + String(number).padStart(2, '0'));
  const revisions: Record<string, string> = {};
  // Bound PostgREST URL length even if a category grows.
  for (let i = 0; i < saved.length; i += 12) {
    const batch = saved.slice(i, i + 12);
    const { data, error } = await db.from('ear_training_stages')
      .select('slug,ear_training_phrases(order_index,audio_url,music_xml_url,updated_at)')
      .eq('is_active', true).eq('mode', 'chord_osmd').eq('osmd_targets_from_score', true)
      .in('slug', batch.flatMap(entry => slugs(entry.number)));
    if (error || !data) continue;
    const bySlug = new Map<string, AssetRow[]>();
    for (const stage of data) bySlug.set(stage.slug, stage.ear_training_phrases);
    for (const entry of batch) {
      const urls: string[] = [];
      for (const slug of slugs(entry.number)) {
        const rows = bySlug.get(slug);
        if (rows?.length !== 12) break;
        rows.sort((a, b) => a.order_index - b.order_index);
        if (rows.some((row, index) => row.order_index !== index ||
            !row.audio_url?.trim() || !row.music_xml_url?.trim())) break;
        for (const row of rows) {
          const item = versionedRow(row);
          urls.push(item.audio_url, item.music_xml_url);
        }
      }
      if (urls.length === 96) revisions[entry.id] = createHash('sha256').update(urls.join('\n')).digest('hex');
    }
  }
  return revisions;
}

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

const majorCategory = '05-major-7th';
const categories = [
  majorCategory,
  '01-ii-v-i',
  '02-tonic-major',
  '03-minor-ii-v-i',
  '04-minor-7th-dorian',
  '06-im6',
  '07-m7b5',
  '08-v7-alt',
  '09-v7-mixo',
  '10-7-hw-dim',
  '11-short-251',
  '12-iv-ivm-i',
  '14-1625-4bar',
  '15-2536-4bar',
  '16-dom-2beat-maj',
  '17-dom-2beat-min',
  '18-dom-1bar-maj',
  '19-dom-1bar-min',
  '20-condim-2536',
  '21-ii-v-hw-dim',
];

// Bare 01 and 02 are the original Major 7th links and remain supported.
function parsePhrase(phrase: string | undefined) {
  if (!phrase) return null;
  if (phrase === '01' || phrase === '02') return { category: majorCategory, number: phrase, isAll: false };
  const allMatch = /^(.+)-all$/.exec(phrase);
  if (allMatch && categories.includes(allMatch[1])) {
    return { category: allMatch[1], number: 'all', isAll: true };
  }
  const match = /^(.+)-p(\d{2})$/.exec(phrase);
  if (!match || !categories.includes(match[1]) || match[2] === '00') return null;
  return { category: match[1], number: match[2], isAll: false };
}

function allStageSlug(category: string, bpm: string) {
  return 'phrase-library-all-v1-' + bpm + '-' + category;
}

function parseSectionMeasures(i18n: unknown, loopMeasures: number): number {
  if (isRecord(i18n) && isRecord(i18n.phrase_library)) {
    const raw = i18n.phrase_library.section_measures;
    if (typeof raw === 'number' && Number.isInteger(raw) && raw > 0 && raw <= loopMeasures) {
      return raw;
    }
  }
  return loopMeasures;
}

interface CatalogStage {
  slug: string;
  title: string;
  title_en: string | null;
  loop_measures: number | null;
  i18n: unknown;
}

function categoryTitle(title: string, japanese = false) {
  const withoutSuffix = title.replace(/\s+#\d+\s+\(\d+\s*BPM\)\s*$/, '');
  return japanese ? withoutSuffix.replace(/^\d+\.\s*/, '') : withoutSuffix;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function categoryInfo(id: string, stage: CatalogStage) {
  const titles: Record<string, string> = {
    ja: categoryTitle(stage.title, true),
    en: categoryTitle(stage.title_en || stage.title),
  };
  if (isRecord(stage.i18n)) {
    for (const [locale, value] of Object.entries(stage.i18n)) {
      if (isRecord(value) && typeof value.title === 'string' && value.title.trim()) {
        titles[locale] = categoryTitle(value.title, locale === 'ja');
      }
    }
  }
  return { id, titles };
}

async function catalogStages(db: SupabaseClient, bpm: string, category?: string): Promise<CatalogStage[]> {
  const result: CatalogStage[] = [];
  const pageSize = 100;
  for (;;) {
    let query = db.from('ear_training_stages')
      .select('slug,title,title_en,loop_measures,i18n', { count: 'exact' })
      .eq('bpm', Number(bpm)).eq('is_active', true).eq('mode', 'chord_osmd')
      .eq('osmd_targets_from_score', true);
    query = category
      ? query.or('slug.like.defense-osmd-' + bpm + '-' + category + '-p%,slug.eq.' + allStageSlug(category, bpm))
      : query.in('slug', categories.map(id => 'defense-osmd-' + bpm + '-' + id + '-p01'));
    const { data, error, count } = await query.order('slug').range(result.length, result.length + pageSize - 1);
    if (error || !data) throw new Error('catalog unavailable');
    result.push(...data);
    if (count !== null ? result.length >= count : data.length === 0) break;
    if (data.length === 0) throw new Error('catalog incomplete');
  }
  return result.filter(stage => (stage.loop_measures ?? 0) > 0);
}

function stageSlugs(category: string, phrase: string, bpm: string) {
  const id = `${category}-p${phrase}`;
  const tempos = [bpm, `bpm${bpm}`, `bpm-${bpm}`, `${bpm}bpm`, `${bpm}-bpm`];
  return tempos.flatMap(tempo => [
    `defense-osmd-${tempo}-${id}`,
    `defense-osmd-${id}-${tempo}`,
    `defense-osmd-${category}-${tempo}-p${phrase}`,
  ]);
}

export async function handler(event: Pick<HandlerEvent, 'httpMethod' | 'headers' | 'queryStringParameters'>) {
  if (event.httpMethod !== 'GET') return json(405, { error: 'method_not_allowed' });
  const { phrase, bpm: requestedBpm, mode, category, offline } = event.queryStringParameters ?? {};
  const isCatalog = mode === 'catalog' || mode === 'category';
  const bpm = isCatalog ? (requestedBpm ?? '160') : requestedBpm;
  const parsed = parsePhrase(phrase);
  if (!bpm || !['120', '160', '200', '240'].includes(bpm)) {
    return json(400, { error: 'invalid_request' });
  }
  if (isCatalog) {
    if (mode === 'category' && (!category || !categories.includes(category))) {
      return json(400, { error: 'invalid_request' });
    }
  } else if (!parsed ||
      (mode !== 'practice' && mode !== 'preview') ||
      (mode === 'preview' && bpm !== '160')) {
    return json(400, { error: 'invalid_request' });
  }
  const paid = !isCatalog && mode === 'practice'
    && !(parsed?.category === majorCategory && parsed.number === '01');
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

    if (isCatalog) {
      const stages = await catalogStages(client, bpm, mode === 'category' ? category : undefined);
      const phraseNumber = (slug: string, selectedCategory: string) => {
        const prefix = 'defense-osmd-' + bpm + '-' + selectedCategory + '-p';
        const number = slug.startsWith(prefix) ? slug.slice(prefix.length) : '';
        return /^[0-9]{2}$/.test(number) && number !== '00' ? number : null;
      };
      if (mode === 'catalog') {
        const result = categories.flatMap(id => {
          const stage = stages.find(item => phraseNumber(item.slug, id) === '01');
          return stage ? [categoryInfo(id, stage)] : [];
        });
        return json(200, { bpm: Number(bpm), categories: result });
      }
      if (!category) return json(400, { error: 'invalid_request' });
      const entries = stages.flatMap(stage => {
        const number = phraseNumber(stage.slug, category);
        if (!number) return [];
        const id = category === majorCategory && (number === '01' || number === '02')
          ? number : category + '-p' + number;
        return [{ id, number: Number(number) }];
      }).sort((a, b) => a.number - b.number);
      const allSlug = allStageSlug(category, bpm);
      const hasAll = entries.length > 0 && stages.some(stage => stage.slug === allSlug);
      return json(200, {
        bpm: Number(bpm),
        category,
        phrases: entries,
        ...(offline ? { revisions: await offlineRevisions(client, category, entries, offline) } : {}),
        ...(hasAll ? { all: { id: category + '-all' } } : {}),
      });
    }
    if (!parsed) return json(400, { error: 'invalid_request' });

    const stageQuery = parsed.isAll
      ? client.from('ear_training_stages')
        .select(stageColumns + ',i18n').eq('slug', allStageSlug(parsed.category, bpm))
      : client.from('ear_training_stages')
        .select(stageColumns).in('slug', stageSlugs(parsed.category, parsed.number, bpm));
    const { data: stage, error } = await stageQuery.eq('bpm', Number(bpm))
      .eq('is_active', true).eq('mode', 'chord_osmd').eq('osmd_targets_from_score', true)
      .single();
    if (error || !stage) return unavailable();
    const expectedSlug = parsed.isAll
      ? allStageSlug(parsed.category, bpm)
      : parsed.category + '-p' + parsed.number;
    const slugMatches = parsed.isAll ? stage.slug === expectedSlug : stage.slug.includes(expectedSlug);
    if (!slugMatches || stage.bpm !== Number(bpm)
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
    const selected = mode === 'preview' ? rows.slice(0, 1) : rows;
    if (selected.some(row => !row.music_xml_url?.trim() || !row.audio_url?.trim()
      || !(row.loop_duration_sec > 0))) {
      return unavailable();
    }
    const phrases = selected.map(versionedRow);
    if (parsed.isAll) {
      const { i18n, ...stageWithoutI18n } = stage as typeof stage & { i18n?: unknown };
      const sectionMeasures = parseSectionMeasures(i18n, stage.loop_measures);
      return json(200, { stage: stageWithoutI18n, phrases, sectionMeasures });
    }
    return json(200, { stage, phrases });
  } catch {
    return unavailable();
  }
}
