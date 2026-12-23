import { describe, expect, it, vi } from 'vitest';
import {
  claimFirstMilestoneConversion,
  isInitialPaidInvoice,
} from '../analyticsMilestones';

describe('analyticsMilestones helpers', () => {
  it('treats subscription_create as initial and still allows cycle for trial conversion gating via claim', () => {
    expect(isInitialPaidInvoice('subscription_create')).toBe(true);
    expect(isInitialPaidInvoice('initial')).toBe(true);
    expect(isInitialPaidInvoice('subscription_cycle')).toBe(true);
    expect(isInitialPaidInvoice(null)).toBe(true);
  });

  it('claimFirstMilestoneConversion returns false when milestone already recorded', async () => {
    const maybeSingle = vi.fn(async () => ({ data: { paid_at: '2026-01-01T00:00:00Z' } }));
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ select }));
    const rpc = vi.fn();
    const supabase = { from, rpc } as never;

    const claimed = await claimFirstMilestoneConversion(supabase, 'user-1', 'paid');
    expect(claimed).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('claimFirstMilestoneConversion records milestone when unset', async () => {
    const maybeSingle = vi.fn(async () => ({ data: { paid_at: null } }));
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ select }));
    const rpc = vi.fn(async () => ({ error: null }));
    const supabase = { from, rpc } as never;

    const claimed = await claimFirstMilestoneConversion(supabase, 'user-1', 'paid');
    expect(claimed).toBe(true);
    expect(rpc).toHaveBeenCalledWith('record_user_milestone', {
      p_user_id: 'user-1',
      p_milestone: 'paid',
      p_source: null,
    });
  });
});
