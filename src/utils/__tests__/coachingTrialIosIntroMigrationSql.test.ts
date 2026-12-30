import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261230090000_coaching_trial_ios_intro_seen.sql'),
  'utf8',
);

describe('coaching trial iOS intro migration', () => {
  it('keeps the web intro event and adds a separate iOS seen stamp', () => {
    expect(sql).toContain('ios_intro_seen_at');
    expect(sql).toContain("p_event is distinct from 'intro_seen'");
    expect(sql).toContain("p_event is distinct from 'ios_intro_seen'");
    expect(sql).toContain("p_event = 'ios_intro_seen'");
    expect(sql).toContain('grant execute on function public.record_coaching_trial_event(text) to authenticated');
  });
});
