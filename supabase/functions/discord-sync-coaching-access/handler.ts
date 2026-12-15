import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { discordFetch } from "../_shared/discord.ts";
import {
  type DiaryServer, diaryRoles, isPrivateDiaryChannel, isSnowflake, resolveDiaryDestination,
} from "../_shared/coachingDiscordDiary.ts";

const env = (key: string) => Deno.env.get(key);
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
const readRoles = (x: unknown): unknown[] | null => {
  const roles = x !== null && typeof x === "object" ? (x as { roles?: unknown }).roles : null;
  return Array.isArray(roles) ? roles : null;
};

export async function handleCoachingAccessSync(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const secret = env("DISCORD_CRON_SECRET");
  if (!secret || req.headers.get("Authorization") !== `Bearer ${secret}`) return json({ error: "Unauthorized" }, 401);
  const token = env("DISCORD_BOT_TOKEN");
  const url = env("SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!token || !url || !key) return json({ error: "Not configured" }, 503);
  const db = createClient(url, key, { global: { fetch: (input, init) => fetch(input, {
    ...init, signal: AbortSignal.timeout(4500),
  }) } });
  const guilds = { ja: env("DISCORD_GUILD_ID_JA"), en: env("DISCORD_GUILD_ID_EN") };
  const channels = { ja: env("DISCORD_PRACTICE_CHANNEL_ID_JA"), en: env("DISCORD_PRACTICE_CHANNEL_ID_EN") };
  const deadline = Date.now() + 44000;

  async function run(server: DiaryServer) {
    const counts = { granted: 0, revoked: 0, confirmed: 0, errors: 0, deferred: 0, configured: false, safeChannel: false };
    const guildId = guilds[server];
    const roles = diaryRoles(server, env);
    const other = diaryRoles(server === "ja" ? "en" : "ja", env);
    if (!isSnowflake(guildId) || !roles || roles.learner === guildId ||
        guilds.ja === guilds.en || (other && other.learner === roles.learner)) return counts;
    counts.configured = true;
    function discord(path: string, method = "GET") {
      return discordFetch(path, { method, signal: AbortSignal.timeout(4500) }, token!);
    }
    const dest = resolveDiaryDestination({ guild_id: guildId, discord_user_id: guildId }, guilds, channels);
    const channel = dest ? await discord(`/channels/${dest.channelId}`).catch(() => null) : null;
    counts.safeChannel = !!dest && channel?.ok === true && isPrivateDiaryChannel(channel.body, dest, roles);
    const work = await db.rpc("coaching_discord_role_work", { p_guild: guildId, p_role: roles.learner });
    if (work.error || !Array.isArray(work.data)) return { ...counts, errors: 1 };

    for (const item of work.data) {
      if (Date.now() > deadline) { counts.deferred++; continue; }
      const id = item.discord_user_id;
      if (typeof id !== "string" || !isSnowflake(id)) { counts.errors++; continue; }
      const identity = { guild_id: guildId, discord_user_id: id, role_id: roles.learner };
      const eligibility = () => db.rpc("coaching_discord_identity_eligible", { p_guild: guildId, p_discord_user: id });
      const memberPath = `/guilds/${guildId}/members/${id}`;
      try {
        const pending = await db.from("coaching_discord_role_grants").upsert({
          ...identity, last_checked_at: new Date().toISOString(),
        }, { onConflict: "guild_id,discord_user_id,role_id" });
        if (pending.error) { counts.errors++; continue; }
        const member = await discord(memberPath);
        if (member.status === 429) { counts.deferred++; break; }
        if (member.status === 404) {
          // Unknown Member is final. Unknown Guild/role configuration is not.
          const body = member.body as { code?: unknown } | null;
          if (body?.code !== 10007) { counts.errors++; continue; }
          const current = await eligibility();
          if (current.error) { counts.errors++; continue; }
          if (current.data !== true) {
            const { error } = await db.from("coaching_discord_role_grants").delete().match(identity);
            if (error) counts.errors++;
          }
          continue;
        }
        const currentRoles = member.ok ? readRoles(member.body) : null;
        if (!currentRoles) { counts.errors++; continue; }
        const hasRole = currentRoles.includes(roles.learner);
        const current = await eligibility();
        if (current.error || typeof current.data !== "boolean") { counts.errors++; continue; }
        if (!current.data) {
          // Ineligible or unlinked: remove only our dedicated diary role.
          // A channel lookup outage alone never revokes an eligible member.
          if (hasRole) {
            const result = await discord(`${memberPath}/roles/${roles.learner}`, "DELETE");
            if (result.status === 429) { counts.deferred++; break; }
            if (!result.ok) { counts.errors++; continue; }
            counts.revoked++;
          }
          const { error } = await db.from("coaching_discord_role_grants").delete().match(identity);
          if (error) counts.errors++;
          continue;
        }
        if (!counts.safeChannel || (member.body as { pending?: boolean }).pending === true) {
          counts.deferred++;
          continue;
        }
        // The ledger already exists before the external write, including
        // ambiguous results, so later runs can remove orphaned access.
        if (hasRole) { counts.confirmed++; continue; }
        const fresh = await eligibility();
        if (fresh.error || fresh.data !== true) { counts.deferred++; continue; }
        const result = await discord(`${memberPath}/roles/${roles.learner}`, "PUT");
        if (result.status === 429) { counts.deferred++; break; }
        if (!result.ok) { counts.errors++; continue; }
        counts.granted++;
      } catch {
        counts.errors++;
      }
    }
    return counts;
  }
  const settled = await Promise.allSettled([run("ja"), run("en")]);
  const results = Object.fromEntries(settled.map((r, i) => [i === 0 ? "ja" : "en", r.status === "fulfilled" ? r.value : { errors: 1 }]));
  return json(results);
}
