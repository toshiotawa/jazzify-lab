import { describe, expect, it } from 'vitest';
import { resolveCoachingSlideImageCopy } from '@/utils/coachingSlideImage';

describe('resolveCoachingSlideImageCopy', () => {
  it('returns null when url is missing or blank', () => {
    expect(resolveCoachingSlideImageCopy({}, false)).toBeNull();
    expect(resolveCoachingSlideImageCopy({ url: '   ' }, true)).toBeNull();
    expect(resolveCoachingSlideImageCopy({ url: 1 }, false)).toBeNull();
  });

  it('uses Japanese url and caption by default', () => {
    expect(
      resolveCoachingSlideImageCopy(
        {
          url: 'https://example.com/ja.webp',
          caption: '日本語',
          url_en: 'https://example.com/en.webp',
          caption_en: 'English',
        },
        false,
      ),
    ).toEqual({
      url: 'https://example.com/ja.webp',
      caption: '日本語',
    });
  });

  it('prefers trimmed non-empty url_en and non-empty caption_en in English mode', () => {
    expect(
      resolveCoachingSlideImageCopy(
        {
          url: 'https://example.com/ja.webp',
          caption: '日本語',
          url_en: '  https://example.com/en.webp  ',
          caption_en: 'English',
        },
        true,
      ),
    ).toEqual({
      url: 'https://example.com/en.webp',
      caption: 'English',
    });
  });

  it('falls back independently when English fields are blank or absent', () => {
    expect(
      resolveCoachingSlideImageCopy(
        {
          url: 'https://example.com/ja.webp',
          caption: '日本語',
          url_en: '   ',
          caption_en: '',
        },
        true,
      ),
    ).toEqual({
      url: 'https://example.com/ja.webp',
      caption: '日本語',
    });

    expect(
      resolveCoachingSlideImageCopy(
        {
          url: 'https://example.com/ja.webp',
          caption: '日本語',
          url_en: 'https://example.com/en.webp',
        },
        true,
      ),
    ).toEqual({
      url: 'https://example.com/en.webp',
      caption: '日本語',
    });

    expect(
      resolveCoachingSlideImageCopy(
        {
          url: 'https://example.com/ja.webp',
          caption_en: 'English only caption',
        },
        true,
      ),
    ).toEqual({
      url: 'https://example.com/ja.webp',
      caption: 'English only caption',
    });
  });

  it('treats missing caption as empty string', () => {
    expect(
      resolveCoachingSlideImageCopy({ url: '/images/a.webp' }, false),
    ).toEqual({ url: '/images/a.webp', caption: '' });
  });

  it('uses de caption from i18n while keeping English image url', () => {
    expect(
      resolveCoachingSlideImageCopy(
        {
          url: 'https://example.com/ja.webp',
          caption: '日本語',
          url_en: 'https://example.com/en.webp',
          caption_en: 'English',
          i18n: { de: { caption: 'Deutsch' } },
        },
        true,
        'de',
      ),
    ).toEqual({
      url: 'https://example.com/en.webp',
      caption: 'Deutsch',
    });
  });

  it('uses fr caption from i18n', () => {
    expect(
      resolveCoachingSlideImageCopy(
        {
          url: 'https://example.com/ja.webp',
          caption: '日本語',
          url_en: 'https://example.com/en.webp',
          caption_en: 'English',
          i18n: { fr: { caption: 'Français' } },
        },
        true,
        'fr',
      ),
    ).toEqual({
      url: 'https://example.com/en.webp',
      caption: 'Français',
    });
  });
});
