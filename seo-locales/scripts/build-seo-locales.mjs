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
