#!/usr/bin/env node
/**
 * Rekey an idempotent i18n catalog migration from one locale to another.
 * Optional: translate JSON patch values via MyMemory (source locale -> target locale).
 *
 *   node ./scripts/rekey-i18n-catalog-sql.mjs --from=de --to=ko --in=supabase/migrations/20261225133000_i18n_de_catalog.sql --out=supabase/migrations/20261225150000_i18n_ko_catalog.sql [--translate] [--limit=500]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translateText } from './i18n-mymemory-translate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [k, v] = arg.startsWith('--') ? arg.slice(2).split('=') : ['_', arg];
    return [k, v ?? true];
  }),
);

const from = args.from;
const to = args.to;
const translate = Boolean(args.translate);
const limit = args.limit ? Number(args.limit) : null;
const langpair =
  to === 'ko' ? `${from}|ko` : to === 'zh-Hant' ? `${from}|zh-TW` : `${from}|${to}`;

if (!from || !to) {
  throw new Error('Usage: --from=de --to=ko --in=path --out=path [--translate] [--limit=N]');
}

const inPath = join(root, args.in ?? `supabase/migrations/i18n_${from}_catalog.sql`);
const outPath = join(root, args.out ?? `supabase/migrations/i18n_${to}_catalog.sql`);

let sql = readFileSync(inPath, 'utf8');
sql = sql.replaceAll(`locale '${from}'`, `locale '${to}'`);
sql = sql.replaceAll(`ARRAY['${from}']`, `ARRAY['${to}']`);
sql = sql.replaceAll(`i18n -> '${from}'`, `i18n -> '${to}'`);

const jsonPatchPattern = /\|\| '(\{[\s\S]*?\})'::jsonb/g;
let count = 0;

const replaceAsync = async (input, pattern, asyncFn) => {
  const parts = [];
  let lastIndex = 0;
  for (const match of input.matchAll(pattern)) {
    parts.push(input.slice(lastIndex, match.index));
    parts.push(await asyncFn(match));
    lastIndex = match.index + match[0].length;
    count += 1;
    if (limit != null && count >= limit) break;
  }
  parts.push(input.slice(lastIndex));
  return limit != null && count >= limit ? parts.join('') : parts.join('');
};

if (translate) {
  process.stderr.write(`Translating JSON patches (${langpair})…\n`);
  sql = await replaceAsync(sql, jsonPatchPattern, async (match) => {
    const raw = match[1].replace(/''/g, "'");
    let obj;
    try {
      obj = JSON.parse(raw);
    } catch {
      return match[0];
    }
    const next = {};
    for (const [key, value] of Object.entries(obj)) {
      if (typeof value === 'string' && value.trim()) {
        next[key] = await translateText(value, langpair);
      } else {
        next[key] = value;
      }
    }
    const serialized = JSON.stringify(next).replace(/'/g, "''");
    return `|| '${serialized}'::jsonb`;
  });
}

writeFileSync(outPath, sql, 'utf8');
process.stdout.write(`Wrote ${outPath} (${count} JSON patch(es) processed)\n`);