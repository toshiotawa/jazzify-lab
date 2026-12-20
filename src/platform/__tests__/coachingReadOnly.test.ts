import { describe, expect, it, vi } from 'vitest';

const rpcMock = vi.hoisted(() => vi.fn());

vi.mock('@/platform/supabaseClient', () => ({
  getSupabaseClient: () => ({ rpc: rpcMock }),
}));

import {
  fetchCoachingFreePreviewSlide,
  fetchCoachingReadOnly,
} from '@/platform/coachingReadOnly';

describe('coachingReadOnly', () => {
  it('parses legacy string lessons safely for backward compatibility', async () => {
    rpcMock.mockResolvedValueOnce({
      error: null,
      data: {
        owner: 'u1',
        archive: false,
        days: [
          {
            id: 'd1',
            cycle: 1,
            number: 3,
            total_days: 14,
            date: null,
            goal: 'goal',
            title: 'title',
            comment: 'comment',
            tasks: [{ title: 't1', done: true, note: '' }],
          },
        ],
        courses: [
          {
            id: 'c1',
            title: 'Course 1',
            category: 'Ad-lib Intro',
            description: 'Course overview text',
            lessons: ['Legacy lesson'],
          },
        ],
        examples: ['q', 'a'],
      },
    });

    const result = await fetchCoachingReadOnly('u1', false);
    expect(result.days[0]?.total_days).toBe(14);
    expect(result.courses[0]?.category).toBe('Ad-lib Intro');
    expect(result.courses[0]?.description).toBe('Course overview text');
    expect(result.courses[0]?.lessons).toEqual([
      {
        id: '',
        order_index: 1,
        title: 'Legacy lesson',
        free_preview: false,
        unlocked: false,
        cleared: false,
      },
    ]);
  });

  it('parses object lessons and fetches free preview slide safely', async () => {
    rpcMock.mockResolvedValueOnce({
      error: null,
      data: {
        id: 's1',
        course_id: 'c1',
        order_index: 1,
        title: 'Intro',
        title_en: 'Intro EN',
        blocks: [{ type: 'text', text: 'Hello' }],
        quiz_questions: [
          { id: 'q1', prompt: 'Q?', options: [{ id: 'o1', label: 'A' }] },
        ],
      },
    });

    const slide = await fetchCoachingFreePreviewSlide('s1');
    expect(rpcMock).toHaveBeenCalledWith('fetch_coaching_free_preview_slide', { p_slide_id: 's1' });
    expect(slide.id).toBe('s1');
    expect(slide.quiz_questions[0]?.options[0]?.label).toBe('A');
  });
});
