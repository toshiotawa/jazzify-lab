import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handler } from '../../phraseLibrary';

const query = { phrase: '02', mode: 'practice', bpm: '160' };
function request(overrides = {}, authorization = 'Bearer test', method = 'GET') {
  return handler({
    httpMethod: method,
    headers: { authorization },
    queryStringParameters: { ...query, ...overrides },
  });
}

const rows = Array.from({ length: 12 }, (_, order_index) => ({
  order_index, stage_id: 'stage', audio_url: `audio-${order_index}`, music_xml_url: `xml-${order_index}`,
  loop_duration_sec: 6, note_count: 0,
}));
const stageFor = (phrase: string, bpm: string) => ({
  id: 'stage', slug: `defense-osmd-${bpm}-05-major-7th-p${phrase}`, bpm: Number(bpm),
  mode: 'chord_osmd', osmd_targets_from_score: true, loop_measures: 4,
});

const fetchMock = vi.fn<typeof fetch>();
function respond(data: unknown, status = 200) {
  fetchMock.mockResolvedValueOnce(Response.json(data, { status }));
}
function material(phrase = '02', bpm = '160') {
  respond(stageFor(phrase, bpm));
  respond(rows);
}
function params(index: number) {
  return new URL(String(fetchMock.mock.calls[index][0])).searchParams;
}

beforeEach(() => {
  vi.stubEnv('SUPABASE_URL', 'https://example.invalid');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-only');
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('phraseLibrary', () => {
  it.each([{ phrase: '03' }, { phrase: '01%' }, { bpm: '0160' }, { mode: 'preview', bpm: '120' }, { mode: '' }])(
    'rejects invalid parameters %j before reading data', async overrides => {
      expect((await request(overrides)).statusCode).toBe(400);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
  it('requires GET and a bearer token for paid practice', async () => {
    expect((await request({}, '', 'POST')).statusCode).toBe(405);
    expect((await request({}, '')).statusCode).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each(['01', '02'])('returns only C for guest preview %s', async phrase => {
    material(phrase);
    const result = await request({ phrase, mode: 'preview' }, '');
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({ stage: stageFor(phrase, '160'), phrases: [rows[0]] });
    expect(params(0).get('slug')).toContain(`defense-osmd-05-major-7th-p${phrase}-160`);
    expect(params(0).get('is_active')).toBe('eq.true');
    expect(params(0).get('osmd_targets_from_score')).toBe('eq.true');
    expect(params(1).get('order')).toBe('order_index.asc');
    expect(params(1).get('stage_id')).toBe('eq.stage');
    expect(params(1).get('select')).not.toContain('*');
  });
  it.each(['120', '160', '200', '240'])('allows free practice at %s', async bpm => {
    material('01', bpm);
    const result = await request({ phrase: '01', bpm }, '');
    expect(JSON.parse(result.body).phrases).toEqual(rows);
    expect(params(0).get('bpm')).toBe(`eq.${bpm}`);
    expect(params(0).get('slug')).toContain(`defense-osmd-bpm${bpm}-05-major-7th-p01`);
    expect(params(0).get('slug')).not.toContain('p02');
  });
  it.each([
    ['active', 'expired'], ['payment_issue_with_access', 'expired'],
    ['expired', 'cancelled_but_active_until_end'], ['expired', 'active'],
  ])('accepts entitled base or coaching (%s, %s)', async (base, coaching) => {
    respond({ id: 'viewer' });
    respond([{ entitlement_state: base }]);
    respond([{ entitlement_state: coaching }]);
    material();
    const result = await request();
    expect(result.statusCode).toBe(200);
    expect(params(1).get('user_id')).toBe('eq.viewer');
    expect(params(2).get('user_id')).toBe('eq.viewer');
    expect(result.headers['Cache-Control']).toContain('no-store');
  });
  it.each([
    ['active', 'pending_cancel_effective_at', 0, 403],
    ['payment_issue_with_access', 'pending_cancel_effective_at', -1, 403],
    ['cancelled_but_active_until_end', 'current_period_ends_at', 0, 403],
    ['cancelled_but_active_until_end', 'current_period_ends_at', 1, 200],
    ['payment_issue_with_access', 'current_period_ends_at', -1, 200],
  ] as const)('checks %s %s offset %i for both products', async (state, field, offset, expected) => {
    const now = Date.parse('2026-12-31T00:00:00Z');
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const rowsForPlan = [{ entitlement_state: state, [field]: new Date(now + offset).toISOString() }];
    for (const base of [true, false]) {
      respond({ id: 'viewer' });
      respond(base ? rowsForPlan : []);
      respond(base ? [] : rowsForPlan);
      if (expected === 200) material();
      expect((await request()).statusCode).toBe(expected);
    }
  });
  it('denies users without access before loading the stage', async () => {
    respond({ id: 'viewer' });
    respond([{ entitlement_state: 'expired' }]);
    respond([{ entitlement_state: 'payment_issue_no_access' }]);
    expect((await request()).statusCode).toBe(403);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
  it('distinguishes invalid sessions from subscription errors', async () => {
    respond({ message: 'invalid' }, 401);
    expect((await request()).statusCode).toBe(401);
    respond({ id: 'viewer' });
    respond([]);
    respond({ message: 'private detail' }, 400);
    const result = await request();
    expect(result.statusCode).toBe(503);
    expect(result.body).not.toContain('private detail');
  });
  it('rejects incomplete material even for previews', async () => {
    respond(stageFor('02', '160'));
    respond(rows.slice(1));
    expect((await request({ mode: 'preview' })).statusCode).toBe(503);
  });
  it('rejects a mismatched stage slug before returning phrases', async () => {
    respond({ ...stageFor('01', '160'), slug: 'defense-osmd-160-05-major-7th-p02' });
    expect((await request({ phrase: '01', mode: 'practice' }, '')).statusCode).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('does not treat profile rank as library access', async () => {
    respond({ id: 'viewer' });
    respond([{ entitlement_state: 'expired' }]);
    respond([]);
    expect((await request()).statusCode).toBe(403);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
