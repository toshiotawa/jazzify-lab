import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CoachingSlidesPanel from '@/components/coaching/CoachingSlidesPanel';
import type { CoachingSlideDetail } from '@/platform/supabaseCoachingHub';

const { submit } = vi.hoisted(() => ({ submit: vi.fn() }));

vi.mock('@/stores/authStore', () => ({ useAuthStore: () => false }));
vi.mock('@/platform/supabaseCoachingHub', () => ({
  fetchCoachingSlideCatalog: async () => [{
    course: { id: 'course', title: 'コース', title_en: 'Course' },
    max_unlocked_order: 1,
    slides: [{ id: 'slide', order_index: 1, title: '音', title_en: 'Notes' }],
  }],
  fetchCoachingSlideDetail: async (): Promise<CoachingSlideDetail> => ({
    locked: false,
    quiz_questions: [
      {
        id: 'q1', prompt: 'どの音？', prompt_en: ' Which note? ',
        options: [
          { id: 'b', label: 'ミ', label_en: 'E' },
          { id: 'a', label: 'ソ', label_en: '　 ' },
        ],
      },
      {
        id: 'q2', prompt: '原文のみ', prompt_en: '  ',
        options: [
          { id: 'x', label: '旧選択肢' },
          { id: 'y', label: '日本語', label_en: null },
        ],
      },
      {
        id: 'q3', prompt: '旧問題',
        options: [{ id: 'z', label: 'ド', label_en: 'C' }],
      },
    ],
  }),
  submitCoachingSlideQuiz: submit,
}));

const showQuiz = (english: boolean) => {
  window.history.replaceState(null, '', '/?slideId=slide');
  render(<MemoryRouter><CoachingSlidesPanel isEnglishCopy={english} /></MemoryRouter>);
};

afterEach(() => {
  window.history.replaceState(null, '', '/');
  submit.mockReset();
});

describe('Coaching slide quiz language', () => {
  it('prefers English per field, falls back independently, and submits unchanged IDs', async () => {
    submit.mockResolvedValue({
      all_correct: false, correct_count: 2, total_count: 3, cleared: false,
      embedded_tasks_satisfied: true, remaining_embedded_count: 0,
      results: [
        { question_id: 'q1', correct: false, correct_option_id: 'a' },
        { question_id: 'q2', correct: true },
        { question_id: 'q3', correct: true },
      ],
    });
    showQuiz(true);
    expect(await screen.findByText('Q1. Which note?')).toBeInTheDocument();
    expect(screen.getByText('Q2. 原文のみ')).toBeInTheDocument();
    expect(screen.getByText('Q3. 旧問題')).toBeInTheDocument();
    expect(screen.getAllByRole('radio').map((input) => input.parentElement?.textContent))
      .toEqual(['E', 'ソ', '旧選択肢', '日本語', 'C']);
    for (const name of ['E', '旧選択肢', 'C']) {
      fireEvent.click(screen.getByRole('radio', { name }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Check answers' }));
    expect(await screen.findByText('✕ Incorrect')).toBeInTheDocument();
    expect(submit).toHaveBeenCalledWith('slide', { q1: 'b', q2: 'x', q3: 'z' }, null, false);
    expect(screen.getByRole('radio', { name: 'ソ' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'E' })).toBeChecked();
  });

  it('keeps Japanese prompts and choices in Japanese mode', async () => {
    showQuiz(false);
    expect(await screen.findByText('Q1. どの音？')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'ミ' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'ド' })).toBeInTheDocument();
    expect(screen.queryByText('Q1. Which note?')).not.toBeInTheDocument();
  });
});
