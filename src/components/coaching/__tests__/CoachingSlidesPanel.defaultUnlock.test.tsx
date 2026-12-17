import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import CoachingSlidesPanel from '@/components/coaching/CoachingSlidesPanel';

const { loadDetail } = vi.hoisted(() => ({
  loadDetail: vi.fn(async () => ({ locked: false, blocks: [] })),
}));

vi.mock('@/stores/authStore', () => ({ useAuthStore: () => false }));
vi.mock('@/platform/supabaseCoachingHub', () => ({
  fetchCoachingSlideCatalog: async () => [{
    course: { id: 'course', title: 'コース', title_en: 'Course' },
    max_unlocked_order: 0,
    allowsDefaultUnlock: true,
    slides: Array.from({ length: 6 }, (_, i) => ({
      id: 'slide' + (i + 1),
      order_index: i + 1,
      title: 'レッスン' + (i + 1),
      is_cleared: false,
    })),
  }],
  fetchCoachingSlideDetail: loadDetail,
}));

describe('Coaching catalog default unlock', () => {
  it('opens lesson 5 directly and leaves lesson 6 locked', async () => {
    window.history.replaceState(null, '', '/');
    render(<MemoryRouter><CoachingSlidesPanel isEnglishCopy={false} /></MemoryRouter>);
    const course = (await screen.findByText('コース')).closest('button')!;
    expect(within(course).getByText('閲覧可能 5 / 6')).toBeInTheDocument();
    fireEvent.click(course);
    const fifth = await screen.findByRole('button', { name: /レッスン5/ });
    expect(fifth).toBeEnabled();
    expect(screen.getByRole('button', { name: /レッスン6/ })).toBeDisabled();
    fireEvent.click(fifth);
    expect(loadDetail).toHaveBeenCalledWith('slide5', null);
    expect(await screen.findByRole('button', { name: /ロック中.*#6/ })).toBeDisabled();
  });
});
