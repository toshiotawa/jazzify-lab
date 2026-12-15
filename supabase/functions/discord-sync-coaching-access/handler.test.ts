import { handleCoachingAccessSync } from "./handler.ts";

Deno.test("coaching role sync applies only a private configured role, and revokes removed eligibility", async () => {
  const guild = "111111111111111111", role = "222222222222222222", bot = "333333333333333333";
  const channel = "444444444444444444", user = "555555555555555555";
  const env = {
    SUPABASE_URL: "https://training.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
    DISCORD_BOT_TOKEN: "mock", DISCORD_CRON_SECRET: "test-secret",
    DISCORD_GUILD_ID_JA: guild, DISCORD_PRACTICE_CHANNEL_ID_JA: channel,
    DISCORD_COACHING_ROLE_ID_JA: role, DISCORD_PRACTICE_BOT_ROLE_ID_JA: bot,
  };
  const changes: string[] = [];
  let eligible = true, assigned = false, tracked = false, open = false, guildOffline = false, memberGone = false;
  const previous = Object.keys(env).map((k) => [k, Deno.env.get(k)] as const);
  const old = globalThis.fetch;
  const require = (b: unknown) => { if (!b) throw new Error("test assertion failed"); };
  for (const [k,v] of Object.entries(env)) Deno.env.set(k,v);
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (url.hostname === "discord.com") {
      require(req.headers.get("Authorization") === "Bot mock");
      if (url.pathname.endsWith("/channels/" + channel)) {
        if (guildOffline) return Response.json({}, { status: 503 });
        return Response.json({ id: channel, guild_id: guild, type: 0, permission_overwrites: [
          { id: guild, type: 0, deny: open ? "0" : "1024", allow: "0" },
          { id: role, type: 0, deny: "0", allow: "1024" },
          { id: bot, type: 0, deny: "0", allow: "3072" },
        ] });
      }
      if (url.pathname.endsWith(`/guilds/${guild}/members/${user}`)) {
        return memberGone ? Response.json({ code: 10007 }, { status: 404 }) : Response.json({ roles: assigned ? [role] : [] });
      }
      require(url.pathname.endsWith(`/guilds/${guild}/members/${user}/roles/${role}`));
      require(tracked);
      changes.push(req.method);
      assigned = req.method === "PUT";
      return new Response(null, { status: 204 });
    }
    if (url.pathname.endsWith("/coaching_discord_role_work")) {
      return Response.json(eligible || tracked ? [{ discord_user_id: user, eligible }] : []);
    }
    if (url.pathname.endsWith("/coaching_discord_identity_eligible")) return Response.json(eligible);
    if (url.pathname.endsWith("/coaching_discord_role_grants")) {
      tracked = req.method === "POST";
      return new Response(null, { status: 204 });
    }
    throw new Error("Unexpected test request");
  };

  try {
    const run = async () => (await handleCoachingAccessSync(new Request("https://training.invalid", {
      method: "POST", headers: { Authorization: "Bearer test-secret" },
    }))).json();
    require((await handleCoachingAccessSync(new Request("https://training.invalid", { method: "POST" }))).status === 401);
    open = true;
    require((await run()).ja.granted === 0 && changes.length === 0);
    open = false;
    require((await run()).ja.granted === 1 && changes.join() === "PUT");
    require((await run()).ja.confirmed === 1 && changes.join() === "PUT");
    guildOffline = true;
    require((await run()).ja.deferred === 1 && changes.join() === "PUT");
    eligible = false;
    require((await run()).ja.revoked === 1 && changes.join() === "PUT,DELETE" && !tracked);
    guildOffline = false;
    eligible = true;
    require((await run()).ja.granted === 1);
    memberGone = true;
    eligible = false;
    await run();
    require(!tracked && changes.join() === "PUT,DELETE,PUT");
  } finally {
    globalThis.fetch = old;
    for (const [k, oldValue] of previous) {
      if (oldValue === undefined) Deno.env.delete(k);
      else Deno.env.set(k, oldValue);
    }
  }
});
