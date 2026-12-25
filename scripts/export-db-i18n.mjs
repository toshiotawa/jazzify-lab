#!/usr/bin/env node
/**
 * Export localized source columns (ja + *_en) from Supabase into translation JSON files.
 * Requires SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY in env.
 *
 * Usage:
 *   node ./scripts/export-db-i18n.mjs --locale=de [--table=courses] [--out=i18n-work/db]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const TABLE_FIELDS = {
  announcements: ['title', 'content', 'link_text'],
  app_release_versions: ['title', 'message'],
  badges: ['name', 'condition_text'],
  balloon_rush_play_dialogues: ['title'],
  balloon_rush_stages: ['title', 'description'],
  billing_campaigns: ['badge_text', 'copy', 'discounted_price_label'],
  coaching_cycles: ['title', 'goal_summary'],
  coaching_day_tasks: ['title', 'description'],
  coaching_days: ['title', 'coach_message'],
  coaching_slide_courses: ['title', 'description', 'category'],
  coaching_slides: ['title'],
  courses: ['title', 'description'],
  defense_stages: ['title'],
  ear_training_phrases: ['title'],
  ear_training_stages: ['title', 'description'],
  ear_training_tutorial_scripts: ['title'],
  fantasy_stages: ['name', 'description'],
  lesson_songs: ['title'],
  lessons: ['title', 'description', 'assignment_description', 'block_name', 'block_description'],
  play_map_blocks: ['label'],
  play_map_nodes: ['title'],
  survival_block_boss_intro_scripts: ['title'],
  survival_stage_blocks: ['label'],
  survival_stage_intro_scripts: ['title'],
  survival_stage_play_dialogues: ['title'],
  survival_stages: ['name', 'chord_display_name', 'root_pattern_name'],
  survival_tutorial_scripts: ['title'],
  training_categories: ['title', 'description'],
  training_goal_sets: ['title', 'description'],
  training_ui_texts: ['text'],
  trainings: ['title'],
  video_lesson_stages: ['title', 'description'],
};

const JA_SUFFIX_TABLES = new Set([
  'billing_campaigns',
  'training_categories',
  'training_goal_sets',
  'training_ui_texts',
  'trainings',
]);

const TABLE_PKS = {
  app_release_versions: ['platform'],
  balloon_rush_play_dialogues: ['stage_id'],
  survival_block_boss_intro_scripts: ['map_category'],
  survival_stage_blocks: ['map_category', 'block_key'],
  survival_stage_intro_scripts: ['map_category'],
  survival_stage_play_dialogues: ['map_category', 'stage_number'],
  survival_stages: ['map_category', 'stage_number'],
  training_ui_texts: ['key'],
};

const localeArg = process.argv.find((arg) => arg.startsWith('--locale='));
const tableArg = process.argv.find((arg) => arg.startsWith('--table='));
const outArg = process.argv.find((arg) => arg.startsWith('--out='));

const locale = localeArg ? localeArg.slice('--locale='.length) : '';
if (!locale || locale === 'ja' || locale === 'en') {
  throw new Error('Usage: node ./scripts/export-db-i18n.mjs --locale=<de|fr|ko|zh-Hant|it|es> [--table=name]');
}

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRoleKey) {
  throw new Error('Missing SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.');
}

const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
const outDir = join(root, outArg ? outArg.slice('--out='.length) : 'i18n-work/db', locale);
mkdirSync(outDir, { recursive: true });

const tables = tableArg ? [tableArg.slice('--table='.length)] : Object.keys(TABLE_FIELDS);

for (const table of tables) {
  const fields = TABLE_FIELDS[table];
  if (!fields) {
    throw new Error(`Unsupported table: ${table}`);
  }
  const pkCols = TABLE_PKS[table] ?? ['id'];
  const jaCol = (field) => (JA_SUFFIX_TABLES.has(table) ? `${field}_ja` : field);
  const selectCols = [...pkCols, 'i18n', ...fields.flatMap((field) => [jaCol(field), `${field}_en`])];
  const { data, error } = await supabase.from(table).select(selectCols.join(','));
  if (error) {
    process.stderr.write(`WARN: skipped ${table}: ${error.message}\n`);
    continue;
  }

  const items = (data ?? []).map((row) => {
    const existing = row.i18n?.[locale] ?? {};
    const source = {};
    const translations = {};
    for (const field of fields) {
      source[field] = { ja: row[jaCol(field)] ?? null, en: row[`${field}_en`] ?? null };
      translations[field] = typeof existing[field] === 'string' ? existing[field] : '';
    }
    if (pkCols.length === 1 && pkCols[0] === 'id') {
      return { id: row.id, source, translations };
    }
    const pk = Object.fromEntries(pkCols.map((col) => [col, row[col]]));
    return { pk, source, translations };
  });

  const outPath = join(outDir, `${table}.json`);
  writeFileSync(outPath, `${JSON.stringify({ table, locale, pkCols, fields, items }, null, 2)}\n`, 'utf8');
  process.stdout.write(`Exported ${table}: ${items.length} row(s) -> ${outPath}\n`);
}
