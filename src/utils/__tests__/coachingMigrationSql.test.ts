import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const MIGRATION_PATH = resolve(
  process.cwd(),
  'supabase/migrations/20261208213000_coaching_step_progression_and_review.sql',
);

describe('coaching step progression & review migration SQL', () => {
  const sql = readFileSync(MIGRATION_PATH, 'utf8');

  it('adds completion_status and clear_source extensions with backfill for existing progress', () => {
    expect(sql).toContain('add column if not exists completion_status text not null default \'incomplete\'');
    expect(sql).toContain("check (clear_source is null or clear_source in ('play', 'skip', 'partial', 'force'))");
    expect(sql).toContain("check (completion_status in ('incomplete', 'partial', 'full'))");
    expect(sql).toContain('update public.coaching_user_slide_progress');
    expect(sql).toContain('update public.coaching_days d');
  });

  it('creates coaching_block_review_states with RLS and user-cycle uniqueness', () => {
    expect(sql).toContain('create table if not exists public.coaching_block_review_states');
    expect(sql).toContain('unique (user_id, cycle_id)');
    expect(sql).toContain('alter table public.coaching_block_review_states enable row level security');
    expect(sql).toContain('revoke all on public.coaching_block_review_states from public, anon, authenticated');
    expect(sql).toContain('grant select on public.coaching_block_review_states to authenticated');
  });

  it('restricts review candidates strictly to completed reachable steps of the target block', () => {
    expect(sql).toContain('where d.cycle_id = p_cycle_id');
    expect(sql).toContain('and d.user_id = p_user_id');
    expect(sql).toContain('and d.is_completed is true');
    expect(sql).toContain('and d.scheduled_date <= public.coaching_user_local_today(p_user_id)');
  });

  it('guards review queue updates with advisory locks and idempotent expected item keys', () => {
    expect(sql).toContain("pg_catalog.hashtext('coaching_review:'");
    expect(sql).toContain('if v_state.current_item_key is distinct from p_expected_item_key then');
    expect(sql).toContain("'already_advanced', true");
  });

  it('protects full clears from downgrade on skip and upgrades partial to full on play', () => {
    expect(sql).toContain("if v_task.is_completed is true and (v_task.clear_source = 'play' or v_task.clear_source is null)");
    expect(sql).toContain("when public.coaching_slide_embedded_task_progress.clear_source = 'play' then 'play'");
    expect(sql).toContain("when public.coaching_user_slide_progress.completion_status = 'full' then 'full'");
    expect(sql).toContain("v_day_before_status = 'partial' and v_day_after_status = 'full'");
  });

  it('sets search_path = \'\' on every function and enforces least-privilege grants', () => {
    const fnHeaders = [...sql.matchAll(/create or replace function public\.([a-z0-9_]+)\b([\s\S]*?)as \$\$/g)];
    expect(fnHeaders.length).toBeGreaterThanOrEqual(17);
    for (const [, fnName, header] of fnHeaders) {
      expect(header, `missing search_path in ${fnName}`).toContain("set search_path = ''");
    }
    expect(sql).toContain('revoke all on function public.coaching_block_review_candidates(uuid, uuid) from public, anon, authenticated');
    expect(sql).toContain('grant execute on function public.skip_coaching_day_task(uuid) to authenticated, service_role');
    expect(sql).toContain('grant execute on function public.skip_coaching_slide_embedded_task(uuid, text, uuid) to authenticated, service_role');
    expect(sql).toContain('grant execute on function public.get_or_init_coaching_review_state(uuid) to authenticated, service_role');
    expect(sql).toContain('grant execute on function public.advance_coaching_review_item(uuid, text, text, text) to authenticated, service_role');
  });
});
