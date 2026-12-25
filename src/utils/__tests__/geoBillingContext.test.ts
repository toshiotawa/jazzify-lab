import { describe, expect, it } from 'vitest';
import { isGeoBillingContextPending } from '@/utils/geoBillingContext';

describe('isGeoBillingContextPending', () => {
  it('returns true when geo is loading and no country hints', () => {
    expect(isGeoBillingContextPending(null, null, 'loading')).toBe(true);
    expect(isGeoBillingContextPending(null, null, 'idle')).toBe(true);
  });

  it('returns false when geo or profile country is known', () => {
    expect(isGeoBillingContextPending('US', null, 'loading')).toBe(false);
    expect(isGeoBillingContextPending(null, 'JP', 'loading')).toBe(false);
  });

  it('returns false after geo error without country', () => {
    expect(isGeoBillingContextPending(null, null, 'error')).toBe(false);
  });
});