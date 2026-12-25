import {
  buildAppRedirectUrl,
  createDiscordOAuthState,
  isAppLocale,
  resolveDiscordLinkClientFromState,
  resolveGuildId,
} from './discord.ts';

Deno.test('resolveGuildId returns EN guild for all non-Japanese locales', () => {
  for (const locale of ['en', 'de', 'fr', 'ko', 'zh-Hant', 'it', 'es'] as const) {
    const guildId = resolveGuildId(locale, { guildIdJa: '111', guildIdEn: '222' });
    if (guildId !== '222') {
      throw new Error(`expected 222 for ${locale}, got ${guildId}`);
    }
  }
});

Deno.test('isAppLocale accepts supported 8 locales only', () => {
  for (const locale of ['ja', 'en', 'de', 'fr', 'ko', 'zh-Hant', 'it', 'es']) {
    if (!isAppLocale(locale)) {
      throw new Error(`expected ${locale} to be valid`);
    }
  }
  if (isAppLocale('nl') || isAppLocale('zh-CN')) {
    throw new Error('expected unsupported locale to be rejected');
  }
});

Deno.test('resolveGuildId returns JA guild for ja locale', () => {
  const guildId = resolveGuildId('ja', { guildIdJa: '111', guildIdEn: '222' });
  if (guildId !== '111') {
    throw new Error(`expected 111, got ${guildId}`);
  }
});

Deno.test('createDiscordOAuthState prefixes iOS state', () => {
  const state = createDiscordOAuthState('ios', 'abc');
  if (state !== 'ios.abc') {
    throw new Error(`unexpected ios state: ${state}`);
  }
});

Deno.test('createDiscordOAuthState keeps web state unprefixed', () => {
  const state = createDiscordOAuthState('web', 'abc');
  if (state !== 'abc') {
    throw new Error(`unexpected web state: ${state}`);
  }
});

Deno.test('resolveDiscordLinkClientFromState detects iOS prefix', () => {
  if (resolveDiscordLinkClientFromState('ios.abc') !== 'ios') {
    throw new Error('expected ios client');
  }
  if (resolveDiscordLinkClientFromState('abc') !== 'web') {
    throw new Error('expected web client');
  }
  if (resolveDiscordLinkClientFromState(null) !== 'web') {
    throw new Error('expected web client for null state');
  }
});

Deno.test('buildAppRedirectUrl uses dashboard path query for web', () => {
  const url = buildAppRedirectUrl('https://jazzify.jp/', 'joined');
  if (url !== 'https://jazzify.jp/main/dashboard?discord=joined') {
    throw new Error(`unexpected redirect url: ${url}`);
  }
});

Deno.test('buildAppRedirectUrl uses app callback scheme for iOS', () => {
  const url = buildAppRedirectUrl('https://jazzify.jp/', 'joined', 'ios');
  if (url !== 'jazzify://discord?status=joined') {
    throw new Error(`unexpected ios redirect url: ${url}`);
  }
});
