import type { AppLocale } from '@/i18n/locales';
import type { SurvivalTutorialLocalizedText } from './survivalTutorialV3ScriptTypes';

export function survivalTutorialLocalized(
  text: SurvivalTutorialLocalizedText,
  englishOrLocale: boolean | AppLocale,
): string {
  const locale: AppLocale = typeof englishOrLocale === 'boolean'
    ? (englishOrLocale ? 'en' : 'ja')
    : englishOrLocale;
  const candidate = text[locale];
  if (typeof candidate === 'string' && candidate.length > 0) return candidate;
  if (text.en.length > 0) return text.en;
  return text.ja;
}

export function interpolateRemaining(template: string, remaining: number): string {
  return template.split('{{remaining}}').join(String(remaining));
}

export function survivalTutorialLocalizedWithRemaining(
  text: SurvivalTutorialLocalizedText,
  isEnglishCopyOrLocale: boolean | AppLocale,
  remaining: number,
): string {
  return interpolateRemaining(survivalTutorialLocalized(text, isEnglishCopyOrLocale), remaining);
}
