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

  it('claimFirstMilestoneConversion returns false when conditional update misses', async () => {
    const upsert = vi.fn(async () => ({ error: null }));
    const maybeSingle = vi.fn(async () => ({ data: null, error: null }));
    const select = vi.fn(() => ({ maybeSingle }));
    const is = vi.fn(() => ({ select }));
    const eqUpdate = vi.fn(() => ({ is }));
    const update = vi.fn(() => ({ eq: eqUpdate }));
    const from = vi.fn(() => ({ upsert, update }));
    const supabase = { from } as never;

    const claimed = await claimFirstMilestoneConversion(supabase, 'user-1', 'paid');
    expect(claimed).toBe(false);
    expect(upsert).toHaveBeenCalledWith(
      { user_id: 'user-1' },
      { onConflict: 'user_id', ignoreDuplicates: true },
    );
  });

  it('claimFirstMilestoneConversion records milestone when unset', async () => {
    const upsert = vi.fn(async () => ({ error: null }));
    const maybeSingle = vi.fn(async () => ({ data: { user_id: 'user-1' }, error: null }));
    const select = vi.fn(() => ({ maybeSingle }));
    const is = vi.fn(() => ({ select }));
    const eqUpdate = vi.fn(() => ({ is }));
    const update = vi.fn(() => ({ eq: eqUpdate }));
    const from = vi.fn(() => ({ upsert, update }));
    const supabase = { from } as never;

    const claimed = await claimFirstMilestoneConversion(supabase, 'user-1', 'paid');
    expect(claimed).toBe(true);
    expect(upsert).toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ paid_at: expect.any(String), updated_at: expect.any(String) }),
    );
    expect(eqUpdate).toHaveBeenCalledWith('user_id', 'user-1');
    expect(is).toHaveBeenCalledWith('paid_at', null);
  });
});
