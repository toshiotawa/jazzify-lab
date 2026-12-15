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

export function diaryRoles(server: DiaryServer, env: (key: string) => string | undefined) {
  const suffix = server.toUpperCase();
  const learner = env(`DISCORD_COACHING_ROLE_ID_${suffix}`);
  const bot = env(`DISCORD_PRACTICE_BOT_ROLE_ID_${suffix}`);
  return isSnowflake(learner) && isSnowflake(bot) && learner !== bot ? { learner, bot } : null;
}

const viewChannel = (permission: unknown): boolean => typeof permission === "string"
  && /^\d{1,30}$/.test(permission) && (BigInt(permission) & 1024n) !== 0n;

export function isPrivateDiaryChannel(
  value: unknown, destination: DiaryDestination, roles: { learner: string; bot: string },
): boolean {
  if (!value || typeof value !== "object") return false;
  const raw = value as Record<string, unknown>;
  if (raw.id !== destination.channelId || raw.guild_id !== destination.guildId || raw.type !== 0
    || !Array.isArray(raw.permission_overwrites) || roles.learner === destination.guildId || roles.bot === destination.guildId)
    return false;
  const overwrites = raw.permission_overwrites as Array<{ id?: unknown; type?: unknown; allow?: unknown; deny?: unknown }>;
  if (overwrites.some((r) => !r || typeof r !== "object")) return false;
  const find = (id: string) => overwrites.find((r) => r.id === id && r.type === 0);
  const everyone = find(destination.guildId);
  const learner = find(roles.learner);
  const bot = find(roles.bot);
  return !!everyone && viewChannel(everyone.deny) && !viewChannel(everyone.allow)
    && !!learner && viewChannel(learner.allow) && !viewChannel(learner.deny)
    && !!bot && viewChannel(bot.allow) && !viewChannel(bot.deny)
    && overwrites.every((r) => !viewChannel(r.allow) || (r.type === 0 && (r.id === roles.learner || r.id === roles.bot)));
}
