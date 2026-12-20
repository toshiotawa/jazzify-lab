import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CoachingSlidesPanel from '@/components/coaching/CoachingSlidesPanel';

vi.mock('@/stores/authStore', () => ({ useAuthStore: () => false }));
vi.mock('@/platform/supabaseCoachingHub', () => ({
  fetchCoachingSlideCatalog: async () => [
    {
      course: {
        id: 'c-onboarding',
        slug: 'onboarding-questionnaire',
        title: 'はじめる前に',
        title_en: 'Getting Started',
        description: '',
        description_en: '',
        category: '',
        category_en: '',
        order_index: 0,
        audience: null,
        is_published: true,
      },
      max_unlocked_order: 1,
      allowsDefaultUnlock: true,
      slides: [
        {
          id: 's0',
          course_id: 'c-onboarding',
          order_index: 1,
          title: '初回アンケート',
          title_en: 'Initial survey',
          is_cleared: true,
          completion_status: 'full',
          max_unlocked_order: 1,
        },
      ],
    },
    {
      course: {
        id: 'c-adlib-1',
        slug: 'adlib-intro-1-major-penta',
        title: 'アドリブ入門コース1.メジャーペンタトニックスケール',
        title_en: 'Ad-lib Intro Course 1: Major Pentatonic Scale',
        description: '説明1',
        description_en: 'Desc 1',
        category: 'アドリブ入門',
        category_en: 'Ad-lib Intro',
        order_index: 4,
        audience: 'subscribers',
        is_published: true,
      },
      max_unlocked_order: 5,
      allowsDefaultUnlock: true,
      slides: [
        {
          id: 's1',
          course_id: 'c-adlib-1',
          order_index: 1,
          title: 'スライド1',
          title_en: 'Slide 1',
          is_cleared: false,
          completion_status: 'incomplete',
          max_unlocked_order: 5,
        },
      ],
    },
    {
      course: {
        id: 'c-chord-1',
        slug: 'chord-type-1-minor7',
        title: 'コードタイプ別アドリブ攻略1.マイナーセブンス',
        title_en: 'Chord-Type Ad-lib 1: Minor 7th',
        description: '説明2',
        description_en: 'Desc 2',
        category: 'コードタイプ別アドリブ攻略',
        category_en: 'Chord-Type Ad-lib',
        order_index: 6,
        audience: 'subscribers',
        is_published: true,
      },
      max_unlocked_order: 5,
      allowsDefaultUnlock: true,
      slides: [
        {
          id: 's2',
          course_id: 'c-chord-1',
          order_index: 1,
          title: 'スライド2',
          title_en: 'Slide 2',
          is_cleared: false,
          completion_status: 'incomplete',
          max_unlocked_order: 5,
        },
      ],
    },
    {
      course: {
        id: 'c-adlib-2',
        slug: 'adlib-intro-2-minor-penta',
        title: 'アドリブ入門コース2.マイナーペンタトニックスケール',
        title_en: 'Ad-lib Intro Course 2: Minor Pentatonic Scale',
        description: '説明3',
        description_en: 'Desc 3',
        category: 'アドリブ入門',
        category_en: 'Ad-lib Intro',
        order_index: 9,
        audience: 'subscribers',
        is_published: true,
      },
      max_unlocked_order: 5,
      allowsDefaultUnlock: true,
      slides: [
        {
          id: 's3',
          course_id: 'c-adlib-2',
          order_index: 1,
          title: 'スライド3',
          title_en: 'Slide 3',
          is_cleared: false,
          completion_status: 'incomplete',
          max_unlocked_order: 5,
        },
      ],
    },
  ],
  fetchCoachingSlideDetail: vi.fn(async () => ({ locked: false, blocks: [] })),
}));

afterEach(() => {
  cleanup();
});

describe('CoachingSlidesPanel category grouping', () => {
  it('groups courses by genre and strips redundant category names from course titles', async () => {
    window.history.replaceState(null, '', '/');
    render(
      <MemoryRouter>
        <CoachingSlidesPanel isEnglishCopy={false} />
      </MemoryRouter>,
    );

    const introHeading = await screen.findByRole('heading', { name: 'アドリブ入門' });
    const introSection = introHeading.closest('section');
    expect(introSection).not.toBeNull();
    if (!introSection) {
      return;
    }

    expect(within(introSection).getByText('2コース · 0/2')).toBeInTheDocument();
    expect(within(introSection).getByText('メジャーペンタトニックスケール')).toBeInTheDocument();
    expect(within(introSection).getByText('マイナーペンタトニックスケール')).toBeInTheDocument();
    expect(screen.queryByText(/アドリブ入門コース1\./)).toBeNull();
    expect(screen.queryByText(/コードタイプ別アドリブ攻略1\./)).toBeNull();

    // Standalone uncategorized course remains visible without a category heading
    expect(screen.getByText('はじめる前に')).toBeInTheDocument();

    // Navigating into a course shows category pill and compact title
    fireEvent.click(within(introSection).getByText('メジャーペンタトニックスケール'));
    expect(await screen.findByRole('heading', { name: '1. メジャーペンタトニックスケール' })).toBeInTheDocument();
    expect(screen.getByText('アドリブ入門')).toBeInTheDocument();
  });
});
