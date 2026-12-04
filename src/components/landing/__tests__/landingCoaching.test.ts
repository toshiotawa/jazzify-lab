import { describe, expect, it } from 'vitest';
import { getLandingCopy } from '@/components/landing/landingCopy';

describe('landing coaching copy', () => {
  it('explains the fourteen-day plan and the separate Premium subscription in both languages', () => {
    const ja = getLandingCopy(false);
    const en = getLandingCopy(true);
    expect(ja.hero.subtitle.join(' ')).toContain('14日');
    expect(en.hero.subtitle.join(' ')).toContain('14-day');
    expect(ja.pricing.notes.join(' ')).toContain('別契約');
    expect(en.pricing.notes.join(' ')).toContain('separate');
    expect(ja.solution.values.map((value) => value.description).join(' ')).toContain('サックス');
    expect(en.solution.values.map((value) => value.description).join(' ')).toContain('saxophone');
  });
});
