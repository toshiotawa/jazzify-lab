import { getSupabaseClient } from '@/platform/supabaseClient';
import type { AppLocale } from '@/i18n/locales';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;

export interface DiscordMembership {
  user_id: string;
  discord_user_id: string;
  guild_id: string;
  joined_at: string;
  last_checked_at: string | null;
}

export async function fetchMyDiscordAccess(): Promise<boolean> {
  const { data, error } = await getSupabaseClient().rpc('caller_can_access_discord');
  if (error) throw error;
  return data === true;
}

export async function startDiscordLink(
  accessToken: string,
  locale: AppLocale,
): Promise<string> {
  const res = await fetch(`${supabaseUrl}/functions/v1/discord-link-start`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ locale }),
  });

  if (!res.ok) {
    const payload = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(payload.error ?? 'Failed to start Discord link');
  }

  const payload = await res.json() as { authorize_url?: string };
  if (!payload.authorize_url) {
    throw new Error('Missing Discord authorize URL');
  }

  return payload.authorize_url;
}

export async function fetchMyDiscordMembership(
  userId: string,
): Promise<DiscordMembership | null> {
  const { data, error } = await getSupabaseClient()
    .from('discord_memberships')
    .select('user_id, discord_user_id, guild_id, joined_at, last_checked_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

export interface PracticeDiaryDestination { server: 'ja' | 'en'; channelId: string; channelName: string }
export type PracticeDiaryStatus = 'posted' | 'not_posted' | 'unconfirmed';

export async function fetchMyPracticeDiaryDestination(): Promise<PracticeDiaryDestination | null> {
  const { data, error } = await getSupabaseClient().functions.invoke('coaching-discord-diary', {
    body: { action: 'destination' },
  });
  if (error) return null;
  const destination = data?.destination;
  return (destination?.server === 'ja' || destination?.server === 'en') &&
    typeof destination.channelId === 'string' && typeof destination.channelName === 'string'
    ? destination : null;
}

export async function shareCoachingPracticeNote(
  taskId: string, note: string, destination: PracticeDiaryDestination, includePracticeTasks: boolean,
): Promise<PracticeDiaryStatus> {
  try {
    const { data, error } = await getSupabaseClient().functions.invoke('coaching-discord-diary', {
      body: { action: 'share', task_id: taskId, note, destination: destination.server, expected_channel_id: destination.channelId, include_practice_tasks: includePracticeTasks },
    });
    if (!error && (data?.status === 'posted' || data?.status === 'not_posted')) return data.status;
  } catch {
    // App submission is already saved. The Discord result is unknown.
  }
  return 'unconfirmed';
}
