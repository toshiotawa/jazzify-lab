#!/usr/bin/env node
/**
 * Point English blog CTA <img> tags at campaign or evergreen CDN assets.
 *
 * Campaign assets bake in the Jan 2027 Coaching plan offer ($4.99 / ends Jan 31).
 * After the overseas deadline, rewrite markdown to the evergreen filenames so a
 * rebuild serves non-campaign art (CDN must host both object keys).
 *
 * Deadline matches MARKETING_CAMPAIGN.endsAtOverseasIso (US Pacific).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const blogDir = path.join(__dirname, '../src/data/blog');

/** Keep in sync with src/utils/marketingCampaign.ts endsAtOverseasIso */
const OVERSEAS_CAMPAIGN_ENDS_AT_MS = Date.parse('2027-01-31T23:59:59-08:00');

const CDN_BASE = 'https://jazzify-cdn.com/blog/_shared/cta';

const CAMPAIGN = {
  topAsset: 'jazzify-cta-top-en.png',
  bottomAsset: 'jazzify-cta-bottom-en.png',
  topAlt:
    'Know what to practice on your instrument with Jazzify — Coaching plan: 7-day free trial, then $4.99 for the first month',
  bottomAlt:
    'Know what to practice on your instrument with Jazzify — Coaching plan campaign: free trial + first month at $4.99',
};

const EVERGREEN = {
  topAsset: 'jazzify-cta-top-en-evergreen.png',
  bottomAsset: 'jazzify-cta-bottom-en-evergreen.png',
  topAlt:
    'Know what to practice on your instrument with Jazzify — start a Coaching plan free trial',
  bottomAlt:
    'Know what to practice on your instrument with Jazzify — start a Coaching plan free trial',
};

const force = process.argv.includes('--evergreen')
  ? 'evergreen'
  : process.argv.includes('--campaign')
    ? 'campaign'
    : null;

const nowArg = process.argv.find((arg) => arg.startsWith('--now='));
const nowMs = nowArg ? Date.parse(nowArg.slice('--now='.length)) : Date.now();
const useCampaign =
  force === 'campaign'
    ? true
    : force === 'evergreen'
      ? false
      : Number.isFinite(nowMs) && nowMs <= OVERSEAS_CAMPAIGN_ENDS_AT_MS;

const variant = useCampaign ? CAMPAIGN : EVERGREEN;
const TOP_ARIA = 'Try Jazzify free — know what to practice on your instrument';
const BOTTOM_ARIA = 'Try Jazzify free — know what to practice on your instrument';

const files = fs.readdirSync(blogDir).filter((name) => name.endsWith('.md'));
let updated = 0;

for (const name of files) {
  const filePath = path.join(blogDir, name);
  let content = fs.readFileSync(filePath, 'utf8');
  const before = content;

  content = content.replace(
    /data-cta-asset="jazzify-cta-top-en(?:-evergreen)?\.png"/g,
    `data-cta-asset="${variant.topAsset}"`,
  );
  content = content.replace(
    /data-cta-asset="jazzify-cta-bottom-en(?:-evergreen)?\.png"/g,
    `data-cta-asset="${variant.bottomAsset}"`,
  );
  content = content.replace(
    /src="https:\/\/jazzify-cdn\.com\/blog\/_shared\/cta\/jazzify-cta-top-en(?:-evergreen)?\.png"/g,
    `src="${CDN_BASE}/${variant.topAsset}"`,
  );
  content = content.replace(
    /src="https:\/\/jazzify-cdn\.com\/blog\/_shared\/cta\/jazzify-cta-bottom-en(?:-evergreen)?\.png"/g,
    `src="${CDN_BASE}/${variant.bottomAsset}"`,
  );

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
    new RegExp(
      `(data-cta-asset="${variant.topAsset.replace('.', '\\.')}"><img[^>]*\\salt=")([^"]*)(")`,
      'g',
    ),
    (_match, prefix, _old, suffix) => `${prefix}${variant.topAlt}${suffix}`,
  );
  content = content.replace(
    new RegExp(
      `(data-cta-asset="${variant.bottomAsset.replace('.', '\\.')}"><img[^>]*\\salt=")([^"]*)(")`,
      'g',
    ),
    (_match, prefix, _old, suffix) => `${prefix}${variant.bottomAlt}${suffix}`,
  );

  // Keep width/height attributes honest for the generated 1280×720 PNGs.
  content = content.replace(
    /(data-cta-asset="jazzify-cta-(?:top|bottom)-en(?:-evergreen)?\.png"><img[^>]*\swidth=")(\d+)(")/g,
    (_match, prefix, _old, suffix) => `${prefix}1280${suffix}`,
  );
  content = content.replace(
    /(data-cta-asset="jazzify-cta-(?:top|bottom)-en(?:-evergreen)?\.png"><img[^>]*\sheight=")(\d+)(")/g,
    (_match, prefix, _old, suffix) => `${prefix}720${suffix}`,
  );

  if (content !== before) {
    fs.writeFileSync(filePath, content);
    updated += 1;
  }
}

process.stdout.write(
  `Selected ${useCampaign ? 'campaign' : 'evergreen'} CTA assets in ${updated}/${files.length} articles\n`,
);
