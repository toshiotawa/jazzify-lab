import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  readDiscordEnv,
  removeGuildMember,
  sleepMs,
} from "../_shared/discord.ts";

/**
 * 有料会員 Discord 同期バッチ
 * - 有効なプレミアム資格がない非 admin の連携ユーザーを Discord から退出
 * - 実行スケジュール: 毎日 18:00 UTC / JST 03:00 (Supabase Dashboard Cron で設定)
 * - Authorization: Bearer <DISCORD_CRON_SECRET>
 */
export async function handleDiscordMemberSync(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const cronSecret = Deno.env.get("DISCORD_CRON_SECRET") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const authHeader = req.headers.get("Authorization") ?? "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";

  if (!cronSecret || !serviceRoleKey || bearer !== cronSecret) {
    return new Response("Unauthorized", { status: 401 });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    serviceRoleKey,
  );

  const config = readDiscordEnv();

  const { data: memberships, error: fetchError } = await supabase
    .from("discord_memberships")
    .select("user_id, discord_user_id, guild_id");

  if (fetchError) {
    return new Response(JSON.stringify({ error: "Failed to fetch memberships" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const accessByUser = new Map<string, boolean>();
  const rows = memberships ?? [];
  for (let i = 0; i < rows.length; i += 100) {
    const { data, error } = await supabase.rpc("discord_memberships_access", {
      p_user_ids: rows.slice(i, i + 100).map((row) => row.user_id),
    });
    if (error || !Array.isArray(data)) {
      return new Response(JSON.stringify({ error: "Failed to verify Discord access; no members removed" }), {
        status: 503, headers: { "Content-Type": "application/json" },
      });
    }
    for (const row of data) {
      if (typeof row.user_id === "string" && typeof row.allowed === "boolean") {
        accessByUser.set(row.user_id, row.allowed);
      }
    }
  }

  let kicked = 0;
  let checked = 0;
  let errors = 0;

  for (const row of rows) {
    // Never remove anyone without an explicit answer, or from an unrelated guild.
    const allowed = accessByUser.get(row.user_id);
    if (allowed === undefined || (row.guild_id !== config.guildIdJa && row.guild_id !== config.guildIdEn)) {
      errors += 1;
      continue;
    }
    if (!allowed) {
      // A purchase can complete while the batch is in flight. Confirm immediately before removal.
      const verified = await supabase.rpc("discord_may_join", { p_user_id: row.user_id });
      if (verified.error || verified.data !== false) {
        if (verified.error || verified.data !== true) errors += 1;
        else checked += 1;
        continue;
      }
      let result = await removeGuildMember(
        config.botToken,
        row.guild_id,
        row.discord_user_id,
      );

      if (result.status === 429 && result.retryAfterSeconds) {
        await sleepMs(result.retryAfterSeconds * 1000);
        result = await removeGuildMember(
          config.botToken,
          row.guild_id,
          row.discord_user_id,
        );
      }

      if (result.ok || result.status === 404) {
        const { error: deleteError } = await supabase
          .from("discord_memberships")
          .delete()
          .eq("user_id", row.user_id)
          .eq("guild_id", row.guild_id)
          .eq("discord_user_id", row.discord_user_id);

        if (deleteError) {
          errors += 1;
        } else {
          kicked += 1;
        }
      } else {
        errors += 1;
      }
      continue;
    }

    const { error: touchError } = await supabase
      .from("discord_memberships")
      .update({ last_checked_at: new Date().toISOString() })
      .eq("user_id", row.user_id);

    if (touchError) {
      errors += 1;
    } else {
      checked += 1;
    }
  }

  return new Response(JSON.stringify({
    kicked,
    checked,
    errors,
    total: (memberships ?? []).length,
  }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
