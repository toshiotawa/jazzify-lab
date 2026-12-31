import { createHash } from 'node:crypto';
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
  it('invalidates both CDN assets on an in-place edit and preserves the original bundle keys', async () => {
    const audio = 'https://jazzify-cdn.com/asset.mp3?mix=1';
    const xml = 'https://jazzify-cdn.com/asset.musicxml';
    for (const updated_at of ['2026-12-30T00:00:00Z', '2027-01-01T12:00:00.123456+00:00']) {
      respond(stageFor('01', '160'));
      respond(rows.map(row => ({ ...row, audio_url: audio, music_xml_url: xml, updated_at })));
      const result = await request({ phrase: '01' }, '');
      const first = JSON.parse(result.body).phrases[0];
      const rev = 'jzrev=' + encodeURIComponent(updated_at);
      expect(first.audio_url).toBe(audio + (updated_at.startsWith('2027') ? '&' + rev : ''));
      expect(first.music_xml_url).toBe(xml + (updated_at.startsWith('2027') ? '?' + rev : ''));
      expect(first.updated_at).toBeUndefined();
    }
  });

  it('leaves third-party signed URLs intact', async () => {
    respond(stageFor('01', '160'));
    const audio = 'https://example.com/a.mp3?sig=keep';
    respond(rows.map(row => ({ ...row, audio_url: audio, updated_at: '2027-01-01T00:00:00Z' })));
    const result = await request({ phrase: '01', mode: 'preview' }, '');
    expect(JSON.parse(result.body).phrases[0].audio_url).toBe(audio);
  });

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

describe('phrase library catalog', () => {
  const categories = [
    '05-major-7th', '01-ii-v-i', '02-tonic-major', '03-minor-ii-v-i',
    '04-minor-7th-dorian', '06-im6', '07-m7b5', '08-v7-alt', '09-v7-mixo',
    '10-7-hw-dim', '11-short-251', '12-iv-ivm-i', '14-1625-4bar',
    '15-2536-4bar', '16-dom-2beat-maj', '17-dom-2beat-min',
    '18-dom-1bar-maj', '19-dom-1bar-min', '20-condim-2536', '21-ii-v-hw-dim',
  ];
  const catalogStage = (category: string, number: number, bpm = '160') => ({
    slug: 'defense-osmd-' + bpm + '-' + category + '-p' + String(number).padStart(2, '0'),
    title: Number(category.slice(0, 2)) + '. ' + category + ' #' + number + ' (' + bpm + ' BPM)',
    title_en: category + ' #' + number + ' (' + bpm + ' BPM)',
    loop_measures: 4,
    i18n: null,
  });
  function catalogResponse(data: unknown[], start = 0, total = data.length) {
    fetchMock.mockResolvedValueOnce(Response.json(data, {
      headers: { 'Content-Range': start + '-' + (start + data.length - 1) + '/' + total },
    }));
  }
  function catalogRequest(query: Record<string, string>) {
    return handler({ httpMethod: 'GET', headers: {}, queryStringParameters: query });
  }

  it('returns 20 category headers with Major 7th first using one small query', async () => {
    catalogResponse([...categories].reverse().map(category => catalogStage(category, 1)));
    const result = await catalogRequest({ mode: 'catalog' });
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body).categories.map((item: { id: string }) => item.id)).toEqual(categories);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(new URL(String(fetchMock.mock.calls[0][0])).pathname).toContain('ear_training_stages');
    expect(params(0).get('slug')).toContain('defense-osmd-160-05-major-7th-p01');
    expect(params(0).get('select')).not.toContain('audio_url');
  });

  it.each(['120', '160', '200', '240'])('loads only the requested chapter at %s BPM', async bpm => {
    const category = '16-dom-2beat-maj';
    catalogResponse(Array.from({ length: 24 }, (_, i) => catalogStage(category, 24 - i, bpm)));
    const result = await catalogRequest({ mode: 'category', category, bpm });
    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    expect(body.phrases).toHaveLength(24);
    expect(body.phrases[0]).toEqual({ id: '16-dom-2beat-maj-p01', number: 1 });
    expect(body.phrases[23]).toEqual({ id: '16-dom-2beat-maj-p24', number: 24 });
    expect(body.all).toBeUndefined();
    expect(params(0).get('or')).toBe(
      '(slug.like.defense-osmd-' + bpm + '-' + category + '-p%,slug.eq.phrase-library-all-v1-' + bpm + '-' + category + ')',
    );
    expect(params(0).get('bpm')).toBe('eq.' + bpm);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('continues catalog queries when the database returns smaller pages', async () => {
    const category = '07-m7b5';
    catalogResponse([catalogStage(category, 1), catalogStage(category, 2)], 0, 3);
    catalogResponse([catalogStage(category, 3)], 2, 3);
    const result = await catalogRequest({ mode: 'category', category });
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body).phrases).toHaveLength(3);
    expect(params(1).get('offset')).toBe('2');
  });

  it('returns only an ordered fingerprint of saved assets and detects a single changed key at 240 BPM', async () => {
    const category = '05-major-7th';
    const stages = [120, 160, 200, 240].map(bpm => ({
      slug: catalogStage(category, 2, String(bpm)).slug,
      ear_training_phrases: rows.map(row => ({
        ...row, audio_url: 'https://jazzify-cdn.com/' + bpm + '/' + row.audio_url,
        updated_at: '2026-12-30T00:00:00Z',
      })),
    }));
    const expected = createHash('sha256').update(stages.flatMap(stage =>
      stage.ear_training_phrases.flatMap(row => [row.audio_url, row.music_xml_url])).join('\n')).digest('hex');
    const getRevision = async () => {
      catalogResponse([catalogStage(category, 1), catalogStage(category, 2)]);
      respond(stages.map(stage => ({ ...stage, ear_training_phrases: [...stage.ear_training_phrases].reverse() })));
      const result = await catalogRequest({ mode: 'category', category, offline: '2' });
      expect(result.body).not.toContain('audio_url');
      return JSON.parse(result.body).revisions;
    };
    expect(await getRevision()).toEqual({ '02': expected });
    stages[3].ear_training_phrases[11].updated_at = '2027-01-01T09:00:00Z';
    expect((await getRevision())['02']).not.toEqual(expected);
    stages[3].ear_training_phrases.pop();
    expect(await getRevision()).toEqual({});
  });

  it('preserves the original Major 7th identifiers', async () => {
    catalogResponse([1, 2, 3].map(number => catalogStage('05-major-7th', number)));
    const result = await catalogRequest({ mode: 'category', category: '05-major-7th' });
    expect(JSON.parse(result.body).phrases.map((item: { id: string }) => item.id))
      .toEqual(['01', '02', '05-major-7th-p03']);
  });

  it.each(categories.filter(category => category !== '05-major-7th'))(
    'allows free preview but protects practice for %s phrase 1', async category => {
      const phrase = category + '-p01';
      expect((await request({ phrase, mode: 'practice' }, '')).statusCode).toBe(401);
      expect(fetchMock).not.toHaveBeenCalled();
      respond({ ...stageFor('01', '160'), slug: catalogStage(category, 1).slug });
      respond(rows);
      const preview = await request({ phrase, mode: 'preview' }, '');
      expect(preview.statusCode).toBe(200);
      expect(JSON.parse(preview.body).phrases).toEqual([rows[0]]);
    },
  );

  it.each(['120', '160', '200', '240'])('returns all 12 keys of an entitled phrase at %s', async bpm => {
    respond({ id: 'viewer' });
    respond([{ entitlement_state: 'active' }]);
    respond([]);
    respond({ ...stageFor('01', bpm), slug: catalogStage('17-dom-2beat-min', 10, bpm).slug });
    respond(rows);
    const result = await request({ phrase: '17-dom-2beat-min-p10', bpm });
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body).phrases).toEqual(rows);
  });

  it('does not make another Major 7th phrase free through its canonical identifier', async () => {
    expect((await request({ phrase: '05-major-7th-p02' }, '')).statusCode).toBe(401);
    respond(stageFor('01', '160'));
    respond(rows);
    expect((await request({ phrase: '05-major-7th-p01' }, '')).statusCode).toBe(200);
  });

  it.each([
    { mode: 'category', category: '13-unknown' },
    { mode: 'category', category: '%' },
    { mode: 'category' },
    { mode: 'catalog', bpm: '80' },
    { mode: 'preview', phrase: '13-unknown-p01', bpm: '160' },
  ] as Record<string, string>[])('rejects invalid catalog parameters %j', async query => {
    expect((await catalogRequest(query)).statusCode).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a database error without exposing details', async () => {
    respond({ message: 'private detail' }, 400);
    const result = await catalogRequest({ mode: 'catalog' });
    expect(result.statusCode).toBe(503);
    expect(result.body).not.toContain('private detail');
  });

  it('publishes All separately from phrases so older clients stay compatible', async () => {
    catalogResponse([
      ...[1, 2].map(number => catalogStage('05-major-7th', number)),
      { ...catalogStage('05-major-7th', 1), slug: 'phrase-library-all-v1-160-05-major-7th', loop_measures: 64 },
    ]);
    const result = await catalogRequest({ mode: 'category', category: '05-major-7th' });
    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    expect(body.phrases).toEqual([{ id: '01', number: 1 }, { id: '02', number: 2 }]);
    expect(body.all).toEqual({ id: '05-major-7th-all' });
  });

  it('serves All preview freely and protects All practice with sectionMeasures', async () => {
    const allStage = {
      id: 'all-stage', slug: 'phrase-library-all-v1-160-05-major-7th', bpm: 160,
      mode: 'chord_osmd', osmd_targets_from_score: true, loop_measures: 64,
      i18n: { phrase_library: { section_measures: 4, phrase_count: 16 } },
    };
    const allRows = rows.map(row => ({ ...row, stage_id: 'all-stage', loop_duration_sec: 96 }));
    expect((await request({ phrase: '05-major-7th-all', mode: 'practice' }, '')).statusCode).toBe(401);

    respond(allStage);
    respond(allRows);
    const preview = await request({ phrase: '05-major-7th-all', mode: 'preview' }, '');
    expect(preview.statusCode).toBe(200);
    const previewBody = JSON.parse(preview.body);
    expect(previewBody.phrases).toEqual([allRows[0]]);
    expect(previewBody.sectionMeasures).toBe(4);
    expect(previewBody.stage.i18n).toBeUndefined();

    respond({ id: 'viewer' });
    respond([{ entitlement_state: 'active' }]);
    respond([]);
    respond(allStage);
    respond(allRows);
    const practice = await request({ phrase: '05-major-7th-all', bpm: '160' });
    expect(practice.statusCode).toBe(200);
    const practiceBody = JSON.parse(practice.body);
    expect(practiceBody.phrases).toHaveLength(12);
    expect(practiceBody.sectionMeasures).toBe(4);
  });
});
