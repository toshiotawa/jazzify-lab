import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const MIGRATION_PATH = resolve(
  process.cwd(),
  'supabase/migrations/20261209100000_coaching_slide_course_audience.sql',
);

describe('coaching slide course audience migration SQL', () => {
  const sql = readFileSync(MIGRATION_PATH, 'utf8');

  it('adds a nullable audience column with a check constraint and no destructive DDL', () => {
    expect(sql).toContain('add column if not exists audience text;');
    expect(sql).toContain("check (audience is null or audience in ('admins_only', 'subscribers'))");
    expect(sql).not.toMatch(/drop\s+(table|column)/i);
    expect(sql).not.toMatch(/(delete\s+from|update|alter\s+table|drop\s+\w+)\s+public\.coaching_settings/i);
    expect(sql).not.toMatch(/rename\s+/i);
  });

  it('defines every function as security definer with an empty search_path', () => {
    const definitions = sql.match(/create or replace function/g) ?? [];
    expect(definitions.length).toBe(4);
    expect(sql.match(/security definer/g)?.length).toBe(definitions.length);
    expect(sql.match(/set search_path = ''/g)?.length).toBe(definitions.length);
  });

  it('keeps least-privilege grants', () => {
    expect(sql).toContain(
      'revoke all on function public.coaching_slide_is_unlocked_for_user(uuid, uuid) from public, anon, authenticated;',
    );
    expect(sql).toContain(
      'grant execute on function public.coaching_slide_is_unlocked_for_user(uuid, uuid) to service_role;',
    );
    for (const name of [
      'coaching_slide_course_audience_visible(uuid)',
      'coaching_slide_catalog_visible_to_caller()',
      'fetch_coaching_slide_effective_audience()',
    ]) {
      expect(sql).toContain(`revoke all on function public.${name} from public, anon, authenticated;`);
      expect(sql).toContain(`grant execute on function public.${name} to authenticated, service_role;`);
    }
    expect(sql).toContain(
      'grant update (audience, updated_at) on public.coaching_slide_courses to authenticated;',
    );
  });

  it('uses the per-course helper in RLS while preserving onboarding and task exceptions', () => {
    expect(sql).toContain('create policy coaching_slide_courses_read on public.coaching_slide_courses');
    expect(sql).toContain('create policy coaching_slides_list_read on public.coaching_slides');
    expect(sql).toContain('public.coaching_slide_course_audience_visible(id)');
    expect(sql).toContain('public.coaching_slide_course_audience_visible(coaching_slides.course_id)');
    expect(sql).toContain("slug = 'onboarding-questionnaire'");
    expect(sql).toContain("and c.slug = 'onboarding-questionnaire'");
    expect(sql).toContain('from public.coaching_day_tasks t');
    expect(sql).toContain('and c.is_published is true');
  });

  it('computes the effective audience as coalesce(course, global, admins_only)', () => {
    expect(sql).toContain("where s.key = 'slide_courses_audience'");
    expect(sql).toContain("'admins_only'\n  )\n    into v_effective_audience;");
  });

  const extractFunction = (name: string): string => {
    const start = sql.indexOf(`create or replace function public.${name}(`);
    expect(start).toBeGreaterThanOrEqual(0);
    const bodyStart = sql.indexOf('$$', start);
    const bodyEnd = sql.indexOf('$$;', bodyStart + 2);
    expect(bodyEnd).toBeGreaterThan(bodyStart);
    return sql.slice(start, bodyEnd + 3);
  };

  it('requires a published course in every per-course and catalog helper', () => {
    for (const name of [
      'coaching_slide_course_audience_visible',
      'coaching_slide_catalog_visible_to_caller',
      'fetch_coaching_slide_effective_audience',
    ]) {
      const block = extractFunction(name);
      expect(block).toContain('c.is_published is true');
      expect(block).toContain("'admins_only'");
      expect(block).toContain('security definer');
      expect(block).toContain("set search_path = ''");
    }
  });

  it('keeps the per-course helper scoped to the requested course id', () => {
    const block = extractFunction('coaching_slide_course_audience_visible');
    expect(block).toContain('c.id = p_course_id');
    expect(block).toContain('p.is_admin is true');
    expect(block).toContain('public.caller_can_read_coaching()');
  });

  it('returns admins_only for anonymous callers in the effective audience RPC', () => {
    const block = extractFunction('fetch_coaching_slide_effective_audience');
    expect(block).toContain("when (select auth.uid()) is null then 'admins_only'");
  });
});
