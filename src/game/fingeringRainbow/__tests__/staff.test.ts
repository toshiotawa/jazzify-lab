// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { SCALES } from '../rules';
import { drawStaff } from '../staff';

const signatureY = (id: keyof typeof SCALES): string[] => {
  const host = document.createElement('div');
  drawStaff(host, SCALES[id], SCALES[id].notes, 0);
  return [...host.querySelectorAll('text')].map((node) => node.getAttribute('y') ?? '');
};

describe('運指レインボウの譜面', () => {
  it('12キーの調号を正しい段に置く', () => {
    expect(signatureY('C')).toEqual([]);
    expect(signatureY('G')).toEqual(['36']);
    expect(signatureY('D')).toEqual(['36', '51']);
    expect(signatureY('F')).toEqual(['56']);
    expect(signatureY('Bb')).toEqual(['56', '41']);
    expect(signatureY('B')).toEqual(['36', '51', '31', '46', '61']);
    expect(signatureY('Gb')).toEqual(['56', '41', '61', '46', '66', '51']);
  });

  it('今の音にカーソルを付け、弾いた音を薄くする', () => {
    const host = document.createElement('div');
    drawStaff(host, SCALES.C, SCALES.C.notes, 2);
    expect(host.querySelector('rect')?.getAttribute('fill')).toBe('#7ec8ff');
    expect(host.querySelector('path[fill="#3d8dff"]')).not.toBeNull();
    const notes = [...host.querySelectorAll('ellipse')];
    expect(notes[0]?.getAttribute('opacity')).toBe('0.45');
    expect(notes[2]?.getAttribute('fill')).toBe('#1675ef');
    expect(notes[3]?.getAttribute('opacity')).toBe('1');
    expect(host.textContent).not.toMatch(/C5|ド/);
  });
});
