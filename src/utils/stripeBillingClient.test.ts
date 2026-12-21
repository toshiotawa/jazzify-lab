import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeStripePlan, previewStripeCoachingUpgrade } from './stripeBillingClient';

vi.mock('@/stores/authStore', () => ({ useAuthStore: { getState: () => ({}) } }));
vi.mock('@/platform/supabaseClient', () => ({ getSupabaseClient: vi.fn() }));

describe('coaching upgrade client', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([undefined, null, '0', 0.5])('rejects invalid immediate cost %s', async amount => {
    vi.stubGlobal('fetch', async () => Response.json({
      ok: true, proration_date: 123, amount_due_minor: amount,
    }));
    const result = await previewStripeCoachingUpgrade();
    expect(result.ok).toBe(false);
    expect(result.preview).toBeUndefined();
  });

  it('accepts zero and sends only the plan and preview time for confirmation', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ ok: true, proration_date: 123, amount_due_minor: 0 }))
      .mockResolvedValueOnce(Response.json({ ok: true }));
    vi.stubGlobal('fetch', request);
    const { preview } = await previewStripeCoachingUpgrade();
    expect(preview?.amountDueMinor).toBe(0);
    await changeStripePlan('coaching_monthly', { prorationDate: preview?.prorationDate });
    expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({
      target: 'coaching_monthly', proration_date: 123,
    });
  });
});
