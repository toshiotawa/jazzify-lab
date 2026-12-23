#!/usr/bin/env node
/**
 * Legacy helper: Chord Run / Code Run demos were removed from the English blog.
 * This script now strips any remaining demo sections instead of injecting them.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const removeScript = path.join(__dirname, 'remove-code-run-demo.mjs');
const result = spawnSync(process.execPath, [removeScript], { stdio: 'inherit' });
process.exit(result.status ?? 1);
