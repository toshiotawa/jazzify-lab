#!/usr/bin/env node
/**
 * Generate public/sitemap.xml from PUBLISHED_LOCALES and X_DEFAULT_LOCALE in src/i18n/locales.ts.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const localesSource = readFileSync(join(root, 'src', 'i18n', 'locales.ts'), 'utf8');

const parsePublishedLocales = (source) => {
  const match = source.match(/export const PUBLISHED_LOCALES:[^=]+=\s*\[([^\]]+)\]/);
  if (!match) {
    throw new Error('Could not parse PUBLISHED_LOCALES from src/i18n/locales.ts');
  }
  return [...match[1].matchAll(/'([^']+)'/g)].map((entry) => entry[1]);
};

const parseXDefaultLocale = (source) => {
  const match = source.match(/export const X_DEFAULT_LOCALE:\s*AppLocale\s*=\s*'([^']+)'/);
  if (!match) {
    throw new Error('Could not parse X_DEFAULT_LOCALE from src/i18n/locales.ts');
  }
  return match[1];
};

const parseLocaleOrigins = (source) => {
  const origins = new Map();
  const blockMatch = source.match(/export const LOCALE_CONFIGS:[^=]+=\s*\{([\s\S]*?)\n\};/);
  if (!blockMatch) {
    throw new Error('Could not parse LOCALE_CONFIGS from src/i18n/locales.ts');
  }
  for (const entry of blockMatch[1].matchAll(/code:\s*'([^']+)',[\s\S]*?origin:\s*'([^']+)'/g)) {
    origins.set(entry[1], entry[2]);
  }
  return origins;
};

const PUBLIC_ROUTES = [
  { path: '/', changefreq: 'weekly', priority: '1.0' },
  { path: '/signup', changefreq: 'monthly', priority: '0.9' },
  { path: '/help/ios-midi', changefreq: 'monthly', priority: '0.7' },
  { path: '/help/midi-keyboard-choice', changefreq: 'monthly', priority: '0.7' },
  { path: '/contact', changefreq: 'monthly', priority: '0.6' },
  { path: '/terms', changefreq: 'yearly', priority: '0.5' },
  { path: '/privacy', changefreq: 'yearly', priority: '0.5' },
  { path: '/legal/tokushoho', changefreq: 'yearly', priority: '0.4' },
];

const publishedLocales = parsePublishedLocales(localesSource);
const xDefaultLocale = parseXDefaultLocale(localesSource);
const origins = parseLocaleOrigins(localesSource);
const xDefaultOrigin = origins.get(xDefaultLocale);
if (!xDefaultOrigin) {
  throw new Error(`Missing origin for X_DEFAULT_LOCALE (${xDefaultLocale})`);
}

const lines = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
  '        xmlns:xhtml="http://www.w3.org/1999/xhtml">',
];

for (const route of PUBLIC_ROUTES) {
  for (const locale of publishedLocales) {
    const origin = origins.get(locale);
    if (!origin) {
      throw new Error(`Missing origin for published locale: ${locale}`);
    }
    lines.push('  <url>');
    lines.push(`    <loc>${origin}${route.path}</loc>`);
    for (const altLocale of publishedLocales) {
      const altOrigin = origins.get(altLocale);
      lines.push(`    <xhtml:link rel="alternate" hreflang="${altLocale}" href="${altOrigin}${route.path}"/>`);
    }
    lines.push(`    <xhtml:link rel="alternate" hreflang="x-default" href="${xDefaultOrigin}${route.path}"/>`);
    lines.push(`    <changefreq>${route.changefreq}</changefreq>`);
    lines.push(`    <priority>${route.priority}</priority>`);
    lines.push('  </url>');
  }
}

lines.push('</urlset>');

const outPath = join(root, 'public', 'sitemap.xml');
writeFileSync(outPath, `${lines.join('\n')}\n`, 'utf8');
process.stdout.write(
  `Generated public/sitemap.xml for ${publishedLocales.join(', ')} (x-default: ${xDefaultOrigin})\n`,
);
