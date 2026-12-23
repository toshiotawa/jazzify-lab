#!/usr/bin/env node
/**
 * Refresh Jazzify CTA alt/aria copy for the "know what to practice" + Coaching plan campaign promo.
 * Uses function replacers so "$14" is never interpreted as a capture-group pattern.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const blogDir = path.join(__dirname, '../src/data/blog');

const TOP_ALT =
  'Know what to practice on your instrument with Jazzify — Coaching plan: 7-day free trial, then $13/mo for 2 months';
const BOTTOM_ALT =
  'Practice with a clear next step on Jazzify — Coaching plan campaign: free trial + first 2 months at $13';
const TOP_ARIA = 'Try Jazzify free — know what to practice on your instrument';
const BOTTOM_ARIA = 'Try Jazzify free — continue with a clear practice path';

const files = fs.readdirSync(blogDir).filter((name) => name.endsWith('.md'));
let updated = 0;

for (const name of files) {
  const filePath = path.join(blogDir, name);
  let content = fs.readFileSync(filePath, 'utf8');
  const before = content;

  content = content.replace(
    /(<a class="blog-cta"[^>]*data-blog-cta="top"[^>]*aria-label=")([^"]*)(")/g,
    (_match, prefix, _old, suffix) => `${prefix}${TOP_ARIA}${suffix}`,
  );
  content = content.replace(
    /(<a class="blog-cta"[^>]*aria-label=")([^"]*)("[^>]*data-blog-cta="top")/g,
    (_match, prefix, _old, suffix) => `${prefix}${TOP_ARIA}${suffix}`,
  );
  content = content.replace(
    /(<a class="blog-cta"[^>]*data-blog-cta="bottom"[^>]*aria-label=")([^"]*)(")/g,
    (_match, prefix, _old, suffix) => `${prefix}${BOTTOM_ARIA}${suffix}`,
  );
  content = content.replace(
    /(<a class="blog-cta"[^>]*aria-label=")([^"]*)("[^>]*data-blog-cta="bottom")/g,
    (_match, prefix, _old, suffix) => `${prefix}${BOTTOM_ARIA}${suffix}`,
  );

  content = content.replace(
    /(data-cta-asset="jazzify-cta-top-en\.png"><img[^>]*\salt=")([^"]*)(")/g,
    (_match, prefix, _old, suffix) => `${prefix}${TOP_ALT}${suffix}`,
  );
  content = content.replace(
    /(data-cta-asset="jazzify-cta-bottom-en\.png"><img[^>]*\salt=")([^"]*)(")/g,
    (_match, prefix, _old, suffix) => `${prefix}${BOTTOM_ALT}${suffix}`,
  );

  if (content !== before) {
    fs.writeFileSync(filePath, content);
    updated += 1;
  }
}

process.stdout.write(`Updated CTA copy in ${updated}/${files.length} articles\n`);
