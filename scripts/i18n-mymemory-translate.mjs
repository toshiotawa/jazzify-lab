#!/usr/bin/env node
/**
 * Translate text (en|ko, fr|ko, de|ko, …). MyMemory first, Google Translate (gtx) fallback. Disk cache.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cachePath = join(root, '.cache', 'i18n-translate-cache.json');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const loadCache = () => {
  if (!existsSync(cachePath)) return {};
  try {
    return JSON.parse(readFileSync(cachePath, 'utf8'));
  } catch {
    return {};
  }
};

const saveCache = (cache) => {
  mkdirSync(dirname(cachePath), { recursive: true });
  writeFileSync(cachePath, `${JSON.stringify(cache, null, 2)}\n`, 'utf8');
};

const cache = loadCache();
let lastRequestAt = 0;
let myMemoryDisabled = process.env.I18N_TRANSLATE_GOOGLE_ONLY === '1';

const shouldSkipSegment = (text) => {
  const t = text.trim();
  if (!t) return true;
  if (/^https?:\/\//.test(t)) return true;
  if (/^[A-Za-z0-9_$./:@?&=#%-]+$/.test(t) && !/[가-힣]/.test(t) && t.length < 80) return true;
  if (/^(Chord Run|Survival|Battle|Premium|MIDI|Jazzify|Discord|USB|Type-|LOOPBACK|Phrase Defense|Code Run|II-V-I|Cmaj7|App Store|Stripe|Lemon Squeezy|Free|USD|JPY)$/i.test(t)) return true;
  return false;
};

const googleLang = (code) => {
  if (code === 'zh-TW') return 'zh-TW';
  if (code === 'zh-Hant') return 'zh-TW';
  if (code === 'zh-Hans') return 'zh-CN';
  return code;
};

const translateViaGoogle = async (text, langpair) => {
  const [sl, tl] = langpair.split('|');
  const url = new URL('https://translate.googleapis.com/translate_a/single');
  url.searchParams.set('client', 'gtx');
  url.searchParams.set('sl', googleLang(sl));
  url.searchParams.set('tl', googleLang(tl));
  url.searchParams.set('dt', 't');
  url.searchParams.set('q', text.slice(0, 4500));

  const persistent = process.env.I18N_TRANSLATE_PERSISTENT === '1';
  const maxAttempts = persistent ? 10_000 : 12;
  let res = await fetch(url);
  for (let attempt = 0; (res.status === 429 || res.status === 503) && attempt < maxAttempts; attempt += 1) {
    const waitMs = persistent
      ? Math.min(300_000, 5_000 + attempt * 2_000)
      : Math.min(60_000, 3_000 * (attempt + 1));
    process.stderr.write(`Google Translate ${res.status}, waiting ${waitMs}ms…\n`);
    await sleep(waitMs);
    res = await fetch(url);
  }
  if (!res.ok) throw new Error(`Google Translate HTTP ${res.status}`);
  const body = await res.json();
  const translated = body?.[0]?.map((row) => row?.[0] ?? '').join('').trim();
  if (!translated) throw new Error(`Google Translate empty for: ${text.slice(0, 40)}…`);
  return translated;
};

const translateViaMyMemory = async (text, langpair) => {
  if (myMemoryDisabled) return null;
  const url = new URL('https://api.mymemory.translated.net/get');
  url.searchParams.set('q', text.slice(0, 450));
  url.searchParams.set('langpair', langpair);

  let res = await fetch(url);
  if (res.status === 429) {
    myMemoryDisabled = true;
    process.stderr.write('MyMemory quota exhausted; using Google Translate only.\n');
    return null;
  }
  if (!res.ok) return null;
  const body = await res.json();
  const translated = body?.responseData?.translatedText?.trim();
  if (!translated || body?.quotaFinished) return null;
  return translated;
};

export const translateText = async (text, langpair = 'en|ko') => {
  if (shouldSkipSegment(text)) return text;
  const key = `${langpair}::${text}`;
  if (cache[key]) return cache[key];

  const gapOverride = process.env.I18N_TRANSLATE_MIN_GAP_MS
    ? Number(process.env.I18N_TRANSLATE_MIN_GAP_MS)
    : null;
  const minGapMs = gapOverride ?? (myMemoryDisabled ? 1_200 : 350);
  const now = Date.now();
  if (now - lastRequestAt < minGapMs) {
    await sleep(minGapMs - (now - lastRequestAt));
  }
  lastRequestAt = Date.now();

  let translated = await translateViaMyMemory(text, langpair);
  if (!translated) {
    translated = await translateViaGoogle(text, langpair);
  }
  cache[key] = translated;
  saveCache(cache);
  return translated;
};

export const translateBatch = async (texts, langpair = 'en|ko') => {
  const out = [];
  for (const text of texts) {
    out.push(await translateText(text, langpair));
  }
  return out;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const input = process.argv.slice(2).join(' ') || 'Hello';
  const pair = process.argv.includes('--fr') ? 'fr|ko' : 'en|ko';
  translateText(input, pair).then((t) => {
    process.stdout.write(`${t}\n`);
  });
}