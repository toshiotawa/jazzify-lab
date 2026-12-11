import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('20261211200000_training_answer_logs.sql migration', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261211200000_training_answer_logs.sql',
  );

  it('adds answer_logs column, admin read policy, and rpc_upsert_training_score_v2 without altering legacy RPC', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');

    expect(sql).toContain('ADD COLUMN IF NOT EXISTS answer_logs jsonb DEFAULT NULL');
    expect(sql).toContain('CREATE POLICY training_play_logs_select_admin ON public.training_play_logs');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.rpc_upsert_training_score_v2(');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.rpc_upsert_training_score_v2(uuid, integer, jsonb) TO authenticated;');
    expect(sql).not.toMatch(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?rpc_upsert_training_score\s*\(/i);
  });
});
