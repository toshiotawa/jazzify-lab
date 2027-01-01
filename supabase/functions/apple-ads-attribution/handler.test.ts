import {
  type AppleAdsAttributionInsert,
  type AppleAdsAttributionRow,
  type AttributionStore,
  handleAppleAdsAttributionRequest,
} from "./handler.ts";

function assert(condition: unknown, message = "Assertion failed"): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function assertEquals<T>(actual: T, expected: T, message?: string): void {
  if (actual !== expected) {
    throw new Error(
      `${message ? `${message}: ` : ""}expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

class InMemoryAttributionStore implements AttributionStore {
  rows = new Map<string, AppleAdsAttributionRow>();
  users = new Map<string, string>();
  failNextFind = false;
  failNextInsert = false;

  async getUserFromJwt(jwt: string): Promise<{ id: string } | null> {
    const id = this.users.get(jwt);
    return id ? { id } : null;
  }

  async findByClientId(clientId: string) {
    if (this.failNextFind) {
      this.failNextFind = false;
      return { row: null, error: true };
    }
    return { row: this.rows.get(clientId) ?? null, error: false };
  }

  async insertIfAbsent(row: AppleAdsAttributionInsert) {
    if (this.failNextInsert) {
      this.failNextInsert = false;
      return { kind: "error" as const };
    }
    const existing = this.rows.get(row.analytics_client_id);
    if (existing) {
      return { kind: "conflict" as const, row: existing };
    }
    const stored: AppleAdsAttributionRow = { ...row };
    this.rows.set(row.analytics_client_id, stored);
    return { kind: "inserted" as const, row: stored };
  }

  async linkUserIfNull(clientId: string, userId: string, linkedAt: string) {
    const existing = this.rows.get(clientId);
    if (!existing) {
      return { kind: "not_found" as const };
    }
    if (existing.user_id === userId) {
      return { kind: "already_linked" as const, userId };
    }
    if (existing.user_id !== null) {
      return { kind: "already_linked_other" as const };
    }
    existing.user_id = userId;
    existing.linked_at = linkedAt;
    return { kind: "linked" as const, userId };
  }
}

const VALID_CLIENT_ID = "550e8400-e29b-41d4-a716-446655440000";
const VALID_TOKEN = "YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY3ODkw+/=";
const USER_1 = "11111111-1111-4111-8111-111111111111";
const USER_2 = "22222222-2222-4222-8222-222222222222";

function makeReq(
  body: unknown,
  opts: { method?: string; bearer?: string } = {},
): Request {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    apikey: "anon-key-value",
  };
  if (opts.bearer) {
    headers["Authorization"] = `Bearer ${opts.bearer}`;
  }
  return new Request("https://test.supabase.co/functions/v1/apple-ads-attribution", {
    method: opts.method ?? "POST",
    headers,
    body: opts.method === "GET" ? undefined : JSON.stringify(body),
  });
}

Deno.test("record paid attribution succeeds and persists all fields", async () => {
  const store = new InMemoryAttributionStore();
  store.users.set("jwt-user-1", USER_1);

  let appleCalls = 0;
  const fetchFn: typeof fetch = async (input, init) => {
    appleCalls++;
    assertEquals(String(input), "https://api-adservices.apple.com/api/v1/");
    assertEquals(init?.method, "POST");
    assertEquals((init?.headers as Record<string, string>)["Content-Type"], "text/plain");
    assertEquals(init?.body, VALID_TOKEN);
    return Response.json({
      attribution: true,
      orgId: 1234567890,
      campaignId: 987654321,
      adGroupId: 11223344,
      keywordId: 55667788,
      adId: 99001122,
      countryOrRegion: "JP",
      conversionType: "Download",
      clickDate: "2027-01-01T12:34Z",
      impressionDate: "2027-01-01T12:30Z",
      claimType: "Click",
      supplyPlacement: "SearchResult",
    });
  };

  const res = await handleAppleAdsAttributionRequest(
    makeReq(
      {
        action: "record",
        analytics_client_id: VALID_CLIENT_ID.toUpperCase(),
        attribution_token: VALID_TOKEN,
      },
      { bearer: "jwt-user-1" },
    ),
    {
      store,
      fetchFn,
      sleepMs: async () => {},
      now: () => new Date("2027-01-02T00:00:00.000Z"),
      anonKey: "anon-key-value",
    },
  );

  assertEquals(res.status, 200);
  const json = await res.json();
  assertEquals(json.status, "resolved");
  assertEquals(json.already_recorded, false);
  assertEquals(json.linked_user_id, USER_1);
  assertEquals(json.payload.attribution, true);
  assertEquals(json.payload.campaign_id, 987654321);
  assertEquals(json.payload.keyword_id, 55667788);
  assertEquals(json.payload.country_or_region, "JP");
  assertEquals(json.payload.click_date, "2027-01-01T12:34:00.000Z");
  assertEquals(appleCalls, 1);

  const saved = store.rows.get(VALID_CLIENT_ID);
  assert(saved, "row should be stored with lowercased UUID");
  assertEquals(saved.user_id, USER_1);
  assertEquals(saved.linked_at, "2027-01-02T00:00:00.000Z");
  assertEquals(saved.org_id, 1234567890);
});

Deno.test("record organic (attribution=false) is stored and returns resolved", async () => {
  const store = new InMemoryAttributionStore();
  const fetchFn: typeof fetch = async () => Response.json({ attribution: false });

  const res = await handleAppleAdsAttributionRequest(
    makeReq({
      action: "record",
      analytics_client_id: VALID_CLIENT_ID,
      attribution_token: VALID_TOKEN,
    }),
    {
      store,
      fetchFn,
      sleepMs: async () => {},
      anonKey: "anon-key-value",
    },
  );

  assertEquals(res.status, 200);
  const json = await res.json();
  assertEquals(json.status, "resolved");
  assertEquals(json.payload.attribution, false);
  assertEquals(json.linked_user_id, null);

  const saved = store.rows.get(VALID_CLIENT_ID);
  assert(saved);
  assertEquals(saved.attribution, false);
  assertEquals(saved.campaign_id, null);
});

Deno.test("Apple 404 retries up to 3 attempts with 5000ms sleeps and succeeds on 3rd", async () => {
  const store = new InMemoryAttributionStore();
  const sleeps: number[] = [];
  let calls = 0;

  const fetchFn: typeof fetch = async () => {
    calls++;
    if (calls < 3) {
      return new Response("Not Found", { status: 404 });
    }
    return Response.json({ attribution: true, campaignId: 42 });
  };

  const res = await handleAppleAdsAttributionRequest(
    makeReq({
      analytics_client_id: VALID_CLIENT_ID,
      attribution_token: VALID_TOKEN,
    }),
    {
      store,
      fetchFn,
      sleepMs: async (ms) => {
        sleeps.push(ms);
      },
      anonKey: "anon-key-value",
    },
  );

  assertEquals(res.status, 200);
  const json = await res.json();
  assertEquals(json.status, "resolved");
  assertEquals(calls, 3);
  assertEquals(sleeps.length, 2);
  assertEquals(sleeps[0], 5000);
  assertEquals(sleeps[1], 5000);
});

Deno.test("Apple 404 on all 3 attempts returns retry_later without DB insert", async () => {
  const store = new InMemoryAttributionStore();
  const sleeps: number[] = [];
  let calls = 0;

  const fetchFn: typeof fetch = async () => {
    calls++;
    return new Response("Not Found", { status: 404 });
  };

  const res = await handleAppleAdsAttributionRequest(
    makeReq({
      analytics_client_id: VALID_CLIENT_ID,
      attribution_token: VALID_TOKEN,
    }),
    {
      store,
      fetchFn,
      sleepMs: async (ms) => {
        sleeps.push(ms);
      },
      anonKey: "anon-key-value",
    },
  );

  assertEquals(res.status, 200);
  const json = await res.json();
  assertEquals(json.status, "retry_later");
  assertEquals(json.reason, "apple_not_ready");
  assertEquals(json.attempts, 3);
  assertEquals(calls, 3);
  assertEquals(sleeps.length, 2);
  assertEquals(store.rows.size, 0);
});

Deno.test("Apple 400 returns invalid terminally without retry or DB insert", async () => {
  const store = new InMemoryAttributionStore();
  let calls = 0;
  const fetchFn: typeof fetch = async () => {
    calls++;
    return new Response("Bad Request", { status: 400 });
  };

  const res = await handleAppleAdsAttributionRequest(
    makeReq({
      analytics_client_id: VALID_CLIENT_ID,
      attribution_token: VALID_TOKEN,
    }),
    {
      store,
      fetchFn,
      sleepMs: async () => {},
      anonKey: "anon-key-value",
    },
  );

  assertEquals(res.status, 200);
  const json = await res.json();
  assertEquals(json.status, "invalid");
  assertEquals(calls, 1);
  assertEquals(store.rows.size, 0);
});

Deno.test("Apple 500 or network error returns retry_later without DB insert", async () => {
  const store = new InMemoryAttributionStore();

  const res500 = await handleAppleAdsAttributionRequest(
    makeReq({
      analytics_client_id: VALID_CLIENT_ID,
      attribution_token: VALID_TOKEN,
    }),
    {
      store,
      fetchFn: async () => new Response("Server Error", { status: 500 }),
      sleepMs: async () => {},
      anonKey: "anon-key-value",
    },
  );
  assertEquals((await res500.json()).status, "retry_later");
  assertEquals(store.rows.size, 0);

  const resNet = await handleAppleAdsAttributionRequest(
    makeReq({
      analytics_client_id: VALID_CLIENT_ID,
      attribution_token: VALID_TOKEN,
    }),
    {
      store,
      fetchFn: async () => {
        throw new Error("network down");
      },
      sleepMs: async () => {},
      anonKey: "anon-key-value",
    },
  );
  assertEquals((await resNet.json()).status, "retry_later");
  assertEquals(store.rows.size, 0);
});

Deno.test("idempotent record keeps first row and optionally links user_id if null", async () => {
  const store = new InMemoryAttributionStore();
  store.users.set("jwt-user-1", USER_1);
  store.rows.set(VALID_CLIENT_ID, {
    analytics_client_id: VALID_CLIENT_ID,
    user_id: null,
    attribution: true,
    org_id: 100,
    campaign_id: 200,
    ad_group_id: null,
    keyword_id: null,
    ad_id: null,
    country_or_region: "JP",
    conversion_type: "Download",
    click_date: null,
    impression_date: null,
    claim_type: "Click",
    supply_placement: null,
    raw: { attribution: true, orgId: 100, campaignId: 200 },
    linked_at: null,
  });

  let appleCalls = 0;
  const res = await handleAppleAdsAttributionRequest(
    makeReq(
      {
        analytics_client_id: VALID_CLIENT_ID,
        attribution_token: VALID_TOKEN,
      },
      { bearer: "jwt-user-1" },
    ),
    {
      store,
      fetchFn: async () => {
        appleCalls++;
        return Response.json({ attribution: false });
      },
      sleepMs: async () => {},
      now: () => new Date("2027-01-02T01:00:00.000Z"),
      anonKey: "anon-key-value",
    },
  );

  assertEquals(appleCalls, 0);
  const json = await res.json();
  assertEquals(json.status, "resolved");
  assertEquals(json.already_recorded, true);
  assertEquals(json.linked_user_id, USER_1);
  assertEquals(json.payload.campaign_id, 200);
  assertEquals(store.rows.get(VALID_CLIENT_ID)?.campaign_id, 200);
});

Deno.test("link action requires valid JWT, links once, and does not overwrite another user", async () => {
  const store = new InMemoryAttributionStore();
  store.users.set("jwt-user-1", USER_1);
  store.users.set("jwt-user-2", USER_2);
  store.rows.set(VALID_CLIENT_ID, {
    analytics_client_id: VALID_CLIENT_ID,
    user_id: null,
    attribution: true,
    org_id: 1,
    campaign_id: 2,
    ad_group_id: null,
    keyword_id: null,
    ad_id: null,
    country_or_region: "US",
    conversion_type: "Download",
    click_date: null,
    impression_date: null,
    claim_type: "Click",
    supply_placement: null,
    raw: { attribution: true },
    linked_at: null,
  });

  const unauthRes = await handleAppleAdsAttributionRequest(
    makeReq({ action: "link", analytics_client_id: VALID_CLIENT_ID }),
    { store, anonKey: "anon-key-value" },
  );
  assertEquals(unauthRes.status, 401);

  const anonAsBearerRes = await handleAppleAdsAttributionRequest(
    makeReq(
      { action: "link", analytics_client_id: VALID_CLIENT_ID },
      { bearer: "anon-key-value" },
    ),
    { store, anonKey: "anon-key-value" },
  );
  assertEquals(anonAsBearerRes.status, 401);

  const linkRes1 = await handleAppleAdsAttributionRequest(
    makeReq(
      { action: "link", analytics_client_id: VALID_CLIENT_ID },
      { bearer: "jwt-user-1" },
    ),
    {
      store,
      now: () => new Date("2027-01-02T02:00:00.000Z"),
      anonKey: "anon-key-value",
    },
  );
  assertEquals(linkRes1.status, 200);
  assertEquals((await linkRes1.json()).status, "linked");
  assertEquals(store.rows.get(VALID_CLIENT_ID)?.user_id, USER_1);

  const linkResSame = await handleAppleAdsAttributionRequest(
    makeReq(
      { action: "link", analytics_client_id: VALID_CLIENT_ID },
      { bearer: "jwt-user-1" },
    ),
    { store, anonKey: "anon-key-value" },
  );
  assertEquals((await linkResSame.json()).status, "already_linked");

  const linkResOther = await handleAppleAdsAttributionRequest(
    makeReq(
      { action: "link", analytics_client_id: VALID_CLIENT_ID },
      { bearer: "jwt-user-2" },
    ),
    { store, anonKey: "anon-key-value" },
  );
  assertEquals((await linkResOther.json()).status, "already_linked_other");
  assertEquals(store.rows.get(VALID_CLIENT_ID)?.user_id, USER_1);
});

Deno.test("input validation rejects malformed client_id, invalid token charset, and non-POST", async () => {
  const store = new InMemoryAttributionStore();

  const getRes = await handleAppleAdsAttributionRequest(
    makeReq({}, { method: "GET" }),
    { store },
  );
  assertEquals(getRes.status, 405);

  const badClientRes = await handleAppleAdsAttributionRequest(
    makeReq({ analytics_client_id: "short", attribution_token: VALID_TOKEN }),
    { store },
  );
  assertEquals(badClientRes.status, 400);

  const badTokenCharsetRes = await handleAppleAdsAttributionRequest(
    makeReq({ analytics_client_id: VALID_CLIENT_ID, attribution_token: "bad token with spaces!" }),
    { store },
  );
  assertEquals(badTokenCharsetRes.status, 400);

  const tooLongTokenRes = await handleAppleAdsAttributionRequest(
    makeReq({ analytics_client_id: VALID_CLIENT_ID, attribution_token: "A".repeat(4097) }),
    { store },
  );
  assertEquals(tooLongTokenRes.status, 400);
});
