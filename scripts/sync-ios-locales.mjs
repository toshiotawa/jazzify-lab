#!/usr/bin/env node
/**
 * Sync Web JSON translation catalogs (`src/i18n/catalogs/<locale>/*.json`)
 * into the iOS bundle folder (`ios/Jazzify/Resources/Locales/<locale>/*.json`).
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcRoot = join(root, 'src', 'i18n', 'catalogs');
const destRoot = join(root, 'ios', 'Jazzify', 'Resources', 'Locales');

if (!existsSync(srcRoot)) {
  throw new Error(`Missing source catalogs directory: ${srcRoot}`);
}

rmSync(destRoot, { recursive: true, force: true });
mkdirSync(destRoot, { recursive: true });

const locales = readdirSync(srcRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

let copied = 0;
for (const locale of locales) {
  const srcLocaleDir = join(srcRoot, locale);
  const destLocaleDir = join(destRoot, locale);
  mkdirSync(destLocaleDir, { recursive: true });
  for (const file of readdirSync(srcLocaleDir).filter((name) => name.endsWith('.json')).sort()) {
    cpSync(join(srcLocaleDir, file), join(destLocaleDir, file));
    copied += 1;
  }
}

process.stdout.write(`Synced ${copied} catalog file(s) across ${locales.length} locale(s) into ios/Jazzify/Resources/Locales/.\n`);
