import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handler } from '../lemonsqueezyWebhook';

const mocks = vi.hoisted(() => ({
  from: vi.fn(), history: vi.fn(), current: vi.fn(), atomic: vi.fn(),
  audit: vi.fn(), update: vi.fn(),
}));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from: mocks.from }) }));
vi.mock('../lib/lemonBillingWebhookHandlers', () => ({
  handleSubscriptionBillingHistoryFromWebhook: mocks.history,
}));
vi.mock('../lib/lemonNetlifyCommon', () => ({ fetchLemonSubscription: mocks.current }));
vi.mock(import('../lib/billingMigration'), async importOriginal => ({
  ...await importOriginal(), applySubscriptionMirrorAtomic: mocks.atomic,
}));

const attrs = { cancelled: false, status: 'active', updated_at: '2026-05-03T00:00:00Z' };
const send = async (incoming = attrs, eventName = 'subscription_resumed') => {
  const body = JSON.stringify({
    meta: { event_name: eventName, custom_data: { user_id: 'user' } },
    data: { id: '123', attributes: incoming },
  });
  const signature = createHmac('sha256', 'test-secret').update(body).digest('hex');
  return handler({ httpMethod: 'POST', body, headers: { 'x-signature': signature }, isBase64Encoded: false }, {});
};

describe('Lemon webhook after Stripe handover', () => {
  let mapping: { legacy_renewal_status: string };
  beforeEach(() => {
    mapping = { legacy_renewal_status: 'stopped' };
    vi.stubEnv('LEMONSQUEEZY_WEBHOOK_SECRET', 'test-secret');
    const rows: Record<string, unknown> = {
      profiles: { id: 'user' },
      subscriptions: { provider: 'stripe', entitlement_state: 'active', provider_updated_at: '2026-06-01' },
      billing_migration_mappings: {
        id: 'mapping', user_id: 'user', verification_status: 'cutover_completed',
        cutover_at: '2026-05-01', get legacy_renewal_status() { return mapping.legacy_renewal_status; }, legacy_renewal_stopped_at: '2026-05-02',
      },
    };
    mocks.from.mockImplementation((table: string) => ({
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      maybeSingle: () => ({ data: rows[table] }), single: () => ({ data: { id: 'mapping' } }),
      insert: table === 'billing_migration_audit_logs' ? mocks.audit : vi.fn(),
      update: table === 'billing_migration_mappings' ? mocks.update.mockReturnThis() : undefined,
    }));
    mocks.audit.mockResolvedValue({ error: null });
    mocks.current.mockResolvedValue({ data: { id: '123', attributes: attrs } });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    expect(mocks.atomic).not.toHaveBeenCalled();
    vi.clearAllMocks();
  });
  it('records history and renewal risk independently of Stripe timestamps', async () => {
    const response = await send();
    expect(response).toMatchObject({ body: expect.stringContaining('legacy_contract_already_handed_over') });
    expect(mocks.history).toHaveBeenCalledWith(expect.anything(), 'user', '123', attrs);
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      reason: 'DOUBLE_RENEWAL_RISK', result: 'alert', mapping_id: 'mapping',
    }));
    expect(mocks.update).toHaveBeenCalledWith({ legacy_renewal_status: 'active' });
  });
  it.each(['2026-05-02', '2026-05-02T10:00:00Z', 'invalid'])('rejects stale or invalid update %s', async updated_at => {
    expect(await send({ ...attrs, updated_at })).toMatchObject({ body: expect.stringContaining('stale_provider_update') });
    expect(mocks.audit).not.toHaveBeenCalled();
    expect(mocks.history).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('does not repeat an alert for the same active state', async () => {
    mapping.legacy_renewal_status = 'active';
    expect((await send()).statusCode).toBe(200);
    expect(mocks.audit).toHaveBeenCalledTimes(1);
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ result: 'ignored' }));
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('clears the risk on a confirmed cancellation and ignores older cancellation notifications', async () => {
    mapping.legacy_renewal_status = 'active';
    const cancelled = { ...attrs, status: 'cancelled', cancelled: true };
    const event = 'subscription_cancelled';
    await send({ ...cancelled, updated_at: '2026-05-02T12:00:00Z' }, event);
    expect(mocks.update).not.toHaveBeenCalled();
    mocks.current.mockResolvedValueOnce({ data: { id: 123, attributes: cancelled } });
    expect((await send(cancelled, event)).statusCode).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({
      legacy_renewal_status: 'stopped', legacy_renewal_stopped_at: attrs.updated_at,
    });
    expect(mocks.history).toHaveBeenCalledTimes(1);
  });
  it('retries a failed alert insert before advancing the renewal status', async () => {
    mocks.audit.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'failure' } });
    expect((await send()).statusCode).toBe(500);
    expect(mocks.audit).toHaveBeenLastCalledWith(expect.objectContaining({ reason: 'DOUBLE_RENEWAL_RISK' }));
    expect(mocks.update).not.toHaveBeenCalled();
    expect((await send()).statusCode).toBe(200);
    expect(mocks.audit).toHaveBeenLastCalledWith(expect.objectContaining({ reason: 'DOUBLE_RENEWAL_RISK' }));
    expect(mocks.update).toHaveBeenCalledTimes(1);
  });
  it('requests retry if the current state cannot be confirmed', async () => {
    mocks.current.mockResolvedValueOnce(null);
    expect((await send()).statusCode).toBe(500);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
