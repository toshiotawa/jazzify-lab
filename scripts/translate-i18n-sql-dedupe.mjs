#!/usr/bin/env node
/**
 * Translate unique string values inside i18n SQL JSON patches, then rewrite the file.
 *   I18N_TRANSLATE_GOOGLE_ONLY=1 node ./scripts/translate-i18n-sql-dedupe.mjs --in=... --langpair=de|ko
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translateText } from './i18n-mymemory-translate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const inArg = process.argv.find((a) => a.startsWith('--in='));
const langpairArg = process.argv.find((a) => a.startsWith('--langpair='));
const inRel = inArg?.slice('--in='.length);
const langpair = langpairArg?.slice('--langpair='.length) ?? 'de|ko';

if (!inRel) throw new Error('Usage: --in=supabase/migrations/foo.sql [--langpair=de|ko]');

const path = join(root, inRel);
const mapCachePath = join(root, '.cache', `i18n-sql-map-${langpair.replace('|', '-')}.json`);
const sql = readFileSync(path, 'utf8');
const patchRe = /\|\| '(\{[\s\S]*?\})'::jsonb/g;

const unique = new Set();
for (const match of sql.matchAll(patchRe)) {
  const raw = match[1].replace(/''/g, "'");
  let obj;
  try {
    obj = JSON.parse(raw);
  } catch {
    continue;
  }
  for (const value of Object.values(obj)) {
    if (typeof value === 'string' && value.trim()) unique.add(value);
  }
}

const values = [...unique].sort((a, b) => b.length - a.length);
process.stderr.write(`Unique strings: ${values.length}\n`);

const persisted = existsSync(mapCachePath) ? JSON.parse(readFileSync(mapCachePath, 'utf8')) : {};
const map = new Map(Object.entries(persisted));
for (let i = 0; i < values.length; i += 1) {
  const v = values[i];
  if (!map.has(v)) {
    map.set(v, await translateText(v, langpair));
  }
  if ((i + 1) % 50 === 0) {
    writeFileSync(mapCachePath, `${JSON.stringify(Object.fromEntries(map), null, 2)}\n`, 'utf8');
    process.stderr.write(`  ${i + 1}/${values.length}\n`);
  }
}
writeFileSync(mapCachePath, `${JSON.stringify(Object.fromEntries(map), null, 2)}\n`, 'utf8');

let out = sql;
for (const [from, to] of map) {
  if (from === to) continue;
  const escaped = from.replace(/\\/g, '\\\\').replace(/'/g, "''");
  const escapedTo = to.replace(/\\/g, '\\\\').replace(/'/g, "''");
  out = out.split(escaped).join(escapedTo);
}

writeFileSync(path, out, 'utf8');
process.stdout.write(`Updated ${inRel}\n`);