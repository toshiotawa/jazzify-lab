#!/usr/bin/env node
/**
 * CI / local guardrail for Jazzify multilingual resources:
 * 1. Catalog key parity across src/i18n/catalogs/<locale>/<namespace>.json
 * 2. {{placeholder}} consistency across locales
 * 3. Mutual hreflang + x-default integrity across index*.html and public/sitemap.xml
 * 4. Ensure non-Japanese LP HTML does not preload Japanese-only font subsets
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const localesSource = readFileSync(join(root, 'src', 'i18n', 'locales.ts'), 'utf8');

const parsePublishedLocales = (source) => {
  const match = source.match(/export const PUBLISHED_LOCALES:[^=]+=\s*\[([^\]]+)\]/);
  if (!match) throw new Error('Could not parse PUBLISHED_LOCALES from src/i18n/locales.ts');
  return [...match[1].matchAll(/'([^']+)'/g)].map((entry) => entry[1]);
};

const parseXDefaultLocale = (source) => {
  const match = source.match(/export const X_DEFAULT_LOCALE:\s*AppLocale\s*=\s*'([^']+)'/);
  if (!match) throw new Error('Could not parse X_DEFAULT_LOCALE from src/i18n/locales.ts');
  return match[1];
};

const parseLocaleOrigins = (source) => {
  const origins = new Map();
  const blockMatch = source.match(/export const LOCALE_CONFIGS:[^=]+=\s*\{([\s\S]*?)\n\};/);
  if (!blockMatch) throw new Error('Could not parse LOCALE_CONFIGS from src/i18n/locales.ts');
  for (const entry of blockMatch[1].matchAll(/code:\s*'([^']+)',[\s\S]*?origin:\s*'([^']+)'/g)) {
    origins.set(entry[1], entry[2]);
  }
  return origins;
};

const extractPlaceholders = (text) =>
  [...new Set([...text.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)].map((match) => match[1]))].sort();

const errors = [];
const warnings = [];

const catalogsDir = join(root, 'src', 'i18n', 'catalogs');
const enDir = join(catalogsDir, 'en');
const localeDirs = existsSync(catalogsDir)
  ? readdirSync(catalogsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()
  : [];

if (!existsSync(enDir)) {
  errors.push('Missing base catalog directory: src/i18n/catalogs/en');
} else {
  const enFiles = readdirSync(enDir).filter((name) => name.endsWith('.json')).sort();
  for (const file of enFiles) {
    const enJson = JSON.parse(readFileSync(join(enDir, file), 'utf8'));
    const enKeys = Object.keys(enJson).sort();

    for (const locale of localeDirs) {
      if (locale === 'en') continue;
      const targetPath = join(catalogsDir, locale, file);
      if (!existsSync(targetPath)) {
        errors.push(`Missing catalog file: src/i18n/catalogs/${locale}/${file}`);
        continue;
      }
      const targetJson = JSON.parse(readFileSync(targetPath, 'utf8'));
      const targetKeys = Object.keys(targetJson).sort();

      for (const key of enKeys) {
        if (!Object.prototype.hasOwnProperty.call(targetJson, key)) {
          errors.push(`[${locale}/${file}] Missing key: ${key}`);
          continue;
        }
        const enValue = String(enJson[key]);
        const targetValue = String(targetJson[key]);
        const expectedVars = extractPlaceholders(enValue);
        const actualVars = extractPlaceholders(targetValue);
        if (expectedVars.join(',') !== actualVars.join(',')) {
          errors.push(
            `[${locale}/${file}] Placeholder mismatch for "${key}": expected [${expectedVars.join(', ')}], got [${actualVars.join(', ')}]`,
          );
        }
        if (locale === 'de' && /\b(H-Moll|Hm7b5|Hmaj7)\b/.test(targetValue)) {
          warnings.push(`[${locale}/${file}] Possible German H-notation in "${key}"`);
        }
        if ((locale === 'fr' || locale === 'it' || locale === 'es') && /\b(Do majeur|Do maggiore|Si bémol)\b/i.test(targetValue)) {
          warnings.push(`[${locale}/${file}] Possible solfège chord notation in "${key}"`);
        }
        if ((locale === 'de' || locale === 'fr') && enValue.length <= 24 && targetValue.length > enValue.length * 1.8 + 4) {
          warnings.push(`[${locale}/${file}] Short label expanded significantly in "${key}" (${enValue.length} -> ${targetValue.length} chars)`);
        }
      }
      for (const key of targetKeys) {
        if (!Object.prototype.hasOwnProperty.call(enJson, key)) {
          errors.push(`[${locale}/${file}] Extra key not in en: ${key}`);
        }
      }
    }
  }
}

const publishedLocales = parsePublishedLocales(localesSource);
const xDefaultLocale = parseXDefaultLocale(localesSource);
const origins = parseLocaleOrigins(localesSource);
const xDefaultOrigin = origins.get(xDefaultLocale);

if (!xDefaultOrigin) {
  errors.push(`Missing origin for X_DEFAULT_LOCALE (${xDefaultLocale})`);
} else {
  for (const locale of publishedLocales) {
    const fileName = locale === 'ja' ? 'index.html' : `index-${locale.toLowerCase()}.html`;
    const filePath = join(root, fileName);
    if (!existsSync(filePath)) {
      errors.push(`Missing HTML entry file for published locale "${locale}": ${fileName}`);
      continue;
    }
    const html = readFileSync(filePath, 'utf8');
    const expectedOrigin = origins.get(locale);
    if (!html.includes(`<link rel="canonical" href="${expectedOrigin}/" />`)) {
      errors.push(`[${fileName}] Missing or mismatched canonical: expected ${expectedOrigin}/`);
    }
    for (const altLocale of publishedLocales) {
      const altOrigin = origins.get(altLocale);
      const expectedTag = `<link rel="alternate" hreflang="${altLocale}" href="${altOrigin}/" />`;
      if (!html.includes(expectedTag)) {
        errors.push(`[${fileName}] Missing hreflang tag: ${expectedTag}`);
      }
    }
    const expectedXDefault = `<link rel="alternate" hreflang="x-default" href="${xDefaultOrigin}/" />`;
    if (!html.includes(expectedXDefault)) {
      errors.push(`[${fileName}] Missing x-default hreflang tag: ${expectedXDefault}`);
    }
    const lpFontsMatch = html.match(/var lpFonts = \[([\s\S]*?)\];/);
    if (locale !== 'ja' && lpFontsMatch && lpFontsMatch[1].includes('zen-kaku-gothic-new-japanese-')) {
      warnings.push(`[${fileName}] Preloads Japanese font subset on non-Japanese LP`);
    }
  }

  for (const stagedLocale of ['de', 'fr', 'ko', 'zh-Hant', 'it', 'es']) {
    if (publishedLocales.includes(stagedLocale)) continue;
    const stagedFile = `index-${stagedLocale.toLowerCase()}.html`;
    const stagedPath = join(root, stagedFile);
    if (!existsSync(stagedPath)) continue;
    const stagedHtml = readFileSync(stagedPath, 'utf8');
    const stagedOrigin = origins.get(stagedLocale);
    if (stagedOrigin && !stagedHtml.includes(`<link rel="canonical" href="${stagedOrigin}/" />`)) {
      errors.push(`[${stagedFile}] Missing canonical: ${stagedOrigin}/`);
    }
    if (!stagedHtml.includes(`<link rel="alternate" hreflang="x-default" href="${xDefaultOrigin}/" />`)) {
      errors.push(`[${stagedFile}] Missing x-default hreflang: ${xDefaultOrigin}/`);
    }
    const stagedFontsMatch = stagedHtml.match(/var lpFonts = \[([\s\S]*?)\];/);
    if (['de', 'fr', 'it', 'es'].includes(stagedLocale) && (!stagedFontsMatch || !stagedFontsMatch[1].includes('latin-ext'))) {
      warnings.push(`[${stagedFile}] Missing latin-ext font preload`);
    }
    if (stagedLocale === 'ko' && (!stagedFontsMatch || !stagedFontsMatch[1].includes('noto-sans-kr'))) {
      warnings.push(`[${stagedFile}] Missing noto-sans-kr font preload`);
    }
    if (stagedLocale === 'zh-Hant' && (!stagedFontsMatch || !stagedFontsMatch[1].includes('noto-sans-tc'))) {
      warnings.push(`[${stagedFile}] Missing noto-sans-tc font preload`);
    }
  }

  const sitemapPath = join(root, 'public', 'sitemap.xml');
  if (!existsSync(sitemapPath)) {
    errors.push('Missing public/sitemap.xml');
  } else {
    const sitemap = readFileSync(sitemapPath, 'utf8');
    for (const locale of publishedLocales) {
      const origin = origins.get(locale);
      if (!sitemap.includes(`<loc>${origin}/</loc>`)) {
        errors.push(`[public/sitemap.xml] Missing root <loc> for ${locale}: ${origin}/`);
      }
      if (!sitemap.includes(`hreflang="${locale}" href="${origin}/"`)) {
        errors.push(`[public/sitemap.xml] Missing hreflang for ${locale}`);
      }
    }
    if (!sitemap.includes(`hreflang="x-default" href="${xDefaultOrigin}/"`)) {
      errors.push(`[public/sitemap.xml] x-default does not point to ${xDefaultOrigin}/`);
    }
  }
}

for (const warning of warnings) {
  process.stderr.write(`WARN: ${warning}\n`);
}
if (errors.length > 0) {
  for (const error of errors) {
    process.stderr.write(`ERROR: ${error}\n`);
  }
  process.exit(1);
}

process.stdout.write(
  `i18n verification passed (${localeDirs.length} catalog locale(s), ${publishedLocales.length} published locale(s), x-default=${xDefaultOrigin}).\n`,
);

// 5. Translation-leak guard: fail only on ja/en branches, hardcoded JSX text, or
//    English-identical catalog values that are NOT in scripts/i18n-leak-baseline.json.
//    Full report: npm run audit:i18n
{
  const leakCheck = spawnSync(process.execPath, [join(root, 'scripts', 'audit-i18n-leaks.mjs'), '--check-baseline'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (leakCheck.status !== 0) {
    if (leakCheck.stdout) process.stdout.write(leakCheck.stdout);
    if (leakCheck.stderr) process.stderr.write(leakCheck.stderr);
    process.stderr.write('ERROR: i18n leak baseline check failed.\n');
    process.exit(1);
  }
}
