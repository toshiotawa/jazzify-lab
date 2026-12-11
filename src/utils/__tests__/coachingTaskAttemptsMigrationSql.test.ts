import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const MIGRATION_PATH = resolve(
  process.cwd(),
  'supabase/migrations/20261211190000_coaching_task_attempts.sql',
);
const PREV_MIGRATION_PATH = resolve(
  process.cwd(),
  'supabase/migrations/20261208213000_coaching_step_progression_and_review.sql',
);

const extractFunction = (sql: string, name: string): string => {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  if (start < 0) {
    throw new Error(`Function ${name} not found`);
  }
  const bodyStart = sql.indexOf('$$', start);
  const bodyEnd = sql.indexOf('$$;', bodyStart + 2);
  if (bodyEnd <= bodyStart) {
    throw new Error(`Function ${name} body terminator not found`);
  }
  return sql.slice(start, bodyEnd + 3);
};

describe('coaching task attempts migration SQL', () => {
  const sql = readFileSync(MIGRATION_PATH, 'utf8');
  const prevSql = readFileSync(PREV_MIGRATION_PATH, 'utf8');

  it('creates coaching_task_attempts with constraints, 4 indexes, RLS, and no destructive DDL', () => {
    expect(sql).toContain('create table if not exists public.coaching_task_attempts');
    expect(sql).toContain("check (scope in ('day_task', 'slide_embedded', 'review_item'))");
    expect(sql).toContain("check (outcome in ('cleared', 'condition_failed', 'game_over', 'abandoned'))");
    expect(sql).toContain('constraint coaching_task_attempts_scope_target_check check');
    expect(sql).toContain("check (jsonb_typeof(metrics) = 'object')");

    expect(sql).toContain('create index if not exists coaching_task_attempts_user_created_idx');
    expect(sql).toContain('create index if not exists coaching_task_attempts_task_created_idx');
    expect(sql).toContain('create index if not exists coaching_task_attempts_slide_block_created_idx');
    expect(sql).toContain('create index if not exists coaching_task_attempts_cycle_item_created_idx');

    expect(sql).toContain('alter table public.coaching_task_attempts enable row level security;');
    expect(sql).toContain('create policy coaching_task_attempts_owner_read on public.coaching_task_attempts');
    expect(sql).toContain('user_id = (select auth.uid())');
    expect(sql).toContain('p.is_admin is true');
    expect(sql).toContain('revoke all on public.coaching_task_attempts from public, anon, authenticated;');
    expect(sql).toContain('grant select on public.coaching_task_attempts to authenticated;');
    expect(sql).toContain('grant all on public.coaching_task_attempts to service_role;');

    expect(sql).not.toMatch(/drop\s+(table|column)/i);
    expect(sql).not.toMatch(/rename\s+/i);
  });

  it('defines all 3 RPCs as security definer with empty search_path and least-privilege grants', () => {
    const fnHeaders = [...sql.matchAll(/create or replace function public\.([a-z0-9_]+)\b([\s\S]*?)as \$\$/g)];
    expect(fnHeaders.length).toBe(3);
    for (const [, fnName, header] of fnHeaders) {
      expect(header, `missing security definer in ${fnName}`).toContain('security definer');
      expect(header, `missing search_path in ${fnName}`).toContain("set search_path = ''");
    }

    expect(sql).toContain(
      'revoke all on function public.record_coaching_task_attempt(text, uuid, uuid, text, uuid, text, text, text, text, integer, jsonb) from public, anon;',
    );
    expect(sql).toContain(
      'grant execute on function public.record_coaching_task_attempt(text, uuid, uuid, text, uuid, text, text, text, text, integer, jsonb) to authenticated, service_role;',
    );
    expect(sql).toContain(
      'revoke all on function public.record_coaching_day_task_clear(uuid, text, jsonb) from public, anon;',
    );
    expect(sql).toContain(
      'grant execute on function public.record_coaching_day_task_clear(uuid, text, jsonb) to authenticated, service_role;',
    );
    expect(sql).toContain(
      'revoke all on function public.record_coaching_slide_embedded_task_clear(uuid, text, uuid, text) from public, anon;',
    );
    expect(sql).toContain(
      'grant execute on function public.record_coaching_slide_embedded_task_clear(uuid, text, uuid, text) to authenticated, service_role;',
    );
  });

  it('preserves 20261208213000 clear RPC signatures, return payloads, and progression logic with only rank_not_met inserts added', () => {
    const dayClear = extractFunction(sql, 'record_coaching_day_task_clear');
    const prevDayClear = extractFunction(prevSql, 'record_coaching_day_task_clear');
    expect(dayClear).toContain("return public.coaching_internal_complete_day_task(v_task.user_id, p_task_id, p_rank, p_metadata, 'play');");
    expect(dayClear).toContain("'reason', 'rank_not_met'");
    expect((dayClear.match(/insert into public\.coaching_task_attempts/g) ?? []).length).toBe(2);
    expect((dayClear.match(/'condition_failed'/g) ?? []).length).toBe(2);
    expect((dayClear.match(/exception when others then/g) ?? []).length).toBe(2);

    const dayWithoutDiffs = dayClear.replace(
      /\s*-- \[DIFF 1-[ab]\] Record rank_not_met attempt \(compat for older clients \/ drift\)\n[\s\S]*?jsonb_build_object\('source', 'clear_rpc_rank_not_met'\)\n\s*\);\n\s*exception when others then\n\s*null;\n\s*end;/g,
      '',
    );
    expect(dayWithoutDiffs).toBe(prevDayClear);

    const slideClear = extractFunction(sql, 'record_coaching_slide_embedded_task_clear');
    const prevSlideClear = extractFunction(prevSql, 'record_coaching_slide_embedded_task_clear');
    expect(slideClear).toContain("clear_source = 'play'");
    expect(slideClear).toContain("'reason', 'rank_not_met'");
    expect((slideClear.match(/insert into public\.coaching_task_attempts/g) ?? []).length).toBe(2);
    expect((slideClear.match(/'condition_failed'/g) ?? []).length).toBe(2);
    expect((slideClear.match(/exception when others then/g) ?? []).length).toBe(2);

    const slideWithoutDiffs = slideClear.replace(
      /\s*-- \[DIFF 2-[ab]\] Record rank_not_met attempt \(compat for older clients \/ drift\)\n[\s\S]*?jsonb_build_object\('source', 'clear_rpc_rank_not_met'\)\n\s*\);\n\s*exception when others then\n\s*null;\n\s*end;/g,
      '',
    );
    expect(slideWithoutDiffs).toBe(prevSlideClear);
  });

  it('uses task owner for slide_embedded admin proxy and bounds string lengths in record_coaching_task_attempt', () => {
    const attemptFn = extractFunction(sql, 'record_coaching_task_attempt');
    expect(attemptFn).toContain('v_owner_id := coalesce(v_task.user_id, v_caller);');
    expect(attemptFn).toContain('pg_catalog.char_length(v_review_key) > 512');
    expect(attemptFn).toContain('pg_catalog.char_length(v_achieved_rank) > 32');
    expect(attemptFn).toContain("pg_catalog.char_length(coalesce(v_resolved_task_type, '')) > 64");
  });
});
