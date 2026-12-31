#!/usr/bin/env node
/**
 * Verifies all localized SEO datasets and built HTML files against required specs:
 * - Correct <html lang="..."> and dir="rtl" for ar/he
 * - canonical and hreflang="x-default" (en.jazzify.jp)
 * - App UI language notice present
 * - Web vs IAP billing notice present; IAP locales (pt-BR, zh-CN) NEVER advertise $4.99 campaign
 * - Discord paid-only & international/JP community separation note present
 * - All 5 flagship blog articles present per completed locale
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_STORE_URL, PATH_LOCALES, SITE_ORIGIN, TARGET_BLOG_SLUGS } from '../registry.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SEO_ROOT = resolve(__dirname, '..');
const REPO_ROOT = resolve(SEO_ROOT, '..');
const DATA_DIR = resolve(SEO_ROOT, 'data');
const DIST_DIR = resolve(REPO_ROOT, 'dist');

const DISCONTINUED_OVERSEAS_RE = /39[.,]99|(?<![\d.])4[.,]99|Library\s*\+\s*Lesson/;
const errors = [];
const completed = [];

for (const loc of PATH_LOCALES) {
  const locDataDir = resolve(DATA_DIR, loc.pathSlug);
  const lpJsonPath = resolve(locDataDir, 'landing.json');
  if (!existsSync(lpJsonPath)) continue;

  completed.push(loc);
  const lpData = JSON.parse(readFileSync(lpJsonPath, 'utf8'));

  if (!lpData?.disclosures?.uiLanguageBody?.trim()) {
    errors.push(`[${loc.code}] Missing disclosures.uiLanguageBody`);
  }
  if (!lpData?.disclosures?.billingBody?.trim()) {
    errors.push(`[${loc.code}] Missing disclosures.billingBody`);
  }
  if (!lpData?.community?.separationNote?.trim()) {
    errors.push(`[${loc.code}] Missing community.separationNote`);
  }

  const lpSerialized = JSON.stringify(lpData);
  // Overseas SEO content must only advertise the Library plan.
  if (DISCONTINUED_OVERSEAS_RE.test(lpSerialized)) {
    errors.push('[' + loc.code + '] landing.json advertises a discontinued overseas Lesson plan or campaign');
  }
  if (loc.billingMode === 'web') {
    const paidPlans = (lpData.pricing?.plans ?? []).slice(1);
    if (
      paidPlans.length !== 1 ||
      paidPlans[0].name !== 'Library' ||
      paidPlans[0].price !== '$12.99' ||
      paidPlans[0].badge !== null ||
      !lpData.pricing?.premiumNote?.includes('$99.99')
    ) {
      errors.push('[' + loc.code + '] landing.json must present Library only at $12.99/month and $99.99/year');
    }
  }
  if (loc.billingMode === 'iap' && /\$4\.99|\b13\s*USD\b/i.test(lpSerialized)) {
    errors.push(`[${loc.code}] IAP locale must NOT advertise $4.99 Web campaign in landing.json`);
  }

  for (const slug of TARGET_BLOG_SLUGS) {
    const blogPath = resolve(locDataDir, 'blog', `${slug}.json`);
    if (!existsSync(blogPath)) {
      errors.push(`[${loc.code}] Missing blog article JSON: ${slug}`);
      continue;
    }
    const blogData = JSON.parse(readFileSync(blogPath, 'utf8'));
    if (loc.billingMode === 'iap' && /\$4\.99|\b13\s*USD\b/i.test(JSON.stringify(blogData))) {
      errors.push(`[${loc.code}] IAP locale must NOT advertise $4.99 Web campaign in ${slug}.json`);
    }
  }

  // Check built HTML if dist exists
  const builtLpPath = resolve(DIST_DIR, loc.pathSlug, 'index.html');
  if (existsSync(builtLpPath)) {
    const html = readFileSync(builtLpPath, 'utf8');
    if (DISCONTINUED_OVERSEAS_RE.test(html)) {
      errors.push('[' + loc.code + '] Built LP advertises a discontinued overseas Lesson plan or campaign');
    }
    if (!html.includes(`<html lang="${loc.bcp47}" dir="${loc.dir}">`)) {
      errors.push(`[${loc.code}] Built LP missing exact <html lang="${loc.bcp47}" dir="${loc.dir}">`);
    }
    if (!html.includes(`<link rel="canonical" href="${SITE_ORIGIN}/${loc.pathSlug}/" />`)) {
      errors.push(`[${loc.code}] Built LP missing canonical tag`);
    }
    if (!html.includes(`hreflang="x-default" href="${SITE_ORIGIN}/"`)) {
      errors.push(`[${loc.code}] Built LP missing hreflang="x-default"`);
    }
    if (!html.includes(APP_STORE_URL)) {
      errors.push(`[${loc.code}] Built LP missing App Store link`);
    }
  }
}

if (errors.length > 0) {
  console.error(`[seo-locales] Verification FAILED (${errors.length} error(s)):`);
  for (const err of errors) console.error(' -', err);
  process.exit(1);
}

console.log(
  `[seo-locales] Verification PASSED for ${completed.length} locale(s): ${completed.map((l) => l.code).join(', ')}`,
);
