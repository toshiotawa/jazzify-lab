#!/usr/bin/env node
/**
 * Remove Chord Run / Code Run demo embeds from every en-blog markdown article.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const blogDir = path.join(__dirname, '../src/data/blog');

const BOTTOM_SECTION_RE =
  /<section class="code-run-demo-section"[\s\S]*?<\/section>\s*/g;
const EXISTING_EMBED_RE =
  /<figure class="code-run-demo-embed">[\s\S]*?<\/figure>\s*/g;

const files = fs.readdirSync(blogDir).filter((name) => name.endsWith('.md'));
let updated = 0;

for (const name of files) {
  const filePath = path.join(blogDir, name);
  const before = fs.readFileSync(filePath, 'utf8');
  let content = before.replace(BOTTOM_SECTION_RE, '');
  content = content.replace(EXISTING_EMBED_RE, '');
  if (content !== before) {
    fs.writeFileSync(filePath, content);
    updated += 1;
  }
}

process.stdout.write(`Removed code-run demo sections from ${updated}/${files.length} articles\n`);
