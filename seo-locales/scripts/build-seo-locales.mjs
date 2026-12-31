#!/usr/bin/env node
/**
 * Builds path-based localized SEO landing pages and flagship blog articles
 * into `dist/<pathSlug>/` for serving under `https://en.jazzify.jp/<pathSlug>/`.
 *
 * Usage:
 *   node seo-locales/scripts/build-seo-locales.mjs
 *   node seo-locales/scripts/build-seo-locales.mjs --tier=1
 *   node seo-locales/scripts/build-seo-locales.mjs --locale=nl
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CORE_SUBDOMAIN_LOCALES,
  PATH_LOCALES,
  SITE_ORIGIN,
  TARGET_BLOG_SLUGS,
} from '../registry.mjs';
import { renderBlogArticleHtml } from '../templates/renderBlogArticle.mjs';
import { renderBlogIndexHtml } from '../templates/renderBlogIndex.mjs';
import { renderLandingHtml } from '../templates/renderLanding.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SEO_ROOT = resolve(__dirname, '..');
const REPO_ROOT = resolve(SEO_ROOT, '..');
const DATA_DIR = resolve(SEO_ROOT, 'data');
const DIST_DIR = resolve(REPO_ROOT, 'dist');
const CSS_SRC = resolve(SEO_ROOT, 'templates/styles.css');
const CSS_HREF = '/seo-locales/styles.css';
const BANNER_COPY_SRC = resolve(REPO_ROOT, 'src/i18n/lpLocaleSuggestionCopy.json');
const BANNER_SCRIPT_HREF = '/seo-locales/locale-banner.js';

function buildLocaleBannerScript(suggestionCopy) {
  const serialized = JSON.stringify(suggestionCopy).replaceAll('<', '\\u003c');
  return `(function () {
  var script = document.currentScript;
  if (!script) return;
  var current = script.getAttribute('data-current-locale') || '';
  if (!current) return;
  var ua = (navigator.userAgent || '').toLowerCase();
  if (/googlebot|bingbot|slurp|duckduckbot|baiduspider|yandexbot|applebot|facebookexternalhit|twitterbot|linkedinbot|embedly|outbrain|pinterest|slackbot|whatsapp|telegrambot|ia_archiver|semrushbot|ahrefsbot|mj12bot|dotbot|petalbot|bytespider/.test(ua)) return;
  try {
    if (window.localStorage && window.localStorage.getItem('lp_locale_banner_dismissed') === '1') return;
  } catch (_) {}
  if (document.cookie && document.cookie.split(';').some(function (part) {
    var trimmed = part.trim();
    if (trimmed.indexOf('jazzify_lp_locale_manual=') !== 0) return false;
    var val = trimmed.slice('jazzify_lp_locale_manual='.length);
    return val.length > 0 && val !== '0';
  })) return;
  var params = new URLSearchParams(window.location.search || '');
  if (params.has('lang')) return;

  var COPY = ${serialized};
  var CORE_PREFIXES = ['ja', 'en', 'de', 'fr', 'ko', 'it', 'es'];
  var PATH_PREFIXES = ['nl', 'sv', 'pl', 'da', 'nb', 'fi', 'cs', 'hu', 'ro', 'el', 'tr', 'uk', 'id', 'th', 'vi', 'ms', 'sk', 'hr', 'bg', 'sr', 'sl', 'lt', 'lv', 'et', 'hi', 'tl', 'ar', 'he'];
  var ZH_HANT = { 'zh-hant': 1, 'zh-tw': 1, 'zh-hk': 1, 'zh-mo': 1 };
  var ZH_HANS = { 'zh': 1, 'zh-cn': 1, 'zh-sg': 1, 'zh-hans': 1 };

  function matchPrefix(tag, prefix) {
    return tag === prefix || tag.indexOf(prefix + '-') === 0;
  }

  function resolveTarget(langs) {
    for (var i = 0; i < langs.length; i++) {
      var raw = langs[i];
      if (!raw) continue;
      var tag = String(raw).trim().toLowerCase().replace(/_/g, '-');
      if (!tag) continue;
      if (ZH_HANT[tag] || tag.indexOf('zh-hant-') === 0 || tag.indexOf('zh-tw-') === 0 || tag.indexOf('zh-hk-') === 0 || tag.indexOf('zh-mo-') === 0) return 'zh-Hant';
      for (var c = 0; c < CORE_PREFIXES.length; c++) {
        if (matchPrefix(tag, CORE_PREFIXES[c])) return CORE_PREFIXES[c];
      }
      if (ZH_HANS[tag] || tag.indexOf('zh-cn-') === 0 || tag.indexOf('zh-sg-') === 0 || tag.indexOf('zh-hans-') === 0) return 'zh-CN';
      if (matchPrefix(tag, 'pt-br')) return 'pt-BR';
      if (matchPrefix(tag, 'pt-pt') || matchPrefix(tag, 'pt')) return 'pt-PT';
      if (matchPrefix(tag, 'no') || matchPrefix(tag, 'nb') || matchPrefix(tag, 'nn')) return 'nb';
      if (matchPrefix(tag, 'fil') || matchPrefix(tag, 'tl')) return 'tl';
      if (matchPrefix(tag, 'iw')) return 'he';
      for (var p = 0; p < PATH_PREFIXES.length; p++) {
        if (matchPrefix(tag, PATH_PREFIXES[p])) return PATH_PREFIXES[p];
      }
    }
    return 'en';
  }

  var langs = Array.isArray(navigator.languages) && navigator.languages.length > 0
    ? navigator.languages
    : (navigator.language ? [navigator.language] : []);
  var targetKey = resolveTarget(langs);
  if (targetKey === current) return;
  var entry = Object.prototype.hasOwnProperty.call(COPY, targetKey) ? COPY[targetKey] : null;
  if (!entry) return;

  var style = document.createElement('style');
  style.textContent = '.locale-modal{margin:auto;width:min(22rem,calc(100vw - 2rem));border:1px solid rgba(255,255,255,.15);border-radius:1rem;background:#101c31;color:#fff;padding:1.25rem;box-shadow:0 20px 50px rgba(0,0,0,.45)}.locale-modal::backdrop{background:rgba(0,0,0,.6)}.locale-modal__row{display:flex;align-items:flex-start;justify-content:space-between;gap:.75rem}.locale-modal__link{min-width:0;color:#fff;text-decoration:none;line-height:1.4}.locale-modal__message{font-weight:700;text-decoration:underline;text-underline-offset:.16em}.locale-modal__host{margin-left:.35rem;color:#cbd5e1;font-size:.875rem}.locale-modal__close{flex-shrink:0;width:2rem;height:2rem;border:0;border-radius:999px;background:transparent;color:#cbd5e1;font-size:1.25rem;line-height:1;cursor:pointer}.locale-modal__close:hover{background:rgba(255,255,255,.1);color:#fff}';
  document.head.appendChild(style);

  var dialog = document.createElement('dialog');
  dialog.className = 'locale-modal';
  dialog.setAttribute('aria-labelledby', 'locale-modal-title');

  var row = document.createElement('div');
  row.className = 'locale-modal__row';

  var link = document.createElement('a');
  link.id = 'locale-modal-title';
  link.className = 'locale-modal__link';
  link.href = entry.url;
  link.setAttribute('hreflang', entry.lang);
  link.setAttribute('lang', entry.lang);
  link.setAttribute('dir', entry.dir === 'rtl' ? 'rtl' : 'ltr');
  link.addEventListener('click', function () {
    var host = (window.location.hostname || '').trim().toLowerCase();
    var domainAttr = host.endsWith('.jazzify.jp') || host === 'jazzify.jp' ? '; Domain=.jazzify.jp' : '';
    document.cookie = 'jazzify_lp_locale_manual=1; Max-Age=31536000; Path=/' + domainAttr + '; SameSite=Lax';
  });

  var msg = document.createElement('strong');
  msg.className = 'locale-modal__message';
  msg.textContent = entry.message;

  var hostLabel = document.createElement('span');
  hostLabel.className = 'locale-modal__host';
  hostLabel.setAttribute('dir', 'ltr');
  hostLabel.textContent = '(' + entry.label + ')';

  link.appendChild(msg);
  link.appendChild(hostLabel);

  var closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'locale-modal__close';
  closeBtn.setAttribute('aria-label', entry.dismissLabel);
  closeBtn.innerHTML = '<span aria-hidden="true">×</span>';

  var dismiss = function () {
    try {
      if (window.localStorage) window.localStorage.setItem('lp_locale_banner_dismissed', '1');
    } catch (_) {}
    if (dialog.open) dialog.close();
    dialog.remove();
  };
  closeBtn.addEventListener('click', dismiss);
  dialog.addEventListener('cancel', function (event) {
    event.preventDefault();
    dismiss();
  });
  dialog.addEventListener('click', function (event) {
    if (event.target === dialog) dismiss();
  });

  row.appendChild(link);
  row.appendChild(closeBtn);
  dialog.appendChild(row);
  document.body.appendChild(dialog);
  if (typeof dialog.showModal === 'function') dialog.showModal();
})();
`;
}

function parseArgs(argv) {
  const opts = { tier: null, locale: null };
  for (const arg of argv) {
    if (arg.startsWith('--tier=')) opts.tier = Number(arg.slice('--tier='.length));
    if (arg.startsWith('--locale=')) opts.locale = arg.slice('--locale='.length).toLowerCase();
  }
  return opts;
}

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

function ensureDir(dirPath) {
  mkdirSync(dirPath, { recursive: true });
}

function getAvailableLocales() {
  return PATH_LOCALES.filter((loc) =>
    existsSync(resolve(DATA_DIR, loc.pathSlug, 'landing.json')),
  );
}

function buildLandingAlternates(availableLocales) {
  const alts = CORE_SUBDOMAIN_LOCALES.map((core) => ({
    hreflang: core.bcp47,
    href: `${core.origin}/`,
  }));
  for (const loc of availableLocales) {
    alts.push({
      hreflang: loc.bcp47,
      href: `${SITE_ORIGIN}/${loc.pathSlug}/`,
    });
  }
  alts.push({ hreflang: 'x-default', href: `${SITE_ORIGIN}/` });
  return alts;
}

function buildBlogAlternates(availableLocales, subPath) {
  const normalized = subPath.startsWith('/') ? subPath : `/${subPath}`;
  const alts = CORE_SUBDOMAIN_LOCALES.map((core) => ({
    hreflang: core.bcp47,
    href: `${core.origin}/blog${normalized}`,
  }));
  for (const loc of availableLocales) {
    alts.push({
      hreflang: loc.bcp47,
      href: `${SITE_ORIGIN}/${loc.pathSlug}/blog${normalized}`,
    });
  }
  alts.push({ hreflang: 'x-default', href: `${SITE_ORIGIN}/blog${normalized}` });
  return alts;
}

function buildSitemapXml(urls) {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((u) => `  <url><loc>${u}</loc></url>`),
    '</urlset>',
    '',
  ];
  return lines.join('\n');
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const availableLocales = getAvailableLocales();

  let targetLocales = availableLocales;
  if (opts.tier) {
    targetLocales = targetLocales.filter((loc) => loc.tier === opts.tier);
  }
  if (opts.locale) {
    targetLocales = targetLocales.filter(
      (loc) => loc.pathSlug === opts.locale || loc.code.toLowerCase() === opts.locale,
    );
  }

  if (targetLocales.length === 0) {
    console.warn('[seo-locales] No matching localized datasets found to build.');
    return;
  }

  ensureDir(resolve(DIST_DIR, 'seo-locales'));
  copyFileSync(CSS_SRC, resolve(DIST_DIR, 'seo-locales/styles.css'));
  const suggestionCopy = readJson(BANNER_COPY_SRC);
  writeFileSync(
    resolve(DIST_DIR, 'seo-locales/locale-banner.js'),
    buildLocaleBannerScript(suggestionCopy),
    'utf8',
  );

  const landingAlternates = buildLandingAlternates(availableLocales);
  const blogIndexAlternates = buildBlogAlternates(availableLocales, '/');
  const sitemapUrls = [];
  let pageCount = 0;

  for (const localeMeta of targetLocales) {
    const locDir = resolve(DATA_DIR, localeMeta.pathSlug);
    const landingData = readJson(resolve(locDir, 'landing.json'));

    const posts = [];
    for (const slug of TARGET_BLOG_SLUGS) {
      const postPath = resolve(locDir, 'blog', `${slug}.json`);
      if (existsSync(postPath)) {
        posts.push(readJson(postPath));
      }
    }

    // 1. Landing page: dist/<pathSlug>/index.html
    const lpOutDir = resolve(DIST_DIR, localeMeta.pathSlug);
    ensureDir(lpOutDir);
    const lpHtml = renderLandingHtml({
      localeMeta,
      data: landingData,
      alternates: landingAlternates,
      blogPosts: posts,
      cssHref: CSS_HREF,
      bannerScriptHref: BANNER_SCRIPT_HREF,
    });
    writeFileSync(resolve(lpOutDir, 'index.html'), lpHtml, 'utf8');
    sitemapUrls.push(`${SITE_ORIGIN}/${localeMeta.pathSlug}/`);
    pageCount += 1;

    // 2. Blog index: dist/<pathSlug>/blog/index.html
    const blogOutDir = resolve(lpOutDir, 'blog');
    ensureDir(blogOutDir);
    const blogIndexHtml = renderBlogIndexHtml({
      localeMeta,
      landingData,
      posts,
      alternates: blogIndexAlternates,
      cssHref: CSS_HREF,
      bannerScriptHref: BANNER_SCRIPT_HREF,
    });
    writeFileSync(resolve(blogOutDir, 'index.html'), blogIndexHtml, 'utf8');
    sitemapUrls.push(`${SITE_ORIGIN}/${localeMeta.pathSlug}/blog/`);
    pageCount += 1;

    // 3. Flagship blog articles: dist/<pathSlug>/blog/<slug>/index.html
    for (const post of posts) {
      const articleOutDir = resolve(blogOutDir, post.slug);
      ensureDir(articleOutDir);
      const relatedPosts = posts.filter((candidate) => candidate.slug !== post.slug).slice(0, 4);
      const articleAlternates = buildBlogAlternates(availableLocales, `/${post.slug}/`);
      const articleHtml = renderBlogArticleHtml({
        localeMeta,
        landingData,
        post,
        relatedPosts,
        alternates: articleAlternates,
        cssHref: CSS_HREF,
        bannerScriptHref: BANNER_SCRIPT_HREF,
      });
      writeFileSync(resolve(articleOutDir, 'index.html'), articleHtml, 'utf8');
      sitemapUrls.push(`${SITE_ORIGIN}/${localeMeta.pathSlug}/blog/${post.slug}/`);
      pageCount += 1;
    }
  }

  writeFileSync(resolve(DIST_DIR, 'seo-locales-sitemap.xml'), buildSitemapXml(sitemapUrls), 'utf8');
  console.log(
    `[seo-locales] Built ${pageCount} pages across ${targetLocales.length} locale(s) into dist/.`,
  );
}

main();
