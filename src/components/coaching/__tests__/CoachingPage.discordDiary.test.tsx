// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import CoachingPage from '@/components/coaching/CoachingPage';

const io = vi.hoisted(() => ({
  locale: 'ja', eligible: vi.fn(), save: vi.fn(), share: vi.fn(), tasks: vi.fn(),
}));
vi.mock('@/hooks/useAppRouteOpen', () => ({ useAppRouteOpen: () => true }));
vi.mock('@/stores/authStore', () => ({ useAuthStore: () => ({
  profile: { id: 'qa', rank: 'coaching', country: io.locale === 'ja' ? 'JP' : 'US',
    preferred_locale: io.locale, timezone: 'Asia/Tokyo' },
}) }));
vi.mock('@/stores/geoStore', () => ({ useGeoStore: () => 'JP' }));
vi.mock('@/platform/supabaseCoaching', () => ({
  fetchOwnCoachingEntitlementState: async () => ({ failed: false, entitlementState: 'active' }),
}));
vi.mock('@/platform/supabaseCoachingHub', () => ({
  fetchCoachingSlideCatalogAudience: async () => 'subscribers',
  ensureCoachingOnboarding: async () => {},
  fetchCoachingCycles: async () => [{ id: 'block-1', status: 'active', cycle_number: 1, title: 'ガイドトーン', title_en: 'Guide tones' }],
  fetchCoachingDaysForUser: async () => [{ id: 'first', cycle_id: 'block-1', day_number: 1,
    scheduled_date: '2026-01-01', title: 'はじめの課題', title_en: 'First step',
    coach_message: '', coach_message_en: '', is_completed: false, completion_status: 'incomplete' }],
  fetchCoachingDayTasks: io.tasks,
  recordCoachingDayTaskClear: io.save,
}));
vi.mock('@/platform/supabaseDiscord', () => ({
  fetchMyPracticeDiaryDestination: io.eligible,
  shareCoachingPracticeNote: io.share,
  startDiscordLink: vi.fn(),
}));
vi.mock('@/components/ui/GameHeader', () => ({ default: () => null }));
vi.mock('@/components/coaching/trial/CoachingTrialInputMethod', () => ({
  default: () => null,
}));
vi.mock('@/components/coaching/CoachingSlidesPanel', () => ({ default: () => null }));
vi.mock('@/components/coaching/CoachingMessagesPanel', () => ({ default: () => null }));
vi.mock('@/utils/coachingTaskClearBridge', () => ({ consumePendingCoachingStepCelebration: () => null }));

const ja = { server: 'ja', channelId: '111111111111111111', channelName: '練習日記' };
const en = { server: 'en', channelId: '222222222222222222', channelName: 'practice-log' };
const practiceTask = {
  id: 'note-1', day_id: 'first', task_type: 'text_report', order_index: 1,
  launch_config: {}, completion_note: '', is_completed: false,
};
const playingTask = {
  ...practiceTask, id: 'playing-task', task_type: 'slide', order_index: 0,
  slide_title: 'ガイドトーンの課題', slide_title_en: 'Guide-tone drill',
  launch_config: {}, is_completed: true, best_rank: 'secret-score-test',
};
beforeEach(() => {
  io.locale = 'ja';
  io.eligible.mockReset().mockResolvedValue(ja);
  io.share.mockReset().mockResolvedValue('posted');
  io.tasks.mockReset().mockResolvedValue([playingTask, practiceTask]);
  io.save.mockReset().mockImplementation(async () => {
    io.tasks.mockResolvedValue([playingTask, { ...practiceTask, is_completed: true, completion_note: 'guide tone practice today' }]);
    return { ok: true };
  });
});
afterEach(cleanup);

const openPlan = () => render(<MemoryRouter initialEntries={['/main/coaching']}><CoachingPage /></MemoryRouter>);
const typeNote = async (value = '  guide tone practice today  ') => {
  // The plan contains desktop and mobile layouts; only one is CSS-visible in the browser.
  const fields = await screen.findAllByRole('textbox');
  fireEvent.change(fields[0]!, { target: { value } });
};
const matchingBox = () => screen.findAllByRole('checkbox', { name: /練習メモをDiscord|Also post this note/ });
const taskBox = () => screen.findAllByRole('checkbox', { name: /練習課題もDiscord|Also send today/ });
const clickSubmit = () => fireEvent.click(screen.getAllByRole('button', { name: /完了報告する|Submit note/ })[0]!);

test('linked users get a checked sharing option; app saves before the Discord share', async () => {
  openPlan();
  const [checkbox] = await matchingBox();
  expect(checkbox).toBeChecked();
  expect(checkbox).toHaveAccessibleName(/#練習日記/);
  expect((await taskBox())[0]).not.toBeChecked();
  await typeNote();
  clickSubmit();
  await waitFor(() => expect(io.share).toHaveBeenCalledWith('note-1', 'guide tone practice today', ja, false));
  expect(io.save).toHaveBeenCalledWith('note-1', 'done', { note: 'guide tone practice today' });
  expect(io.save.mock.invocationCallOrder[0]).toBeLessThan(io.share.mock.invocationCallOrder[0]!);
  expect((await screen.findAllByRole('status')).some((e) => e.textContent?.includes('Discordにも投稿しました'))).toBe(true);
});

test('unchecking submits only in the app', async () => {
  openPlan();
  const [checkbox] = await matchingBox();
  fireEvent.click(checkbox!);
  expect(checkbox).not.toBeChecked();
  expect(screen.queryByRole('checkbox', { name: /練習課題もDiscord/ })).toBeNull();
  await typeNote();
  clickSubmit();
  await waitFor(() => expect(io.save).toHaveBeenCalled());
  expect(io.share).not.toHaveBeenCalled();
});

test('unlinked users see a Discord connect button instead of sharing options', async () => {
  io.eligible.mockResolvedValue(null);
  openPlan();
  await typeNote();
  expect(screen.queryByRole('checkbox', { name: /Discord/ })).toBeNull();
  expect((await screen.findAllByRole('button', { name: /Discordに連携して受講生と交流|Connect Discord/ })).length).toBeGreaterThan(0);
  const [tasks] = await screen.findAllByLabelText('この日の練習課題');
  expect(within(tasks!).getByText('ガイドトーンの課題')).toBeInTheDocument();
  expect(tasks).not.toHaveTextContent(/secret-score-test|○|合格|不合格|ランク/);
  clickSubmit();
  await waitFor(() => expect(io.save).toHaveBeenCalled());
  expect(io.share).not.toHaveBeenCalled();
});

test('English UI names its channel and a Discord failure does not undo a saved report', async () => {
  io.locale = 'en';
  io.eligible.mockResolvedValue(en);
  io.share.mockResolvedValue('not_posted');
  openPlan();
  const [checkbox] = await matchingBox();
  expect(checkbox).toHaveAccessibleName(/#practice-log/);
  await typeNote();
  clickSubmit();
  await waitFor(() => expect(io.share).toHaveBeenCalledWith('note-1', 'guide tone practice today', en, false));
  expect((await screen.findAllByRole('status')).some((e) => e.textContent?.includes('Practice note saved. It was not posted to Discord.'))).toBe(true);
});

test('a failed app save never posts to Discord', async () => {
  io.save.mockRejectedValue(new Error('network failure'));
  openPlan();
  await matchingBox();
  await typeNote();
  clickSubmit();
  expect((await screen.findAllByText('完了報告の送信に失敗しました。')).length).toBeGreaterThan(0);
  expect(io.share).not.toHaveBeenCalled();
});

test('checking the separate daily tasks option requests task names with the report', async () => {
  openPlan();
  const [extra] = await taskBox();
  fireEvent.click(extra!);
  expect(extra).toBeChecked();
  await typeNote();
  clickSubmit();
  await waitFor(() => expect(io.share).toHaveBeenCalledWith('note-1', 'guide tone practice today', ja, true));
});
