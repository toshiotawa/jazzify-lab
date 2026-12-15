import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { discordFetch } from "../_shared/discord.ts";
import {
  diaryMessage, diaryRoles, isPrivateDiaryChannel, resolveDiaryDestination, type DiaryStatus,
} from "../_shared/coachingDiscordDiary.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const response = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { ...cors, "Cache-Control": "no-store" } });
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const safeObject = (x: unknown): Record<string, unknown> =>
  x !== null && typeof x === "object" ? x as Record<string, unknown> : {};

export async function handleDiaryRequest(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);

  const token = req.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return response({ error: "Unauthorized" }, 401);
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const db = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
  const { data: { user }, error: authError } = await db.auth.getUser(token);
  if (authError || !user) return response({ error: "Unauthorized" }, 401);

  const body = await req.json().then(safeObject, () => ({} as Record<string, unknown>));
  if (body.action !== "destination" && body.action !== "share") return response({ error: "Invalid request" }, 400);
  const noDestination = () => response(body.action === "destination" ? { destination: null } : { status: "not_posted" });
  try {
    const { data: membership, error } = await db.from("discord_memberships")
      .select("guild_id,discord_user_id").eq("user_id", user.id).maybeSingle();
    if (error) return noDestination();
    const destination = resolveDiaryDestination(
      membership,
      { ja: Deno.env.get("DISCORD_GUILD_ID_JA"), en: Deno.env.get("DISCORD_GUILD_ID_EN") },
      { ja: Deno.env.get("DISCORD_PRACTICE_CHANNEL_ID_JA"), en: Deno.env.get("DISCORD_PRACTICE_CHANNEL_ID_EN") },
    );
    const bot = Deno.env.get("DISCORD_BOT_TOKEN");
    if (!destination || !bot || !membership) return noDestination();

    const roles = diaryRoles(destination.server, (key) => Deno.env.get(key));
    if (!roles) return noDestination();
    const entitlement = () => db.rpc("coaching_discord_identity_eligible", {
      p_guild: destination.guildId, p_discord_user: membership.discord_user_id,
    });
    const eligibility = await entitlement();
    if (eligibility.error || eligibility.data !== true) return noDestination();

    let ownedNote: { taskId: string; note: string; dayId: string } | null = null;
    if (body.action === "share") {
      if (body.destination !== destination.server || body.expected_channel_id !== destination.channelId || typeof body.task_id !== "string" ||
          !uuid.test(body.task_id) || typeof body.note !== "string" || (!body.note.trim() && body.include_practice_tasks !== true)) return noDestination();

      const taskId = body.task_id.toLowerCase();
      const { data: task, error: taskError } = await db.from("coaching_day_tasks")
        .select("completion_note,day_id").eq("id", taskId).eq("user_id", user.id)
        .eq("task_type", "text_report").eq("is_completed", true).maybeSingle();
      if (taskError || !task || body.note !== task.completion_note) return noDestination();
      ownedNote = { taskId, note: task.completion_note, dayId: task.day_id };
    }

    const [channel, member] = await Promise.all([
      discordFetch(`/channels/${destination.channelId}`, { method: "GET", signal: AbortSignal.timeout(5000) }, bot),
      discordFetch(`/guilds/${destination.guildId}/members/${membership.discord_user_id}`,
        { method: "GET", signal: AbortSignal.timeout(5000) }, bot),
    ]);
    const channelData = safeObject(channel.body);
    const memberDetails = safeObject(member.body);
    const memberRoles = memberDetails.roles;
    if (!channel.ok || !isPrivateDiaryChannel(channel.body, destination, roles) || !member.ok ||
        memberDetails.pending === true || !Array.isArray(memberRoles) || !memberRoles.includes(roles.learner)) return noDestination();

    if (body.action === "destination") return response({
      destination: {
        server: destination.server,
        channelId: destination.channelId,
        channelName: typeof channelData.name === "string" ? channelData.name : null,
      },
    });

    if (!ownedNote) return noDestination();
    const { taskId, note, dayId } = ownedNote;

    // Keep the same row-level visibility as the submitting user, including
    // the selected slide title. This query never fetches ranks or results.
    let practiceTaskNames: string[] = [];
    if (body.include_practice_tasks === true) {
      const learnerDb = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      const { data: practiceTasks, error: practiceTasksError } = await learnerDb.from("coaching_day_tasks")
        .select("task_type,title,title_en,slide:coaching_slides(title,title_en)")
        .eq("day_id", dayId).eq("user_id", user.id).neq("task_type", "text_report")
        .order("order_index").order("id");
      if (practiceTasksError) return noDestination();
      practiceTaskNames = (practiceTasks ?? []).map((row) => {
        const slide = safeObject(Array.isArray(row.slide) ? row.slide[0] : row.slide);
        const localizedTitle = (item: Record<string, unknown>) => {
          const choices = destination.server === "en" ? [item.title_en, item.title] : [item.title];
          return choices.find((title): title is string => typeof title === "string" && title.trim().length > 0) ?? "";
        };
        return (row.task_type === "slide" ? localizedTitle(slide) : "") || localizedTitle(row);
      });
    }
    const memberData = safeObject(member.body);
    const account = safeObject(memberData.user);
    const name = [memberData.nick, account.global_name, account.username].find((value): value is string => typeof value === "string" && value.length > 0);
    const payload = diaryMessage(destination.server, name ?? "", note, taskId, practiceTaskNames);
    if (!payload) return noDestination();

    const freshEligibility = await entitlement();
    if (freshEligibility.error || freshEligibility.data !== true) return noDestination();
    const { data: claim, error: claimError } = await db.from("coaching_discord_diary_posts")
      .upsert({ task_id: taskId }, { onConflict: "task_id", ignoreDuplicates: true }).select("task_id");
    if (claimError) return response({ status: "unconfirmed" });
    if (!claim?.length) {
      const { data: existing } = await db.from("coaching_discord_diary_posts").select("status").eq("task_id", taskId).maybeSingle();
      return response({ status: existing?.status ?? "unconfirmed" });
    }

    let status: DiaryStatus = "unconfirmed";
    try {
      const sent = await discordFetch(`/channels/${destination.channelId}/messages`, {
        method: "POST", signal: AbortSignal.timeout(5000), body: JSON.stringify(payload),
      }, bot);
      if (sent.ok) status = "posted";
      else if (sent.status >= 400 && sent.status < 500) status = "not_posted";
    } catch {
      // The request may have reached Discord before the connection timed out.
    }
    await db.from("coaching_discord_diary_posts").update({ status }).eq("task_id", taskId);
    return response({ status });
  } catch {
    return response(body.action === "destination" ? { destination: null } : { status: "unconfirmed" });
  }
}
