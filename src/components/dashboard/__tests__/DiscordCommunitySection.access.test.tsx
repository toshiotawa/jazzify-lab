import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DiscordCommunitySection from '../DiscordCommunitySection';

const api = vi.hoisted(() => ({
  access: vi.fn<() => Promise<boolean>>(),
  membership: vi.fn<(id: string) => Promise<null>>(),
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('@/platform/supabaseDiscord', () => ({
  fetchMyDiscordAccess: api.access,
  fetchMyDiscordMembership: api.membership,
  startDiscordLink: vi.fn(),
}));
vi.mock('@/stores/toastStore', () => ({ useToast: () => api.toast }));
const section = (id = 'learner', token: string | null = 'session') => (
  <MemoryRouter>
    <DiscordCommunitySection isEnglishCopy userId={id} accessToken={token} />
  </MemoryRouter>
);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
describe('Discord community access', () => {
  it('shows the join button only when the server confirms Premium access', async () => {
    api.access.mockResolvedValue(true);
    api.membership.mockResolvedValue(null);
    render(section());
    expect(screen.queryByRole('button', { name: 'Join Discord Server' })).toBeNull();
    expect(await screen.findByRole('button', { name: 'Join Discord Server' })).toBeTruthy();
    expect(api.membership).toHaveBeenCalledWith('learner');
  });

  it('keeps Discord hidden when access is denied or cannot be verified', async () => {
    api.access.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('RPC unavailable'));
    const view = render(section());
    await waitFor(() => expect(api.access).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Members-only Discord Server')).toBeNull();
    view.rerender(section('other-user', 'another-session'));
    await waitFor(() => expect(api.access).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('Members-only Discord Server')).toBeNull();
    expect(api.membership).not.toHaveBeenCalled();
  });

  it('ignores a previous account’s in-flight access when the user changes', async () => {
    let previous!: (allowed: boolean) => void;
    api.access.mockImplementationOnce(() => new Promise(resolve => { previous = resolve; })).mockResolvedValueOnce(false);
    const view = render(section());
    await waitFor(() => expect(api.access).toHaveBeenCalledTimes(1));
    view.rerender(section('other-user', 'another-session'));
    await waitFor(() => expect(api.access).toHaveBeenCalledTimes(2));
    previous(true);
    expect(screen.queryByText('Members-only Discord Server')).toBeNull();
    expect(api.membership).not.toHaveBeenCalled();
  });
});
