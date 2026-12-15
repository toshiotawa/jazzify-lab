import { handleDiaryRequest } from "./handler.ts";

const uid = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const taskId = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
const discordId = "111111111111111111";
const guild = { ja: "222222222222222222", en: "333333333333333333" };
const channel = { ja: "444444444444444444", en: "555555555555555555" };
const learner = { ja: "666666666666666666", en: "777777777777777777" };
const botRole = { ja: "888888888888888888", en: "999999999999999999" };
const note = "Today I practiced @everyone and <@123456789012345678>.";

function assert(ok: unknown, description = "Assertion failed"): asserts ok {
  if (!ok) throw new Error(description);
}

Deno.test("coaching diary request: auth, own linked server, note checks, exclusions, dedupe and failure", async () => {
  const config = {
    SUPABASE_URL: "https://test-jazzify.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
    SUPABASE_ANON_KEY: "public-anon-key-test",
    DISCORD_GUILD_ID_JA: guild.ja,
    DISCORD_GUILD_ID_EN: guild.en,
    DISCORD_PRACTICE_CHANNEL_ID_JA: channel.ja,
    DISCORD_PRACTICE_CHANNEL_ID_EN: channel.en,
    DISCORD_COACHING_ROLE_ID_JA: learner.ja,
    DISCORD_COACHING_ROLE_ID_EN: learner.en,
    DISCORD_PRACTICE_BOT_ROLE_ID_JA: botRole.ja,
    DISCORD_PRACTICE_BOT_ROLE_ID_EN: botRole.en,
    DISCORD_BOT_TOKEN: "mock-bot",
  };
  const previous = Object.keys(config).map((key) => [key, Deno.env.get(key)] as const);
  for (const [key, value] of Object.entries(config)) Deno.env.set(key, value);
  const original = globalThis.fetch;
  let linked = true;
  let eligible = true;
  let holdsRole = true;
  let unsafeChannel = false;
  let memberPresent = true;
  let server: "ja" | "en" = "ja";
  let sends = 0;
  let willFail = false;
  let mismatchedGuild = false;
  let claimed: string | null = null;
  let taskMatches = true;
  let includeTasks = false;
  let taskTitleQueries = 0;
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const path = url.pathname;
    if (path === "/auth/v1/user") {
      return req.headers.get("Authorization") === "Bearer user-session"
        ? Response.json({ id: uid, app_metadata: {}, user_metadata: {} })
        : Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (path.endsWith("/rpc/coaching_discord_identity_eligible")) {
      const params = await req.json();
      assert(params.p_guild === guild[server] && params.p_discord_user === discordId);
      return Response.json(eligible);
    }
    if (path.endsWith("/discord_memberships")) {
      assert(url.searchParams.get("user_id") === `eq.${uid}`, "must query only authenticated user's membership");
      return Response.json(linked ? [{ guild_id: guild[server], discord_user_id: discordId }] : []);
    }
    if (path.endsWith("/coaching_day_tasks")) {
      assert(url.searchParams.get("user_id") === `eq.${uid}`, "must query only authenticated user's tasks");
      if (url.searchParams.has("day_id")) {
        taskTitleQueries++;
        assert(req.headers.get("Authorization") === "Bearer user-session");
        assert(url.searchParams.get("day_id") === "eq.today-task-id");
        assert(url.searchParams.get("task_type") === "neq.text_report");
        const projection = url.searchParams.get("select") ?? "";
        assert(!/rank|result|completed|note/.test(projection));
        return Response.json([{ task_type: "slide", title: "fallback", title_en: "fallback EN",
          slide: { title: "練習課題テスト", title_en: "Selected drill" } }]);
      }
      assert(url.searchParams.get("id") === `eq.${taskId}`);
      assert(url.searchParams.get("task_type") === "eq.text_report");
      assert(url.searchParams.get("is_completed") === "eq.true");
      return Response.json(taskMatches ? [{ completion_note: note, day_id: "today-task-id" }] : []);
    }
    if (path.endsWith("/coaching_discord_diary_posts")) {
      if (req.method === "POST") {
        const body = await req.json();
        assert(body.task_id === taskId);
        if (claimed) return Response.json([]);
        claimed = "unconfirmed";
        return Response.json([{ task_id: taskId }]);
      }
      if (req.method === "PATCH") {
        claimed = (await req.json()).status;
        return new Response(null, { status: 204 });
      }
      return Response.json([{ status: claimed }]);
    }
    if (url.hostname === "discord.com") {
      assert(req.headers.get("Authorization") === "Bot mock-bot");
      if (path.endsWith("/messages")) {
        assert(path.endsWith(`/channels/${channel[server]}/messages`), "must post only to the linked server's mapped channel");
        const payload = await req.json();
        assert(payload.content.endsWith(note), "only the saved note may be posted");
        assert(!payload.content.includes("arbitrary injected title"));
        assert(payload.content.includes("Selected drill") === includeTasks);
        assert(!payload.content.includes("secret-score-test"));
        assert(payload.allowed_mentions.parse.length === 0);
        assert(payload.flags === 4 && payload.enforce_nonce);
        sends++;
        return Response.json(willFail ? { error: "Forbidden" } : { id: "posted" }, { status: willFail ? 403 : 200 });
      }
      if (path.endsWith(`/members/${discordId}`)) {
        assert(path.endsWith(`/guilds/${guild[server]}/members/${discordId}`));
        return Response.json({ roles: holdsRole ? [learner[server]] : [], user: { username: "Learner" } }, { status: memberPresent ? 200 : 404 });
      }
      assert(path.endsWith(`/channels/${channel[server]}`));
      return Response.json({ id: channel[server], guild_id: mismatchedGuild ? guild.en : guild[server], type: 0,
        name: server === "ja" ? "練習日記" : "practice-log",
        permission_overwrites: [
          { id: guild[server], type: 0, allow: unsafeChannel ? "1024" : "0", deny: "1024" },
          { id: learner[server], type: 0, allow: "1024", deny: "0" },
          { id: botRole[server], type: 0, allow: "3072", deny: "0" },
        ] });
    }
    throw new Error("Unexpected test request");
  };

  const request = (body: unknown, token = "user-session") => handleDiaryRequest(new Request("https://test-jazzify.invalid/edge", {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
  const submit = (overrides = {}) => request({
    action: "share", task_id: taskId, note, destination: server, expected_channel_id: channel[server], ...overrides,
  });
  try {
    assert((await request({ action: "destination" }, "wrong")).status === 401);
    linked = false;
    assert((await (await request({ action: "destination" })).json()).destination === null);
    assert((await (await submit()).json()).status === "not_posted");
    linked = true;
    for (const fail of ["eligibility", "missing role", "public overwrite"]) {
      eligible = fail !== "eligibility";
      holdsRole = fail !== "missing role";
      unsafeChannel = fail === "public overwrite";
      assert((await (await request({ action: "destination" })).json()).destination === null, fail);
      assert((await (await submit()).json()).status === "not_posted", fail);
    }
    eligible = true; holdsRole = true; unsafeChannel = false;
    memberPresent = false;
    assert((await (await request({ action: "destination" })).json()).destination === null);
    assert((await (await submit()).json()).status === "not_posted");
    memberPresent = true;
    mismatchedGuild = true;
    assert((await (await submit()).json()).status === "not_posted");
    mismatchedGuild = false;
    taskMatches = false;
    assert((await (await submit()).json()).status === "not_posted");
    taskMatches = true;
    assert((await (await submit({ note: "different text" })).json()).status === "not_posted");
    assert((await (await submit({ expected_channel_id: channel.en })).json()).status === "not_posted");
    assert((await (await submit({ destination: "en" })).json()).status === "not_posted");
    assert((await (await request({ action: "destination" })).json()).destination.channelName === "練習日記");
    assert(sends === 0);
    const concurrent = await Promise.all([submit(), submit()]);
    assert((await Promise.all(concurrent.map((res) => res.json()))).some(({ status }) => status === "posted"));
    assert(Number(sends) === 1, "concurrent retry must not duplicate a post");
    assert((await (await submit()).json()).status === "posted");
    assert(Number(sends) === 1);
    assert(taskTitleQueries === 0, "by default the task list must not be read or shared");
    claimed = null;
    server = "en";
    includeTasks = true;
    assert((await (await request({ action: "destination" })).json()).destination.channelName === "practice-log");
    assert((await (await submit({ include_practice_tasks: true, practice_task_names: ["arbitrary injected title"] })).json()).status === "posted");
    assert(Number(taskTitleQueries) === 1);
    assert(Number(sends) === 2);
    claimed = null;
    includeTasks = false;
    willFail = true;
    assert((await (await submit({ include_practice_tasks: "true" })).json()).status === "not_posted");
    assert(Number(taskTitleQueries) === 1);
    assert(Number(sends) === 3);
  } finally {
    globalThis.fetch = original;
    for (const [key, value] of previous) {
      if (value === undefined) Deno.env.delete(key);
      else Deno.env.set(key, value);
    }
  }
});
