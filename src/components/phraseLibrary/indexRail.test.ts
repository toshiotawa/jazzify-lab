import { describe, expect, it } from 'vitest';

import { categoryIndexAtOffset } from './indexRail';

describe('categoryIndexAtOffset', () => {
  it('maps a touch on the index rail to the matching category', () => {
    expect(categoryIndexAtOffset(0, 190, 19)).toBe(0);
    expect(categoryIndexAtOffset(9, 190, 19)).toBe(0);
    expect(categoryIndexAtOffset(10, 190, 19)).toBe(1);
    expect(categoryIndexAtOffset(189, 190, 19)).toBe(18);
    expect(categoryIndexAtOffset(400, 190, 19)).toBe(18);
    expect(categoryIndexAtOffset(-4, 190, 19)).toBe(0);
  });

  it('stays on the first category when the rail cannot be measured', () => {
    expect(categoryIndexAtOffset(20, 0, 19)).toBe(0);
    expect(categoryIndexAtOffset(20, 190, 0)).toBe(0);
  });
});
