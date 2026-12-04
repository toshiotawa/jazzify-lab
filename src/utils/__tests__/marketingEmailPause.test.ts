import { afterEach, describe, expect, it, vi } from 'vitest';
import { claimAndSendMarketingEmail, getMarketingEmailResumeAt } from '../../../netlify/functions/lib/marketingEmailDelivery';
import type { SupabaseClient } from '@supabase/supabase-js';

afterEach(() => vi.unstubAllEnvs());
describe('marketing delivery pause', () => {
  it('requires an explicit enable flag and valid past UTC resume time', () => {
    vi.stubEnv('MARKETING_EMAIL_ENABLED', 'true');
    vi.stubEnv('MARKETING_EMAIL_RESUME_AT', 'invalid');
    expect(getMarketingEmailResumeAt()).toBeNull();
    vi.stubEnv('MARKETING_EMAIL_RESUME_AT', '2999-01-01T00:00:00Z');
    expect(getMarketingEmailResumeAt()).toBeNull();
    vi.stubEnv('MARKETING_EMAIL_RESUME_AT', '2026-01-01T00:00:00Z');
    expect(getMarketingEmailResumeAt()).toBe('2026-01-01T00:00:00.000Z');
    vi.stubEnv('MARKETING_EMAIL_ENABLED', 'false');
    expect(getMarketingEmailResumeAt()).toBeNull();
  });
  it('rejects consent from before the resume date before claiming a send', async () => {
    vi.stubEnv('MARKETING_EMAIL_ENABLED', 'true');
    vi.stubEnv('MARKETING_EMAIL_RESUME_AT', '2026-01-01T00:00:00Z');
    const maybeSingle = vi.fn().mockResolvedValue({ data: { marketing_email_opt_in: true, marketing_email_opt_in_at: '2025-12-31T23:59:59Z' }, error: null });
    const from = vi.fn().mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle }) }) });
    const client = { from } as unknown as SupabaseClient;
    expect(await claimAndSendMarketingEmail(client, 'trial_start', { userId: '1', email: 'a@example.com', locale: 'ja', includeTrialCta: false, platform: 'web' })).toBe('not_eligible');
    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith('profiles');
  });
  it('does not touch the database while paused', async () => {
    vi.stubEnv('MARKETING_EMAIL_ENABLED', 'false');
    const from = vi.fn();
    const client = { from } as unknown as SupabaseClient;
    expect(await claimAndSendMarketingEmail(client, 'day0', { userId: '1', email: 'a@example.com', locale: 'ja', includeTrialCta: false, platform: 'web' })).toBe('paused');
    expect(from).not.toHaveBeenCalled();
  });
});
