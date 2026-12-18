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
 * (`coaching_slides.blocks` JSONB: `url`, optional `caption`, `url_en`, `caption_en`).
 * When `isEnglishCopy` is true, prefers trimmed non-empty `url_en` and non-empty `caption_en`.
 * Returns null when Japanese `url` is missing/blank (caller still validates URL safety).
 */
export const resolveCoachingSlideImageCopy = (
  entry: Record<string, unknown>,
  isEnglishCopy: boolean,
): ResolvedCoachingSlideImage | null => {
  const urlJa = readNonEmptyTrimmedString(entry.url);
  if (!urlJa) {
    return null;
  }

  const urlEn = readNonEmptyTrimmedString(entry.url_en);
  const url = isEnglishCopy && urlEn ? urlEn : urlJa;

  const captionJa = typeof entry.caption === 'string' ? entry.caption : '';
  const captionEn =
    typeof entry.caption_en === 'string' && entry.caption_en.length > 0
      ? entry.caption_en
      : null;
  const caption = isEnglishCopy && captionEn !== null ? captionEn : captionJa;

  return { url, caption };
};
