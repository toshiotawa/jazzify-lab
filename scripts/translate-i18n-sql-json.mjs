#!/usr/bin/env node
/**
 * Translate JSON patch values inside an idempotent i18n SQL migration (de|ko, en|ko, …).
 *
 *   node ./scripts/translate-i18n-sql-json.mjs --in=supabase/unapplied-i18n-catalogs/20261225152000_i18n_ko_catalog.sql --langpair=de|ko [--resume]
 */
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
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

const inRel = args.in;
const langpair = args.langpair ?? 'de|ko';
const resume = Boolean(args.resume);
const outRel = args.out ?? inRel;

if (!inRel) {
  throw new Error('Usage: --in=path/to.sql --langpair=de|ko [--out=path] [--resume]');
}

const inPath = join(root, inRel);
const outPath = join(root, outRel);
const progressPath = `${outPath}.progress`;

const patchRe = /\|\| '(\{[\s\S]*?\})'::jsonb/g;

const translateObject = async (obj) => {
  const next = {};
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === 'string' && value.trim()) {
      next[key] = await translateText(value, langpair);
    } else {
      next[key] = value;
    }
  }
  return next;
};

const main = async () => {
  let startLine = 0;
  if (resume && existsSync(progressPath)) {
    startLine = Number(readFileSync(progressPath, 'utf8').trim()) || 0;
    process.stderr.write(`Resuming after line ${startLine}\n`);
  }

  const lines = [];
  const rl = createInterface({ input: createReadStream(inPath), crlfDelay: Infinity });
  let lineNo = 0;
  for await (const line of rl) {
    lineNo += 1;
    if (lineNo <= startLine) {
      lines.push(line);
      continue;
    }
    let outLine = line;
    const matches = [...line.matchAll(patchRe)];
    if (matches.length > 0) {
      for (const match of matches) {
        const raw = match[1].replace(/''/g, "'");
        let obj;
        try {
          obj = JSON.parse(raw);
        } catch {
          continue;
        }
        const translated = await translateObject(obj);
        const serialized = JSON.stringify(translated).replace(/'/g, "''");
        outLine = outLine.replace(match[0], `|| '${serialized}'::jsonb`);
      }
    }
    lines.push(outLine);
    if (lineNo % 25 === 0) {
      writeFileSync(outPath, `${lines.join('\n')}\n`, 'utf8');
      writeFileSync(progressPath, `${lineNo}\n`, 'utf8');
      process.stderr.write(`  line ${lineNo}\n`);
    }
  }
  writeFileSync(outPath, `${lines.join('\n')}\n`, 'utf8');
  if (existsSync(progressPath)) {
    writeFileSync(progressPath, `${lineNo}\n`, 'utf8');
  }
  process.stdout.write(`Translated SQL → ${outRel} (${lineNo} lines)\n`);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});