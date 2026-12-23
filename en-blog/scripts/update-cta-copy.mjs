#!/usr/bin/env node
/**
 * Refresh Jazzify CTA alt/aria copy for the Coaching plan promo.
 * Prefer `select-cta-variant.mjs` when switching campaign ↔ evergreen assets.
 * Uses function replacers so "$14" is never interpreted as a capture-group pattern.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const selectScript = path.join(__dirname, 'select-cta-variant.mjs');
const forceFlag = process.argv.includes('--evergreen')
  ? '--evergreen'
  : process.argv.includes('--campaign')
    ? '--campaign'
    : null;
const nowArg = process.argv.find((arg) => arg.startsWith('--now='));

const args = [selectScript];
if (forceFlag) args.push(forceFlag);
if (nowArg) args.push(nowArg);

const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
process.exit(result.status ?? 1);
