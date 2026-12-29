import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CoachingSlidesPanel from '@/components/coaching/CoachingSlidesPanel';
import type { CoachingSlideDetail } from '@/platform/supabaseCoachingHub';

const { balloonConfig } = vi.hoisted(() => ({
  balloonConfig: { current: {} as Record<string, unknown> },
}));

vi.mock('@/stores/authStore', () => ({ useAuthStore: () => false }));
vi.mock('@/components/coaching/CoachingBalloon', () => ({
  CoachingBalloon: ({ assignment }: { assignment: { query: string; review: boolean } }) => (
    <div data-testid="balloon" data-query={assignment.query} data-review={String(assignment.review)} />
  ),
}));
vi.mock('@/platform/supabaseCoachingHub', () => ({
  fetchCoachingSlideCatalog: async () => [{
    course: { id: 'course', title: 'コース', title_en: 'Course' },
    max_unlocked_order: 1,
    slides: [{ id: 'slide', order_index: 1, title: '音', title_en: 'Notes' }],
  }],
  fetchCoachingSlideDetail: async (): Promise<CoachingSlideDetail> => ({
    locked: false,
    blocks: [{
      type: 'game_task',
      id: 'block-1',
      task_type: 'training',
      title: 'ロングトーン',
      launch_config: balloonConfig.current,
    }],
  }),
}));

const showSlide = () => {
  window.history.replaceState(null, '', '/?slideId=slide');
  render(<MemoryRouter><CoachingSlidesPanel isEnglishCopy={false} /></MemoryRouter>);
};

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe('Coaching slide embedded balloon task', () => {
  it('opens the balloon player with slide and block ids', async () => {
    balloonConfig.current = {
      miniGame: 'balloon_long_tone', notes: ['G4', 'C5'], order: 'ordered', seconds: 60, octaves: true, transpose: 0,
    };
    showSlide();
    fireEvent.click(await screen.findByRole('button', { name: /課題に挑戦する/ }));
    const balloon = await screen.findByTestId('balloon');
    const query = new URLSearchParams(balloon.dataset.query);
    expect(query.get('slideId')).toBe('slide');
    expect(query.get('slideBlockId')).toBe('block-1');
    expect(query.has('coachingTaskId')).toBe(false);
    expect(balloon.dataset.review).toBe('false');
  });

  it('shows an error for an invalid balloon config without opening the player', async () => {
    balloonConfig.current = { miniGame: 'balloon_long_tone', notes: [] };
    showSlide();
    fireEvent.click(await screen.findByRole('button', { name: /課題に挑戦する/ }));
    expect(await screen.findByText(/コーチングを読み込めませんでした/)).toBeInTheDocument();
    expect(screen.queryByTestId('balloon')).not.toBeInTheDocument();
  });
});
