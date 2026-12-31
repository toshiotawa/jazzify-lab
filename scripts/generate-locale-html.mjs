#!/usr/bin/env node
/**
 * Generate index-<locale>.html from templates/index.template.html and src/i18n/seo/<locale>.json.
 * Usage:
 *   node ./scripts/generate-locale-html.mjs           # generate all locales present in src/i18n/seo/
 *   node ./scripts/generate-locale-html.mjs --locale=de
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const localesSource = readFileSync(join(root, 'src', 'i18n', 'locales.ts'), 'utf8');
const template = readFileSync(join(root, 'templates', 'index.template.html'), 'utf8');

const parsePublishedLocales = (source) => {
  const match = source.match(/export const PUBLISHED_LOCALES:[^=]+=\s*\[([^\]]+)\]/);
  if (!match) throw new Error('Could not parse PUBLISHED_LOCALES');
  return [...match[1].matchAll(/'([^']+)'/g)].map((entry) => entry[1]);
};

const parseXDefaultLocale = (source) => {
  const match = source.match(/export const X_DEFAULT_LOCALE:\s*AppLocale\s*=\s*'([^']+)'/);
  if (!match) throw new Error('Could not parse X_DEFAULT_LOCALE');
  return match[1];
};

const parseLocaleConfigs = (source) => {
  const configs = new Map();
  const blockMatch = source.match(/export const LOCALE_CONFIGS:[^=]+=\s*\{([\s\S]*?)\n\};/);
  if (!blockMatch) throw new Error('Could not parse LOCALE_CONFIGS');
  const pattern = /code:\s*'([^']+)',[\s\S]*?bcp47:\s*'([^']+)',[\s\S]*?origin:\s*'([^']+)',[\s\S]*?ogLocale:\s*'([^']+)',[\s\S]*?fontPack:\s*'([^']+)'/g;
  for (const m of blockMatch[1].matchAll(pattern)) {
    configs.set(m[1], { code: m[1], bcp47: m[2], origin: m[3], ogLocale: m[4], fontPack: m[5] });
  }
  return configs;
};

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const fontPreloadsForPack = (fontPack) => {
  if (fontPack === 'ko' || fontPack === 'zh-hant') {
    const noto =
      fontPack === 'ko' ? 'noto-sans-kr-korean-400-normal.woff2' : 'noto-sans-tc-chinese-traditional-400-normal.woff2';
    return [
      '/fonts/lp/space-grotesk-latin-600-normal.woff2',
      '/fonts/lp/space-grotesk-latin-700-normal.woff2',
      `/fonts/lp/${noto}`,
    ];
  }
  if (fontPack === 'latin-ext') {
    return [
      '/fonts/lp/space-grotesk-latin-600-normal.woff2',
      '/fonts/lp/space-grotesk-latin-700-normal.woff2',
      '/fonts/lp/space-grotesk-latin-ext-600-normal.woff2',
      '/fonts/lp/space-grotesk-latin-ext-700-normal.woff2',
      '/fonts/lp/zen-kaku-gothic-new-latin-400-normal.woff2',
      '/fonts/lp/zen-kaku-gothic-new-latin-ext-400-normal.woff2',
    ];
  }
  return [
    '/fonts/lp/space-grotesk-latin-600-normal.woff2',
    '/fonts/lp/space-grotesk-latin-700-normal.woff2',
    '/fonts/lp/zen-kaku-gothic-new-latin-400-normal.woff2',
  ];
};

const fontFaceCssForPack = (fontPack) => {
  const blocks = [
    `    @font-face { font-family: 'Zen Kaku Gothic New'; font-style: normal; font-weight: 400; font-display: swap; src: url('/fonts/lp/zen-kaku-gothic-new-latin-400-normal.woff2') format('woff2'); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }`,
    `    @font-face { font-family: 'Zen Kaku Gothic New'; font-style: normal; font-weight: 700; font-display: swap; src: url('/fonts/lp/zen-kaku-gothic-new-latin-700-normal.woff2') format('woff2'); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }`,
  ];
  if (fontPack === 'ko') {
    blocks.push(
      `    @font-face { font-family: 'Noto Sans KR'; font-style: normal; font-weight: 400; font-display: swap; src: url('/fonts/lp/noto-sans-kr-korean-400-normal.woff2') format('woff2'); unicode-range: U+1100-11FF, U+3130-318F, U+A960-A97F, U+AC00-D7A3, U+D7B0-D7FF; }`,
    );
  }
  if (fontPack === 'zh-hant') {
    blocks.push(
      `    @font-face { font-family: 'Noto Sans TC'; font-style: normal; font-weight: 400; font-display: swap; src: url('/fonts/lp/noto-sans-tc-chinese-traditional-400-normal.woff2') format('woff2'); unicode-range: U+2E80-2EFF, U+3000-303F, U+31C0-31EF, U+3200-32FF, U+3400-4DBF, U+4E00-9FFF, U+F900-FAFF; }`,
    );
  }
  if (fontPack === 'latin-ext') {
    blocks.push(
      `    @font-face { font-family: 'Zen Kaku Gothic New'; font-style: normal; font-weight: 400; font-display: swap; src: url('/fonts/lp/zen-kaku-gothic-new-latin-ext-400-normal.woff2') format('woff2'); unicode-range: U+0100-02AF, U+0304, U+0308, U+0329, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20CF, U+2113, U+2C60-2C7F, U+A720-A7FF; }`,
      `    @font-face { font-family: 'Zen Kaku Gothic New'; font-style: normal; font-weight: 700; font-display: swap; src: url('/fonts/lp/zen-kaku-gothic-new-latin-ext-700-normal.woff2') format('woff2'); unicode-range: U+0100-02AF, U+0304, U+0308, U+0329, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20CF, U+2113, U+2C60-2C7F, U+A720-A7FF; }`,
      `    @font-face { font-family: 'Space Grotesk'; font-style: normal; font-weight: 600; font-display: swap; src: url('/fonts/lp/space-grotesk-latin-ext-600-normal.woff2') format('woff2'); unicode-range: U+0100-02AF, U+0304, U+0308, U+0329, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20CF, U+2113, U+2C60-2C7F, U+A720-A7FF; }`,
      `    @font-face { font-family: 'Space Grotesk'; font-style: normal; font-weight: 700; font-display: swap; src: url('/fonts/lp/space-grotesk-latin-ext-700-normal.woff2') format('woff2'); unicode-range: U+0100-02AF, U+0304, U+0308, U+0329, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20CF, U+2113, U+2C60-2C7F, U+A720-A7FF; }`,
    );
  }
  return blocks.join('\n');
};

const publishedLocales = parsePublishedLocales(localesSource);
const xDefaultLocale = parseXDefaultLocale(localesSource);
const configs = parseLocaleConfigs(localesSource);
const xDefaultConfig = configs.get(xDefaultLocale);
if (!xDefaultConfig) throw new Error(`Missing config for x-default locale: ${xDefaultLocale}`);

const seoDir = join(root, 'src', 'i18n', 'seo');
if (!existsSync(seoDir)) {
  process.stdout.write('No src/i18n/seo directory found.\n');
  process.exit(0);
}

const localeArg = process.argv.find((arg) => arg.startsWith('--locale='));
const targetLocales = localeArg
  ? [localeArg.slice('--locale='.length)]
  : readdirSync(seoDir).filter((name) => name.endsWith('.json')).map((name) => name.replace(/\.json$/, '')).sort();

for (const locale of targetLocales) {
  const seoPath = join(seoDir, `${locale}.json`);
  if (!existsSync(seoPath)) {
    throw new Error(`Missing SEO JSON: ${seoPath}`);
  }
  const config = configs.get(locale);
  if (!config) {
    throw new Error(`Unknown locale in LOCALE_CONFIGS: ${locale}`);
  }
  const seo = JSON.parse(readFileSync(seoPath, 'utf8'));

  const hreflangLocales = publishedLocales.includes(locale)
    ? publishedLocales
    : [...publishedLocales, locale];
  const hreflangLinks = [
    ...hreflangLocales.map((alt) => `  <link rel="alternate" hreflang="${alt}" href="${configs.get(alt).origin}/" />`),
    `  <link rel="alternate" hreflang="x-default" href="${xDefaultConfig.origin}/" />`,
  ].join('\n');

  const ogAlternates = hreflangLocales
    .filter((alt) => alt !== locale)
    .map((alt) => `  <meta property="og:locale:alternate" content="${configs.get(alt).ogLocale}" data-rh="true" />`)
    .join('\n');

  const webAppJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Jazzify',
    alternateName: 'Jazz Learning Game',
    url: `${config.origin}/`,
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Web',
    inLanguage: config.bcp47,
    description: seo.description,
  }, null, 2);

  const faqJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    inLanguage: config.bcp47,
    mainEntity: seo.faqs.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  }, null, 2);

  const shellFaqHtml = seo.faqs
    .map((item) => `            <dt>${escapeHtml(item.question)}</dt><dd>${escapeHtml(item.answer)}</dd>`)
    .join('\n');

  const replacements = {
    '{{LANG}}': config.bcp47,
    '{{TITLE}}': escapeHtml(seo.title),
    '{{DESCRIPTION}}': escapeHtml(seo.description),
    '{{KEYWORDS}}': escapeHtml(seo.keywords),
    '{{ORIGIN}}': config.origin,
    '{{HREFLANG_LINKS}}': hreflangLinks,
    '{{OG_LOCALE}}': config.ogLocale,
    '{{OG_LOCALE_ALTERNATES}}': ogAlternates,
    '{{OG_IMAGE}}': escapeHtml(seo.ogImage),
    '{{OG_TITLE}}': escapeHtml(seo.ogTitle),
    '{{OG_DESCRIPTION}}': escapeHtml(seo.ogDescription),
    '{{OG_IMAGE_ALT}}': escapeHtml(seo.ogImageAlt),
    '{{JSON_LD_WEB_APP}}': webAppJsonLd,
    '{{JSON_LD_FAQ}}': faqJsonLd,
    '{{LP_FONT_PRELOADS}}': JSON.stringify(fontPreloadsForPack(config.fontPack)),
    '{{FONT_FACE_CSS}}': fontFaceCssForPack(config.fontPack),
    '{{NOSCRIPT_TEXT}}': escapeHtml(seo.noscript),
    '{{SHELL_H1}}': escapeHtml(seo.shell.h1),
    '{{SHELL_SUB}}': escapeHtml(seo.shell.sub),
    '{{SHELL_SIGNUP}}': escapeHtml(seo.shell.signup),
    '{{SHELL_HERO_ALT}}': escapeHtml(seo.shell.heroAlt),
    '{{AFFILIATE}}': locale === 'en' ? readFileSync(join(root, 'templates', 'en-affiliate.html'), 'utf8') : '',
    '{{STORE}}': escapeHtml(seo.shell.appStoreLabel),
    '{{SLUG}}': locale.toLowerCase().replace('-', '_'),
    '{{LOGIN}}': escapeHtml(seo.shell.login),
    '{{VARIATIONS}}': escapeHtml(seo.shell.variants.replace('{n}', (333 * 12).toLocaleString(config.bcp47))),
    '{{BREAKDOWN}}': escapeHtml(seo.shell.breakdown),
    '{{SHELL_LIBRARY_HTML}}': locale === 'ja' ? '' : `        <p>${escapeHtml(seo.shell.categories)}</p>
        <ul>
          <li>Major 7th</li><li>II-V-I</li><li>Tonic Major</li><li>Minor II-V-I</li>
          <li>Minor 7th (Dorian)</li><li>Im6</li><li>m7(b5)</li><li>V7(alt)</li>
          <li>V7(mixo)</li><li>7(H/W Dim)</li><li>Short II-V-I</li><li>IV - IVm - I</li>
          <li>1625 (4 bars)</li><li>2536 (4 bars)</li>
          <li>V7 to major (2 beats)</li><li>V7 to minor (2 beats)</li>
          <li>V7 to major (1 bar)</li><li>V7 to minor (1 bar)</li>
          <li>2536 (H/W Dim, 4 bars)</li><li>II-V (H/W Dim)</li>
        </ul>`,
    '{{SHELL_FAQ_HEADING}}': escapeHtml(seo.shell.faqHeading),
    '{{SHELL_FAQ_HTML}}': shellFaqHtml,
    '{{SHELL_FOOTER_ARIA}}': escapeHtml(seo.shell.footerAria),
    '{{SHELL_BLOG}}': escapeHtml(seo.shell.blog),
    '{{SHELL_IOS_MIDI}}': escapeHtml(seo.shell.iosMidi),
    '{{SHELL_MIDI_CHOICE}}': escapeHtml(seo.shell.midiChoice),
    '{{SHELL_CONTACT}}': escapeHtml(seo.shell.contact),
    '{{SHELL_TERMS}}': escapeHtml(seo.shell.terms),
    '{{SHELL_PRIVACY}}': escapeHtml(seo.shell.privacy),
    '{{SHELL_LEGAL}}': escapeHtml(seo.shell.legal),
  };

  let output = template;
  for (const [token, value] of Object.entries(replacements)) {
    output = output.split(token).join(value);
  }

  const outFile = locale === 'ja' ? 'index.html' : `index-${locale.toLowerCase()}.html`;
  writeFileSync(join(root, outFile), output, 'utf8');
  process.stdout.write(`Generated ${outFile} (${config.origin}/, fontPack=${config.fontPack})\n`);
}
