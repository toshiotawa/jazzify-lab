import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('20261211210000_defense_phrase_loop_logs.sql migration', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261211210000_defense_phrase_loop_logs.sql',
  );

  it('creates defense_phrase_loop_logs table, RLS policies, grants, and additive RPC without altering legacy RPCs', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');

    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.defense_phrase_loop_logs');
    expect(sql).toContain("result text NOT NULL CHECK (result IN ('clear', 'gameover'))");
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('REVOKE ALL ON public.defense_phrase_loop_logs FROM anon, authenticated;');
    expect(sql).toContain('GRANT SELECT ON public.defense_phrase_loop_logs TO authenticated;');
    expect(sql).toContain('CREATE POLICY defense_phrase_loop_logs_select_own ON public.defense_phrase_loop_logs');
    expect(sql).toContain('CREATE POLICY defense_phrase_loop_logs_select_admin ON public.defense_phrase_loop_logs');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.rpc_record_defense_phrase_loop_logs(');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.rpc_record_defense_phrase_loop_logs(uuid, text, jsonb, uuid, uuid) FROM PUBLIC;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.rpc_record_defense_phrase_loop_logs(uuid, text, jsonb, uuid, uuid) TO authenticated;');

    expect(sql).not.toMatch(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?rpc_record_defense_clear_v2\s*\(/i);
    expect(sql).not.toMatch(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?rpc_record_defense_stage_clear_v2\s*\(/i);
    expect(sql).not.toMatch(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?rpc_finalize_defense_endless_record\s*\(/i);
    expect(sql).not.toMatch(/ALTER\s+TABLE\s+public\.defense_play_records/i);
    expect(sql).not.toMatch(/ALTER\s+TABLE\s+public\.defense_stage_clears/i);
  });
});
