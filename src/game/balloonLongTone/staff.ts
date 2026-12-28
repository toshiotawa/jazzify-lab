import type { Instrument, WrittenNote } from './rules';

const SVG_NS = 'http://www.w3.org/2000/svg';

const el = (name: string, attrs: Record<string, string>): SVGElement => {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
};

const staffUsesBassClef = (note: WrittenNote, instrument: Instrument | null): boolean =>
  instrument && instrument.clef !== 'grand' ? instrument.clef === 'bass' : note.step < 0;

/** Draws one written note on a staff. The note name is intentionally omitted. */
export const drawStaff = (host: HTMLElement, note: WrittenNote, instrument: Instrument | null): void => {
  const bass = staffUsesBassClef(note, instrument);
  let y = (bass ? 20 : 80) - note.step * 5;
  let shift = 0;
  while (y < -5) {
    y += 35;
    shift += 1;
  }
  while (y > 105) {
    y -= 35;
    shift -= 1;
  }
  const margin = Math.max(0, 12 - y, y - 88);
  const svg = el('svg', {
    viewBox: `0 ${-margin} 110 ${100 + 2 * margin}`,
    'aria-hidden': 'true',
  });
  svg.append(
    el('path', { d: 'M6 30H104M6 40H104M6 50H104M6 60H104M6 70H104', stroke: '#17365a', 'stroke-width': '1.25' }),
  );
  if (!bass) {
    const treble = el('g', {
      transform: 'translate(26 60)',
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
  } else {
    const bassClef = el('g', { transform: 'translate(12 40)', fill: '#17365a' });
    bassClef.append(
      el('path', {
        d: 'M3.2 -7.8C22.5 -11.2 27 8.2 1 12.5C12.4 3.8 12.2 -3.4 3.4 -1.2',
        fill: 'none',
        stroke: '#17365a',
        'stroke-width': '2',
      }),
      el('circle', { cx: '2.6', cy: '-2', r: '1.6' }),
      el('circle', { cx: '27.9', cy: '-5.2', r: '1.4' }),
      el('circle', { cx: '27.9', cy: '5.2', r: '1.4' }),
    );
    svg.append(bassClef);
  }
  if (shift !== 0) {
    const mark = el('text', {
      x: '42',
      y: shift > 0 ? '17' : '92',
      'font-size': '14',
      fill: '#17365a',
    });
    mark.textContent = shift > 1 ? '15ma' : shift < -1 ? '15mb' : shift > 0 ? '8va' : '8vb';
    svg.append(mark);
  }
  let ledger = '';
  for (let line = 20; line >= y; line -= 10) ledger += `M65 ${line}h22`;
  for (let line = 80; line <= y; line += 10) ledger += `M65 ${line}h22`;
  if (ledger) svg.append(el('path', { d: ledger, stroke: '#17365a', 'stroke-width': '1.5', fill: 'none' }));
  const head = el('g', { transform: `translate(76 ${y})`, fill: '#17365a' });
  head.append(
    el('ellipse', { rx: '7', ry: '4.8', transform: 'rotate(-22)' }),
    el('path', {
      d: y > 50 ? 'M6 0v-31' : 'M-6 0v31',
      stroke: '#17365a',
      'stroke-width': '2',
      fill: 'none',
    }),
  );
  if (note.accidental) {
    const accidental = el('text', { x: '-21', y: '6', 'font-size': '21' });
    accidental.textContent = note.accidental;
    head.append(accidental);
  }
  svg.append(head);
  host.replaceChildren(svg);
  host.setAttribute('aria-label', host.getAttribute('data-label') || 'お題の音符');
};
