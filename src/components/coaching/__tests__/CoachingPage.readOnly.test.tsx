import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import CoachingPage from '../CoachingPage';

const io = vi.hoisted(() => ({
  rank: 'free', state: 'none', failed: false, audience: 'subscribers',
  onboarding: vi.fn(), load: vi.fn(), messages: vi.fn(),
}));
vi.mock('@/hooks/useAppRouteOpen', () => ({ useAppRouteOpen: () => true }));
vi.mock('@/stores/authStore', () => ({ useAuthStore: () => ({
  profile: { id: 'me', rank: io.rank, country: 'JP', preferred_locale: 'ja', timezone: 'Asia/Tokyo' },
}) }));
vi.mock('@/stores/geoStore', () => ({ useGeoStore: () => 'JP' }));
vi.mock('@/platform/supabaseCoaching', () => ({
  fetchOwnCoachingEntitlementState: async () => ({ failed: io.failed, entitlementState: io.state }),
}));
vi.mock('@/platform/coachingReadOnly', () => ({ fetchCoachingReadOnly: io.load }));
vi.mock('@/platform/supabaseCoachingHub', () => ({
  fetchCoachingSlideCatalogAudience: async () => io.audience,
  ensureCoachingOnboarding: io.onboarding, fetchCoachingMessages: io.messages,
  fetchCoachingCycles: async () => [], fetchCoachingDaysForUser: async () => [],
}));
vi.mock('@/components/ui/GameHeader', () => ({ default: () => null }));
vi.mock('../CoachingSlidesPanel', () => ({ default: () => null }));
vi.mock('../CoachingPlanPanel', () => ({ default: () => <div>契約中のプラン</div> }));
vi.mock('@/platform/supabaseDiscord', () => ({ fetchMyPracticeDiaryDestination: async () => null }));

const view = {
  owner: 'me', archive: false,
  days: [3, 2].map((number) => ({
    id: String(number), cycle: 1, number, title: '練習' + number,
    tasks: [{ title: '練習メモ', done: true, note: '記録' + number }],
  })),
  courses: [{ id: 'one', title: 'ブルース', lessons: ['ガイドトーン'] }],
  examples: ['質問例', '回答例'],
};
const openHub = () => render(<BrowserRouter><CoachingPage /></BrowserRouter>);
const originalScroll = window.HTMLElement.prototype.scrollIntoView;
beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/main/coaching');
  io.rank = 'free';
  io.state = 'none';
  io.failed = false;
  io.audience = 'subscribers';
  io.load.mockResolvedValue(view);
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  window.HTMLElement.prototype.scrollIntoView = originalScroll;
});

test.each(['free', 'premium'])('%s can browse examples and titles only', async (rank) => {
  io.rank = rank;
  openHub();
  expect(await screen.findByText(/コーチング体験版/)).toBeVisible();
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '2' } });
  expect(screen.getByText('記録2')).toBeVisible();
  fireEvent.click(screen.getByText('スライド'));
  fireEvent.click(screen.getByText(/ブルース/));
  expect(screen.getByText('ガイドトーン')).toBeVisible();
  expect(screen.queryByRole('button', { name: /ガイドトーン/ })).toBeNull();
  fireEvent.click(screen.getByText('メッセージ'));
  expect(screen.getByText('回答例')).toBeVisible();
  expect(io.messages).not.toHaveBeenCalled();
  expect(io.onboarding).not.toHaveBeenCalled();
});

test('expired with stale rank sees own notes and history, without composer or unsend', async () => {
  io.rank = 'coaching';
  io.state = 'expired';
  io.load.mockResolvedValue({ ...view, archive: true, examples: [] });
  io.messages.mockResolvedValue([
    { id: 'a', sender_role: 'student', body: '過去の質問', created_at: '2026-10-10T12:00:00Z' },
    { id: 'b', sender_role: 'coach', body: '削除済み本文', deleted_at: '2026-11-01' },
  ]);
  openHub();
  expect(await screen.findByText('記録3')).toBeVisible();
  expect(screen.getByText('再開方法を見る')).toBeVisible();
  fireEvent.click(screen.getByText('メッセージ'));
  expect(await screen.findByText('過去の質問')).toBeVisible();
  expect(screen.queryByText('削除済み本文')).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.queryByText(/送信/)).toBeNull();
  expect(io.onboarding).not.toHaveBeenCalled();
});

test('admin-only catalog stays closed', async () => {
  io.audience = 'admins_only';
  openHub();
  await screen.findByText(/契約中の会員向け/);
  expect(io.load).not.toHaveBeenCalled();
});

test('failed lookup never substitutes a sample', async () => {
  io.failed = true;
  openHub();
  await screen.findByText('再試行');
  expect(io.load).not.toHaveBeenCalled();
  io.failed = false;
  fireEvent.click(screen.getByText('再試行'));
  expect(await screen.findByText(/コーチング体験版/)).toBeVisible();
});

test.each(['active', 'cancelled_but_active_until_end', 'payment_issue_with_access'])(
  '%s keeps the subscriber plan and skips the read-only request', async (state) => {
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
  expect(screen.queryByText(/コーチング体験版/)).toBeNull();
  expect(io.onboarding).not.toHaveBeenCalled();
});
