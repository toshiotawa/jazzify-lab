#!/usr/bin/env node
/**
 * Build an idempotent SQL migration patch from translated DB i18n JSON files.
 * Only non-empty translated fields are emitted; existing other locales in `i18n` are preserved.
 *
 * Usage:
 *   node ./scripts/build-db-i18n-sql.mjs --locale=de [--in=i18n-work/db/de] [--out=supabase/migrations/<ts>_i18n_de.sql]
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED_LOCALES = new Set(['de', 'fr', 'ko', 'zh-Hant', 'it', 'es']);
const SAFE_IDENT = /^[a-z][a-z0-9_]*$/;
const SAFE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const localeArg = process.argv.find((arg) => arg.startsWith('--locale='));
const inArg = process.argv.find((arg) => arg.startsWith('--in='));
const outArg = process.argv.find((arg) => arg.startsWith('--out='));

const locale = localeArg ? localeArg.slice('--locale='.length) : '';
if (!ALLOWED_LOCALES.has(locale)) {
  throw new Error('Usage: node ./scripts/build-db-i18n-sql.mjs --locale=<de|fr|ko|zh-Hant|it|es> [--in=dir] [--out=file.sql]');
}

const inDir = join(root, inArg ? inArg.slice('--in='.length) : `i18n-work/db/${locale}`);
if (!existsSync(inDir)) {
  throw new Error(`Input directory not found: ${inDir}`);
}

const sqlLiteral = (value) => `'${String(value).replace(/'/g, "''")}'`;

const files = readdirSync(inDir).filter((name) => name.endsWith('.json')).sort();
const statements = [
  `-- Auto-generated idempotent i18n patch for locale '${locale}'.`,
  `-- Merges only non-empty translated fields while preserving other locales in i18n jsonb.`,
  '',
];

let updateCount = 0;

for (const file of files) {
  const payload = JSON.parse(readFileSync(join(inDir, file), 'utf8'));
  const table = payload.table;
  if (!SAFE_IDENT.test(table)) {
    throw new Error(`Unsafe table identifier in ${file}: ${table}`);
  }
  if (payload.locale !== locale) {
    throw new Error(`Locale mismatch in ${file}: expected ${locale}, got ${payload.locale}`);
  }

  for (const item of payload.items ?? []) {
    const patch = {};
    for (const [field, value] of Object.entries(item.translations ?? {})) {
      if (!SAFE_IDENT.test(field)) {
        throw new Error(`Unsafe field identifier in ${file}: ${field}`);
      }
      if (typeof value === 'string' && value.trim().length > 0) {
        patch[field] = value;
      }
    }
    if (Object.keys(patch).length === 0) continue;

    let whereClause = '';
    if (item.pk && typeof item.pk === 'object') {
      const clauses = [];
      for (const [col, val] of Object.entries(item.pk)) {
        if (!SAFE_IDENT.test(col)) {
          throw new Error(`Unsafe PK column identifier in ${file}: ${col}`);
        }
        if (typeof val === 'number' && Number.isInteger(val)) {
          clauses.push(`${col} = ${val}`);
        } else {
          const strVal = String(val ?? '');
          if (!SAFE_UUID.test(strVal) && !/^[a-zA-Z0-9_.:-]{1,128}$/.test(strVal)) {
            throw new Error(`Unsafe PK value in ${file}: ${col}=${strVal}`);
          }
          clauses.push(`${col} = ${sqlLiteral(strVal)}`);
        }
      }
      if (clauses.length === 0) {
        throw new Error(`Empty PK object in ${file}`);
      }
      whereClause = clauses.join(' AND ');
    } else {
      const id = String(item.id ?? '');
      if (!SAFE_UUID.test(id) && !/^[a-zA-Z0-9_.:-]{1,128}$/.test(id)) {
        throw new Error(`Unsafe row id in ${file}: ${id}`);
      }
      whereClause = `id = ${sqlLiteral(id)}`;
    }

    const patchJson = sqlLiteral(JSON.stringify(patch));
    statements.push(
      `UPDATE public.${table}`,
      `SET i18n = jsonb_set(COALESCE(i18n, '{}'::jsonb), ARRAY[${sqlLiteral(locale)}], COALESCE(i18n -> ${sqlLiteral(locale)}, '{}'::jsonb) || ${patchJson}::jsonb, true)`,
      `WHERE ${whereClause};`,
      '',
    );
    updateCount += 1;
  }
}

if (updateCount === 0) {
  process.stdout.write(`No non-empty translations found in ${inDir}; skipped SQL generation.\n`);
  process.exit(0);
}

const outPath = outArg
  ? join(root, outArg.slice('--out='.length))
  : join(root, 'i18n-work', `i18n-${locale}.sql`);
writeFileSync(outPath, `${statements.join('\n')}\n`, 'utf8');
process.stdout.write(`Generated ${updateCount} UPDATE statement(s) -> ${outPath}\n`);
