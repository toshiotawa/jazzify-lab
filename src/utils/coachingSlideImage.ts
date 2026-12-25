import type { AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';

interface ResolvedCoachingSlideImage {
  readonly url: string;
  readonly caption: string;
}

const readNonEmptyTrimmedString = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

/**
 * Resolve localized image URL and caption for a coaching slide `image` block
 * (`coaching_slides.blocks` JSONB: `url`, optional `caption`, `url_en`, `caption_en`,
 * optional `i18n`: `{ de: { caption: "..." } }`).
 * Policy: slide images stay English (`url_en`) for all non-Japanese locales;
 * captions resolve `locale -> en -> ja`.
 */
export const resolveCoachingSlideImageCopy = (
  entry: Record<string, unknown>,
  isEnglishCopy: boolean,
  locale?: AppLocale,
): ResolvedCoachingSlideImage | null => {
  const urlJa = readNonEmptyTrimmedString(entry.url);
  if (!urlJa) {
    return null;
  }

  const effectiveLocale: AppLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const useNonJa = effectiveLocale !== 'ja';

  const urlEn = readNonEmptyTrimmedString(entry.url_en);
  const url = useNonJa && urlEn ? urlEn : urlJa;

  const captionJa = typeof entry.caption === 'string' ? entry.caption : '';
  const captionEn =
    typeof entry.caption_en === 'string' && entry.caption_en.length > 0
      ? entry.caption_en
      : null;

  let localizedCaption: string | null = null;
  if (effectiveLocale !== 'ja' && effectiveLocale !== 'en' && typeof entry.i18n === 'object' && entry.i18n !== null) {
    const i18nRecord = entry.i18n as Record<string, unknown>;
    const langEntry = i18nRecord[effectiveLocale];
    if (typeof langEntry === 'object' && langEntry !== null) {
      const candidate = (langEntry as Record<string, unknown>).caption;
      if (typeof candidate === 'string' && candidate.length > 0) {
        localizedCaption = candidate;
      }
    }
  }

  const caption = localizedCaption ?? (useNonJa && captionEn !== null ? captionEn : captionJa);

  return { url, caption };
};
