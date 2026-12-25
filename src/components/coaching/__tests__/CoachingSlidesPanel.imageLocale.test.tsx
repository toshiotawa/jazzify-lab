import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CoachingSlidesPanel from '@/components/coaching/CoachingSlidesPanel';
import type { CoachingSlideDetail } from '@/platform/supabaseCoachingHub';
import type { AppLocale } from '@/i18n/locales';

const mockProfile: {
  preferred_locale: AppLocale;
  rank: 'premium';
  country: string;
} = {
  preferred_locale: 'en',
  rank: 'premium' as const,
  country: 'US',
};

vi.mock('@/stores/authStore', () => ({
  useAuthStore: (selector?: (state: { profile: typeof mockProfile }) => unknown) => {
    const state = { profile: mockProfile };
    return selector ? selector(state) : state;
  },
}));

vi.mock('@/stores/geoStore', () => ({
  useGeoStore: (selector?: (state: { country: string | null }) => unknown) => {
    const state = { country: 'US' as string | null };
    return selector ? selector(state) : state;
  },
}));
vi.mock('@/platform/supabaseCoachingHub', () => ({
  fetchCoachingSlideCatalog: async () => [{
    course: { id: 'course', title: 'コース', title_en: 'Course' },
    max_unlocked_order: 1,
    slides: [{ id: 'slide', order_index: 1, title: '画像', title_en: 'Images' }],
  }],
  fetchCoachingSlideDetail: async (): Promise<CoachingSlideDetail> => ({
    locked: false,
    title: '画像',
    title_en: 'Images',
    blocks: [
      {
        type: 'image',
        url: 'https://example.com/ja.webp',
        caption: '日本語キャプション',
        url_en: 'https://example.com/en.webp',
        caption_en: 'English caption',
        i18n: {
          de: { caption: 'Deutsche Bildunterschrift' },
          fr: { caption: 'Légende française' },
        },
      },
      {
        type: 'image',
        url: 'https://example.com/fallback.webp',
        caption: 'フォールバック',
        url_en: '   ',
        caption_en: '',
      },
    ],
  }),
}));

const showSlide = (english: boolean) => {
  window.history.replaceState(null, '', '/?slideId=slide');
  render(
    <MemoryRouter>
      <CoachingSlidesPanel isEnglishCopy={english} />
    </MemoryRouter>,
  );
};

afterEach(() => {
  mockProfile.preferred_locale = 'en';
  window.history.replaceState(null, '', '/');
});

describe('Coaching slide image language', () => {
  it('uses url_en and caption_en in English mode, including zoom target', async () => {
    showSlide(true);
    const englishImage = await screen.findByRole('img', { name: 'English caption' });
    expect(englishImage).toHaveAttribute('src', 'https://example.com/en.webp');
    expect(screen.getByText('English caption')).toBeInTheDocument();

    const fallbackImage = screen.getByRole('img', { name: 'フォールバック' });
    expect(fallbackImage).toHaveAttribute('src', 'https://example.com/fallback.webp');

    fireEvent.click(screen.getByRole('button', { name: 'English caption' }));
    expect(screen.getByRole('dialog', { name: 'Enlarged image' })).toBeInTheDocument();
    const zoomedImages = screen.getAllByRole('img', { name: 'English caption' });
    expect(zoomedImages.some((img) => img.getAttribute('src') === 'https://example.com/en.webp')).toBe(
      true,
    );
    expect(zoomedImages).toHaveLength(2);
  });

  it('keeps Japanese url and caption in Japanese mode', async () => {
    showSlide(false);
    const japaneseImage = await screen.findByRole('img', { name: '日本語キャプション' });
    expect(japaneseImage).toHaveAttribute('src', 'https://example.com/ja.webp');
    expect(screen.getByText('日本語キャプション')).toBeInTheDocument();
    expect(screen.queryByText('English caption')).not.toBeInTheDocument();
  });
  it('uses de caption from block i18n with English image url', async () => {
    mockProfile.preferred_locale = 'de';
    showSlide(true);
    const image = await screen.findByRole('img', { name: 'Deutsche Bildunterschrift' });
    expect(image).toHaveAttribute('src', 'https://example.com/en.webp');
  });

  it('uses fr caption from block i18n with English image url', async () => {
    mockProfile.preferred_locale = 'fr';
    showSlide(true);
    const image = await screen.findByRole('img', { name: 'Légende française' });
    expect(image).toHaveAttribute('src', 'https://example.com/en.webp');
  });
});
