import { describe, expect, it } from 'vitest';
import { safeAuthRedirect } from './authRedirect';

describe('safeAuthRedirect', () => {
  it('preserves local destinations and rejects external or malformed destinations', () => {
    expect(safeAuthRedirect('/main/coaching-info')).toBe('/main/coaching-info');
    expect(safeAuthRedirect('/main?tab=one#section')).toBe('/main?tab=one#section');
    expect(safeAuthRedirect('https://evil.example')).toBe('');
    expect(safeAuthRedirect('//evil.example')).toBe('');
    expect(safeAuthRedirect('/\\evil.example')).toBe('');
    expect(safeAuthRedirect('/a/..//evil.example')).toBe('');
    expect(safeAuthRedirect('/a/%2e%2e//evil.example')).toBe('');
  });

  it('preserves the coaching destination through login and OTP query strings', () => {
    const destination = '/main/coaching-info';
    const loginUrl = `/login?redirect=${encodeURIComponent(destination)}`;
    const loginRedirect = safeAuthRedirect(new URL(loginUrl, 'https://jazzify.jp').searchParams.get('redirect'));
    const otpQuery = new URLSearchParams({ email: 'user@example.com', mode: 'login', redirect: loginRedirect });
    expect(safeAuthRedirect(new URLSearchParams(otpQuery.toString()).get('redirect'))).toBe(destination);
    otpQuery.set('redirect', '/a/..//evil.example');
    expect(safeAuthRedirect(new URLSearchParams(otpQuery.toString()).get('redirect'))).toBe('');
  });
});
