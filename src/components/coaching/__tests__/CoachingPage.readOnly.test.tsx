import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import CoachingPage from '../CoachingPage';

const io = vi.hoisted(() => ({
  guest: false,
  rank: 'free',
  state: 'none',
  failed: false,
  audience: 'subscribers',
  country: 'JP' as string | null,
  onboarding: vi.fn(),
  load: vi.fn(),
  loadPreview: vi.fn(),
  messages: vi.fn(),
}));
vi.mock('@/hooks/useAppRouteOpen', () => ({ useAppRouteOpen: () => true }));
vi.mock('@/stores/authStore', () => ({
  useAuthStore: () => ({
    profile: io.guest
      ? null
      : { id: 'me', rank: io.rank, country: io.country, preferred_locale: 'ja', timezone: 'Asia/Tokyo' },
  }),
}));
vi.mock('@/stores/geoStore', () => ({
  useGeoStore: (selector?: (state: { country: string | null }) => unknown) => {
    const state = { country: io.country };
    return typeof selector === 'function' ? selector(state) : state;
  },
}));
vi.mock('@/platform/supabaseCoaching', () => ({
  fetchOwnCoachingEntitlementState: async () => ({ failed: io.failed, entitlementState: io.state }),
}));
vi.mock('@/platform/coachingReadOnly', () => ({
  fetchCoachingReadOnly: io.load,
  fetchCoachingFreePreviewSlide: io.loadPreview,
  GUEST_COACHING_OWNER: '00000000-0000-0000-0000-000000000000',
}));
vi.mock('@/platform/coachingTrialProgress', () => ({
  fetchCoachingTrialProgress: async () => ({ introSeenAt: null, completedAt: null }),
  loadCoachingTrialProgress: async () => ({
    progress: { introSeenAt: null, completedAt: null },
    loaded: true,
  }),
  recordCoachingTrialEvent: async () => ({ introSeenAt: null, completedAt: null }),
  persistCoachingTrialEvent: async () => ({ introSeenAt: null, completedAt: null }),
  recordCoachingTrialEventFireAndForget: () => undefined,
}));
vi.mock('@/platform/supabaseCoachingHub', () => ({
  fetchCoachingSlideCatalogAudience: async () => io.audience,
  ensureCoachingOnboarding: io.onboarding,
  fetchCoachingMessages: io.messages,
  fetchCoachingCycles: async () => [],
  fetchCoachingDaysForUser: async () => [],
}));
vi.mock('@/components/ui/GameHeader', () => ({ default: () => null }));
vi.mock('@/components/coaching/trial/CoachingTrialInputMethod', () => ({
  default: () => null,
}));
vi.mock('../CoachingSlidesPanel', () => ({ default: () => null }));
vi.mock('../CoachingPlanPanel', () => ({ default: () => <div>契約中のプラン</div> }));
vi.mock('@/platform/supabaseDiscord', () => ({
  fetchMyPracticeDiaryDestination: async () => null,
  startDiscordLink: async () => '',
}));

const view = {
  owner: 'me',
  archive: false,
  days: [3, 2].map((number) => ({
    id: String(number),
    cycle: 1,
    number,
    total_days: 14,
    date: null,
    goal: 'ブルースでアドリブができるようになる',
    title: '練習' + number,
    comment: 'コメント' + number,
    tasks: [
      { title: '完了済み課題', done: true, note: '記録' + number },
      { title: '未完了課題', done: false, note: '' },
    ],
  })),
  courses: [
    {
      id: 'one',
      title: 'ブルース',
      description: 'アドリブの基礎を学ぶコース説明です。',
      lessons: [
        {
          id: 'slide-free-1',
          order_index: 1,
          title: '無料サンプルレッスン',
          free_preview: true,
          unlocked: false,
          cleared: false,
        },
        {
          id: 'slide-locked-2',
          order_index: 2,
          title: 'ガイドトーン',
          free_preview: false,
          unlocked: false,
          cleared: false,
        },
      ],
    },
  ],
  examples: ['質問例', '回答例'],
};

const previewSlidePayload = {
  id: 'slide-free-1',
  course_id: 'one',
  order_index: 1,
  title: '無料サンプルレッスン',
  title_en: 'Free sample lesson',
  blocks: [
    { type: 'text', text: 'ガイドトーンは3度と7度です。' },
    { type: 'image', url: 'https://example.com/score.png', caption: 'サンプル譜面' },
    {
      type: 'game_task',
      id: 'task-1',
      task_type: 'defense',
      title: 'ブルース実践',
      description: '3度と7度を弾きましょう',
    },
  ],
  quiz_questions: [
    {
      id: 'q1',
      prompt: 'F7の3度はどれ？',
      options: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B♭' },
      ],
    },
  ],
};

const openHub = () => render(<BrowserRouter><CoachingPage /></BrowserRouter>);
const originalScroll = window.HTMLElement.prototype.scrollIntoView;
beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/main/coaching');
  io.guest = false;
  io.rank = 'free';
  io.state = 'none';
  io.failed = false;
  io.audience = 'subscribers';
  io.country = 'JP';
  io.load.mockResolvedValue(view);
  io.loadPreview.mockResolvedValue(previewSlidePayload);
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  window.HTMLElement.prototype.scrollIntoView = originalScroll;
});

test.each(['free', 'premium'])(
  '%s sees the one-day trial, free preview slide, and message notice',
  async (rank) => {
    io.rank = rank;
    openHub();
    expect(await screen.findByText(/無料体験/)).toBeVisible();
    expect((await screen.findAllByText('ドとソでジャズの返事')).length).toBeGreaterThan(0);
    expect(screen.getByText(/Cブルースでのアドリブにチャレンジする/)).toBeVisible();
    expect(screen.getByRole('button', { name: '課題を始める' })).toBeVisible();
    expect(screen.queryByText(/Day 3 \/ 14/)).toBeNull();

    fireEvent.click(screen.getByText('スライド'));
    fireEvent.click(screen.getByText(/ブルース/));
    expect(screen.getByText('アドリブの基礎を学ぶコース説明です。')).toBeVisible();
    expect(screen.getByText('ガイドトーン')).toBeVisible();
    expect(screen.queryByRole('button', { name: /ガイドトーン/ })).toBeNull();

    const freePreviewBtn = screen.getByRole('button', { name: /無料サンプルレッスン/ });
    expect(freePreviewBtn).toHaveTextContent('無料公開');
    fireEvent.click(freePreviewBtn);

    expect(await screen.findByText('ガイドトーンは3度と7度です。')).toBeVisible();
    expect(io.loadPreview).toHaveBeenCalledWith('slide-free-1');
    expect(screen.getByText('レッスン契約で課題に挑戦できます')).toBeVisible();
    expect(screen.getByText('Q1. F7の3度はどれ？')).toBeVisible();
    expect(screen.getByText('レッスン契約でクイズの採点・進捗記録ができます')).toBeVisible();

    // Return to course list
    fireEvent.click(screen.getByRole('button', { name: '← コース一覧に戻る' }));
    await waitFor(() => {
      expect(screen.getByText(/ブルース/)).toBeVisible();
    });

    fireEvent.click(screen.getByText('メッセージ'));
    expect(screen.getByText('回答例')).toBeVisible();
    expect(screen.getByText(/架空の会話例です。メッセージの返信は1日1回をめどに行い/)).toBeVisible();
    expect(io.messages).not.toHaveBeenCalled();
    expect(io.onboarding).not.toHaveBeenCalled();
  },
);

test('expired with stale rank sees paused banner, resume CTA, history badges, without composer or unsend', async () => {
  io.rank = 'coaching';
  io.state = 'expired';
  io.load.mockResolvedValue({
    ...view,
    archive: true,
    examples: [],
    courses: [
      {
        id: 'one',
        title: 'ブルース',
        lessons: [
          {
            id: 'slide-1',
            order_index: 1,
            title: '過去のクリア済みレッスン',
            free_preview: false,
            unlocked: true,
            cleared: true,
          },
          {
            id: 'slide-2',
            order_index: 2,
            title: '過去の解放済みレッスン',
            free_preview: false,
            unlocked: true,
            cleared: false,
          },
        ],
      },
    ],
  });
  io.messages.mockResolvedValue([
    { id: 'a', sender_role: 'student', body: '過去の質問', created_at: '2026-10-10T12:00:00Z' },
    { id: 'b', sender_role: 'coach', body: '削除済み本文', deleted_at: '2026-11-01' },
  ]);
  openHub();
  expect(await screen.findByText('レッスンは現在お休み中です')).toBeVisible();
  expect(screen.getByText('記録3')).toBeVisible();
  expect(screen.queryByRole('button', { name: '自分専用の練習プランを作ってもらう' })).toBeNull();
  expect(screen.getAllByRole('button', { name: 'レッスンを再開する' }).length).toBeGreaterThanOrEqual(2);

  fireEvent.click(screen.getByText('スライド'));
  fireEvent.click(screen.getByText(/ブルース/));
  expect(screen.getByText('クリア履歴あり')).toBeVisible();
  expect(screen.getByText('解放履歴あり')).toBeVisible();

  fireEvent.click(screen.getByText('メッセージ'));
  expect(await screen.findByText('過去の質問')).toBeVisible();
  expect(screen.queryByText('削除済み本文')).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.queryByText(/送信/)).toBeNull();
  expect(io.onboarding).not.toHaveBeenCalled();
});

test('expired subscriber can open a free preview lesson and read its content', async () => {
  io.rank = 'free';
  io.state = 'expired';
  io.load.mockResolvedValue({
    ...view,
    archive: true,
    examples: [],
    courses: [
      {
        id: 'one',
        title: 'ブルース',
        lessons: [
          {
            id: 'slide-free-1',
            order_index: 1,
            title: '代表無料サンプル',
            free_preview: true,
            unlocked: false,
            cleared: false,
          },
        ],
      },
    ],
  });
  io.messages.mockResolvedValue([]);
  openHub();

  expect(await screen.findByText('レッスンは現在お休み中です')).toBeVisible();
  fireEvent.click(screen.getByText('スライド'));
  fireEvent.click(screen.getByText(/ブルース/));
  const freePreviewBtn = screen.getByRole('button', { name: /代表無料サンプル/ });
  expect(freePreviewBtn).toHaveTextContent('無料公開');
  fireEvent.click(freePreviewBtn);

  expect(await screen.findByText('ガイドトーンは3度と7度です。')).toBeVisible();
  expect(io.loadPreview).toHaveBeenCalledWith('slide-free-1');
  expect(screen.getByText('レッスン契約で課題に挑戦できます')).toBeVisible();
  expect(
    screen.getAllByRole('button', { name: 'レッスンを再開する' }).length,
  ).toBeGreaterThanOrEqual(2);
});

test('admins_only catalog still allows subscriber entry, preview entry, and expired empty archive', async () => {
  io.audience = 'admins_only';
  io.state = 'active';
  const subscriberRender = openHub();
  expect(await screen.findByText('契約中のプラン')).toBeVisible();
  expect(io.onboarding).toHaveBeenCalledOnce();
  expect(io.load).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'スライド' })).toBeNull();
  subscriberRender.unmount();

  vi.clearAllMocks();
  io.rank = 'free';
  io.state = 'none';
  io.audience = 'admins_only';
  io.load.mockResolvedValue({ ...view, courses: [] });
  const previewRender = openHub();
  expect(await screen.findByText(/無料体験/)).toBeVisible();
  expect(io.load).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: 'スライド' })).toBeNull();
  previewRender.unmount();

  vi.clearAllMocks();
  io.rank = 'free';
  io.state = 'expired';
  io.audience = 'admins_only';
  io.load.mockResolvedValue({ ...view, archive: true, courses: [], examples: [] });
  const expiredRender = openHub();
  expect(await screen.findByText('レッスンは現在お休み中です')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'スライド' })).toBeNull();
  expiredRender.unmount();

  vi.clearAllMocks();
  io.rank = 'free';
  io.state = 'expired';
  io.audience = 'subscribers';
  io.load.mockResolvedValue({ ...view, archive: true, courses: [], examples: [] });
  openHub();
  expect(await screen.findByText('レッスンは現在お休み中です')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'スライド' }));
  expect(await screen.findByText('公開中のコースはありません。')).toBeVisible();
});

test('guest sees the one-day trial, free preview slide, and message notice', async () => {
  io.guest = true;
  io.load.mockResolvedValue({ ...view, owner: '00000000-0000-0000-0000-000000000000' });
  openHub();
  expect(await screen.findByText(/Free trial/)).toBeVisible();
  expect((await screen.findAllByText('Jazz answers with C and G')).length).toBeGreaterThan(0);
  expect(screen.getByRole('button', { name: 'Start the task' })).toBeVisible();
  expect(io.load).toHaveBeenCalledWith('00000000-0000-0000-0000-000000000000', true);

  fireEvent.click(screen.getByText('Slides'));
  fireEvent.click(screen.getByText(/ブルース/));
  fireEvent.click(screen.getByRole('button', { name: /無料サンプルレッスン/ }));
  expect(await screen.findByText('ガイドトーンは3度と7度です。')).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: /Back to courses|コース一覧に戻る/ }));
  fireEvent.click(screen.getByText('Messages'));
  expect(screen.getByText('回答例')).toBeVisible();
  expect(io.onboarding).not.toHaveBeenCalled();
});

test('failed lookup never substitutes a sample', async () => {
  io.failed = true;
  openHub();
  await screen.findByText('再試行');
  expect(io.load).not.toHaveBeenCalled();
  io.failed = false;
  fireEvent.click(screen.getByText('再試行'));
  expect(await screen.findByText(/無料体験/)).toBeVisible();
});

test.each(['active', 'cancelled_but_active_until_end', 'payment_issue_with_access'])(
  '%s keeps the subscriber plan and skips the read-only request',
  async (state) => {
    io.state = state;
    openHub();
    expect(await screen.findByText('契約中のプラン')).toBeVisible();
    expect(io.onboarding).toHaveBeenCalledOnce();
    expect(io.load).not.toHaveBeenCalled();
  },
);

test('archive failure cannot fall back to an example or start onboarding', async () => {
  io.state = 'expired';
  io.load.mockRejectedValueOnce(new Error('offline'));
  openHub();
  expect(await screen.findByText('再試行')).toBeVisible();
  expect(screen.queryByText(/レッスン体験版/)).toBeNull();
  expect(io.onboarding).not.toHaveBeenCalled();
});

test('read-only example note mentions the instructor for Japan but not for overseas users', async () => {
  openHub();
  fireEvent.click(await screen.findByText('メッセージ'));
  expect(await screen.findByText(/約2週間に1度、ブロックが変わるタイミングで講師がカリキュラムの調整や個別の返信も行います/)).toBeVisible();
  cleanup();

  io.country = 'US';
  openHub();
  fireEvent.click(await screen.findByText('メッセージ'));
  expect(await screen.findByText(/約2週間（ブロック切替）ごとにプラン・課題が調整されます/)).toBeVisible();
  expect(screen.queryByText(/講師/)).toBeNull();
});
