import { handleDiscordLinkStart } from "../discord-link-start/handler.ts";
import { handleDiscordOAuthCallback } from "../discord-oauth-callback/handler.ts";
import { handleDiscordMemberSync } from "../discord-sync-members/handler.ts";

Deno.test("server join and retention use Premium, not Coaching; access errors never remove users", async () => {
  const user = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
  const config = {
    SUPABASE_URL: "https://test.invalid", SUPABASE_SERVICE_ROLE_KEY: "mock-service",
    DISCORD_CRON_SECRET: "mock-cron", DISCORD_CLIENT_ID: "app", DISCORD_CLIENT_SECRET: "test",
    DISCORD_BOT_TOKEN: "mock", DISCORD_GUILD_ID_JA: "111", DISCORD_GUILD_ID_EN: "222",
    DISCORD_REDIRECT_URI: "https://test.invalid/callback", APP_BASE_URL: "https://test.invalid",
  };
  const auth = { Authorization: "Bearer user-token", "Content-Type": "application/json" };
  const oldEnv = Object.keys(config).map((k) => [k, Deno.env.get(k)] as const);
  for (const [k,v] of Object.entries(config)) Deno.env.set(k,v);
  const old = globalThis.fetch;
  let joined = 0, removed = 0, stateWrites = 0, mayJoin: boolean | null = true, batch: boolean | null = true;
  const check = (ok: unknown) => { if (!ok) throw new Error("Discord premium flow assertion failed"); };
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const p = url.pathname;
    if (url.hostname === "discord.com") {
      if (p.endsWith("/oauth2/token")) return Response.json({ access_token: "oauth" });
      if (p.endsWith("/users/@me")) return Response.json({ id: "discord-user", username: "Learner" });
      check(p.endsWith("/guilds/111/members/discord-user"));
      check(req.headers.get("Authorization") === "Bot mock");
      if (req.method === "PUT") joined++;
      else if (req.method === "DELETE") removed++;
      else throw new Error("Unintended Discord operation");
      return new Response(null, { status: 204 });
    }
    if (p === "/auth/v1/user") return Response.json({ id: user, app_metadata: {}, user_metadata: {} });
    if (p.endsWith("/rpc/discord_may_join")) {
      check((await req.json()).p_user_id === user);
      return mayJoin === null ? Response.json({ message: "RPC down" }, { status: 503 }) : Response.json(mayJoin);
    }
    if (p.endsWith("/rpc/discord_memberships_access")) {
      check((await req.json()).p_user_ids[0] === user);
      return batch === null ? Response.json({ message: "RPC down" }, { status: 503 }) :
        Response.json([{ user_id: user, allowed: batch }]);
    }
    if (p.endsWith("/discord_oauth_states")) {
      if (req.method === "POST") stateWrites++;
      return req.method === "GET" ? Response.json([{ user_id: user, guild_id: "111", expires_at: "2099-01-01T00:00:00Z" }]) :
        new Response(null, { status: 204 });
    }
    if (p.endsWith("/discord_memberships")) {
      return req.method === "GET" ? Response.json([{ user_id: user, guild_id: "111", discord_user_id: "discord-user" }]) :
        new Response(null, { status: 204 });
    }
    throw new Error("Unexpected HTTP request in premium flow test");
  };

  const start = () => handleDiscordLinkStart(new Request("https://test.invalid/start", {
    method: "POST", headers: auth, body: JSON.stringify({ locale: "ja" }),
  }));
  const callback = () => handleDiscordOAuthCallback(new Request("https://test.invalid/callback?code=TEST&state=TEST"));
  const sync = () => handleDiscordMemberSync(new Request("https://test.invalid/sync", {
    method: "POST", headers: { Authorization: "Bearer mock-cron" },
  }));
  try {
    // A confirmed entitlement may remain valid after a cached-rank delay.
    check((await start()).status === 200 && stateWrites === 1);
    check((await callback()).headers.get("Location")?.endsWith("discord=joined") && joined === 1);
    check((await (await sync()).json()).checked === 1 && removed === 0);
    // Coaching alone never gives base access, at start or during OAuth.
    mayJoin = false;
    check((await start()).status === 403 && stateWrites === 1);
    check((await callback()).headers.get("Location")?.endsWith("discord=error") && joined === 1);
    batch = null;
    check((await sync()).status === 503 && removed === 0);
    batch = false; mayJoin = null;
    check((await (await sync()).json()).errors === 1 && removed === 0);
    mayJoin = true;
    check((await (await sync()).json()).checked === 1 && removed === 0);
    mayJoin = false;
    check((await (await sync()).json()).kicked === 1 && removed === 1);
  } finally {
    globalThis.fetch = old;
    for (const [k,v] of oldEnv) { if (v === undefined) Deno.env.delete(k); else Deno.env.set(k,v); }
  }
});
