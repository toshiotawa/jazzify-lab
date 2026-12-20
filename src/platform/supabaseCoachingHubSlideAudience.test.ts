import { beforeEach, vi } from 'vitest';

interface QueryResult {
  data: unknown;
  error: { code?: string; message: string } | null;
}

const state = vi.hoisted(() => ({
  rpcResult: { data: null, error: null } as QueryResult,
  coursesResults: [] as QueryResult[],
  coursesSelects: [] as string[],
  settingsResult: { data: null, error: null } as QueryResult,
  updateResult: { data: null, error: null } as QueryResult,
  updatePayloads: [] as unknown[],
}));

const makeBuilder = (resolve: () => QueryResult) => {
  const builder: Record<string, unknown> = {};
  const chain = (): typeof builder => builder;
  for (const method of ['select', 'eq', 'order', 'update']) {
    builder[method] = chain;
  }
  builder.maybeSingle = () => Promise.resolve(resolve());
  builder.then = (onFulfilled: (value: QueryResult) => unknown) =>
    Promise.resolve(resolve()).then(onFulfilled);
  return builder;
};

vi.mock('@/platform/authHelpers', () => ({
  requireUserId: () => Promise.resolve('user-1'),
}));

vi.mock('@/platform/supabaseClient', () => ({
  fetchWithCache: (_key: string, _ttl: number, fn: () => unknown) => fn(),
  clearSupabaseCache: () => undefined,
  getSupabaseClient: () => ({
    rpc: () => Promise.resolve(state.rpcResult),
    from: (table: string) => {
      if (table === 'coaching_settings') {
        return makeBuilder(() => state.settingsResult);
      }
      if (table === 'coaching_slide_courses') {
        const builder = makeBuilder(() => state.updateResult);
        const select = builder.select;
        let isUpdate = false;
        builder.update = (payload: unknown) => {
          isUpdate = true;
          state.updatePayloads.push(payload);
          return builder;
        };
        builder.select = (columns: string) => {
          if (!isUpdate) {
            state.coursesSelects.push(columns);
            const result = state.coursesResults.shift() ?? { data: [], error: null };
            const listBuilder = makeBuilder(() => result);
            return listBuilder;
          }
          return typeof select === 'function' ? select(columns) : builder;
        };
        return builder;
      }
      return makeBuilder(() => ({ data: [], error: null }));
    },
  }),
}));

import {
  fetchCoachingSlideCatalog,
  fetchCoachingSlideCatalogAudience,
  updateCoachingSlideCourseAudience,
} from '@/platform/supabaseCoachingHub';

const courseRow = {
  id: 'c1',
  slug: 'a',
  title: 'A',
  title_en: 'A',
  description: '',
  description_en: '',
  order_index: 1,
};

beforeEach(() => {
  state.rpcResult = { data: null, error: null };
  state.coursesResults = [];
  state.coursesSelects = [];
  state.settingsResult = { data: null, error: null };
  state.updateResult = { data: null, error: null };
  state.updatePayloads = [];
});

describe('fetchCoachingSlideCatalogAudience', () => {
  it('returns the RPC value when valid', async () => {
    state.rpcResult = { data: 'subscribers', error: null };
    await expect(fetchCoachingSlideCatalogAudience()).resolves.toBe('subscribers');
  });

  it('falls back to the global setting only when the RPC is missing', async () => {
    state.rpcResult = {
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function' },
    };
    state.settingsResult = { data: { audience: 'subscribers' }, error: null };
    await expect(fetchCoachingSlideCatalogAudience()).resolves.toBe('subscribers');
  });

  it('fails closed on other RPC errors', async () => {
    state.rpcResult = { data: null, error: { code: '57014', message: 'statement timeout' } };
    state.settingsResult = { data: { audience: 'subscribers' }, error: null };
    await expect(fetchCoachingSlideCatalogAudience()).resolves.toBe('admins_only');
  });
});

describe('updateCoachingSlideCourseAudience', () => {
  it('updates the audience when a row is returned', async () => {
    state.updateResult = { data: { id: 'c1' }, error: null };
    await expect(updateCoachingSlideCourseAudience('c1', 'subscribers')).resolves.toBeUndefined();
    expect(state.updatePayloads[0]).toMatchObject({ audience: 'subscribers' });
  });

  it('throws when zero rows were updated', async () => {
    state.updateResult = { data: null, error: null };
    await expect(updateCoachingSlideCourseAudience('c1', null)).rejects.toThrow(
      'Failed to update course audience',
    );
  });

  it('throws the database error message', async () => {
    state.updateResult = { data: null, error: { message: 'permission denied' } };
    await expect(updateCoachingSlideCourseAudience('c1', null)).rejects.toThrow('permission denied');
  });
});

describe('fetchCoachingSlideCatalog audience column fallback', () => {
  it('maps audience from the first query', async () => {
    state.coursesResults = [
      { data: [{ ...courseRow, audience: 'subscribers', is_published: true }], error: null },
    ];
    const catalog = await fetchCoachingSlideCatalog();
    expect(catalog[0]?.course.audience).toBe('subscribers');
    expect(state.coursesSelects).toHaveLength(1);
  });

  it('retries without audience and treats it as null when the column is missing', async () => {
    state.coursesResults = [
      {
        data: null,
        error: { code: '42703', message: 'column coaching_slide_courses.audience does not exist' },
      },
      { data: [courseRow], error: null },
    ];
    const catalog = await fetchCoachingSlideCatalog();
    expect(state.coursesSelects).toHaveLength(2);
    expect(state.coursesSelects[1]).not.toContain('audience');
    expect(catalog[0]?.course.audience).toBeNull();
    expect(catalog[0]?.course.is_published).toBe(true);
  });

  it('retries without category while preserving audience when category column is missing', async () => {
    state.coursesResults = [
      {
        data: null,
        error: { code: '42703', message: 'column coaching_slide_courses.category does not exist' },
      },
      { data: [{ ...courseRow, audience: 'subscribers', is_published: true }], error: null },
    ];
    const catalog = await fetchCoachingSlideCatalog();
    expect(state.coursesSelects).toHaveLength(2);
    expect(state.coursesSelects[1]).not.toContain('category');
    expect(state.coursesSelects[1]).toContain('audience');
    expect(catalog[0]?.course.audience).toBe('subscribers');
    expect(catalog[0]?.course.category).toBe('');
  });

  it('does not retry for unrelated errors', async () => {
    state.coursesResults = [{ data: null, error: { code: '42501', message: 'permission denied' } }];
    await expect(fetchCoachingSlideCatalog()).rejects.toThrow('permission denied');
    expect(state.coursesSelects).toHaveLength(1);
  });
});
