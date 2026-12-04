import { describe, expect, it } from 'vitest';
import { safeAuthRedirect } from './authRedirect';

describe('safeAuthRedirect', () => {
  it('preserves local destinations and rejects external or malformed destinations', () => {
    expect(safeAuthRedirect('/main/coaching-info')).toBe('/main/coaching-info');
    expect(safeAuthRedirect('/main?tab=one#section')).toBe('/main?tab=one#section');
    expect(safeAuthRedirect('https://evil.example')).toBe('');
    expect(safeAuthRedirect('//evil.example')).toBe('');
    expect(safeAuthRedirect('/\\evil.example')).toBe('');
  });
});
