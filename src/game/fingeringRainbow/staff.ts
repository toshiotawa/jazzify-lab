import type { Scale, ScaleNote } from './rules';

const SVG_NS = 'http://www.w3.org/2000/svg';

const el = (name: string, attrs: Record<string, string>): SVGElement => {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
};

const SHARP_STEPS = [10, 7, 11, 8, 5, 9, 6] as const;
const FLAT_STEPS = [6, 9, 5, 8, 4, 7, 3] as const;

const noteY = (step: number): number => 80 - step * 5;

const keySignatureSteps = (fifths: number): readonly number[] => {
  const count = Math.abs(fifths);
  const steps = fifths > 0 ? SHARP_STEPS : FLAT_STEPS;
  return steps.slice(0, count);
};

export const drawStaff = (
  host: HTMLElement,
  scale: Scale,
  notes: readonly ScaleNote[],
  current: number,
): void => {
  const svg = el('svg', {
    viewBox: '0 -28 360 148',
    preserveAspectRatio: 'xMidYMid meet',
    'aria-hidden': 'true',
  });
  svg.append(el('path', {
    d: 'M8 30H352M8 40H352M8 50H352M8 60H352M8 70H352',
    stroke: '#17365a',
    'stroke-width': '1.25',
  }));
  const treble = el('g', {
    transform: 'translate(22 60)',
    fill: 'none',
    stroke: '#17365a',
    'stroke-width': '2',
    'stroke-linecap': 'round',
  });
  treble.append(
    el('path', { d: 'M2 25.5C10.5 11 -7.5 -18 .2 -30C7 -37.5 13.5 -27.5 7.5 -18C-4 -4.5 11 13.5 2.2 27.2C1.2 34 -8.8 30.2 -4.8 21.2' }),
    el('path', { d: 'M11.2 -4.6C5.2 -13.2 -6.8 -10.5 -7.5 -1.2C-11.2 8.4 3 12.2 8.8 5.5C13 2.2 13.8 -1.8 11.2 -4.6' }),
  );
  svg.append(treble);
  const count = Math.abs(scale.fifths);
  const steps = keySignatureSteps(scale.fifths);
  const mark = scale.fifths > 0 ? '♯' : '♭';
  for (let i = 0; i < count; i++) {
    const step = steps[i];
    if (step === undefined) continue;
    const text = el('text', {
      x: String(42 + i * 10),
      y: String(noteY(step) + 6),
      'font-size': '16',
      fill: '#17365a',
    });
    text.textContent = mark;
    svg.append(text);
  }
  const start = 78 + count * 10;
  const gap = notes.length > 1 ? (340 - start) / (notes.length - 1) : 0;
  const cursor = notes[current];
  if (cursor) {
    const x = start + current * gap;
    svg.append(el('rect', {
      x: String(x - 11),
      y: '18',
      width: '22',
      height: '64',
      rx: '6',
      fill: '#7ec8ff',
      opacity: '0.55',
    }));
    svg.append(el('path', {
      d: `M${x} 16 L${x - 7} 4 L${x + 7} 4 Z`,
      fill: '#3d8dff',
    }));
  }
  notes.forEach((note, index) => {
    const y = noteY(note.step);
    const x = start + index * gap;
    const active = index === current;
    const played = index < current;
    const ink = played ? '#8aa0b8' : '#17365a';
    let ledger = '';
    for (let line = 20; line >= y; line -= 10) ledger += `M${x - 12} ${line}h24`;
    for (let line = 80; line <= y; line += 10) ledger += `M${x - 12} ${line}h24`;
    if (ledger) svg.append(el('path', { d: ledger, stroke: ink, 'stroke-width': '1.4', fill: 'none' }));
    svg.append(el('ellipse', {
      cx: String(x),
      cy: String(y),
      rx: '8',
      ry: '5.4',
      fill: active ? '#1675ef' : 'none',
      stroke: active ? '#1675ef' : ink,
      'stroke-width': '2',
      opacity: played ? '0.45' : '1',
      transform: `rotate(-18 ${x} ${y})`,
    }));
  });
  host.replaceChildren(svg);
  host.setAttribute('aria-label', host.getAttribute('data-label') || 'お題の譜面');
};
