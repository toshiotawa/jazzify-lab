export type DiaryServer = 'ja' | 'en';
export type DiaryStatus = 'posted' | 'not_posted' | 'unconfirmed';
export interface DiaryMembership { guild_id: string; discord_user_id: string }
export interface DiaryDestination { server: DiaryServer; guildId: string; channelId: string }

export const isSnowflake = (value: string | undefined): value is string => /^\d{17,20}$/.test(value ?? '');

export function resolveDiaryDestination(
  membership: DiaryMembership | null,
  guilds: Readonly<Record<DiaryServer, string | undefined>>,
  channels: Readonly<Record<DiaryServer, string | undefined>>,
): DiaryDestination | null {
  if (!membership || !isSnowflake(membership.discord_user_id) || guilds.ja === guilds.en) return null;
  const server = membership.guild_id === guilds.ja ? 'ja' : membership.guild_id === guilds.en ? 'en' : null;
  if (!server) return null;
  const channelId = channels[server];
  if (!isSnowflake(channelId) || channels.ja === channels.en) return null;
  return { server, guildId: membership.guild_id, channelId };
}

export function diaryMessage(
  server: DiaryServer, nickname: string, note: string, taskId: string, practiceTaskNames: readonly string[],
) {
  // Do not post coach comments, app identifiers, or links back to private reports.
  const name = nickname.replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, 80)
    .replace(/[\\*_`~|>#\[\]<@]/g, '\\$&');
  const heading = server === 'ja' ? '練習日記' : 'Practice diary';
  const taskHeading = server === 'ja' ? 'この日の練習課題' : 'Practice tasks for this day';
  const taskNames = practiceTaskNames
    .map((title) => title.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().replace(/[\\*_`~|>#\[\]<@]/g, '\\$&'))
    .filter(Boolean);
  const tasks = taskNames.length ? `**${taskHeading}**\n${taskNames.map((title) => `• ${title}`).join('\n')}\n\n` : '';
  const content = `**${heading}｜${name || 'Jazzify'}**\n${tasks}${note}`;
  if ((!note.trim() && taskNames.length === 0) || content.length > 2000) return null;
  return {
    content,
    allowed_mentions: { parse: [], replied_user: false },
    flags: 4, // Suppress embeds for links in the user's note.
    nonce: taskId.replace(/-/g, '').slice(0, 25),
    enforce_nonce: true,
  };
}
