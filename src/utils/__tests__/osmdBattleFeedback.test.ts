import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import '../osmdBattleFeedback.js';
import { collectChordOsmdMusicXmlAttacks, normalizeChordOsmdMusicXml } from '../earTrainingChordOsmd';

const note = (step: string, extra = '', chord = false) =>
  `<note>${chord ? '<chord/>' : ''}<pitch><step>${step}</step><octave>4</octave></pitch>
  <duration>1</duration><type>eighth</type>${extra}</note>`;
const rest = '<note><rest/><duration>1</duration><type>eighth</type></note>';

async function render(body: string, staves = 1) {
  // jsdom has no text metrics or SVG layout. Let OSMD produce the actual note SVGs.
  const root = document.createElement('div');
  document.body.append(root);
  Object.defineProperty(root, 'offsetWidth', { value: 900 });
  Object.defineProperty(root, 'clientWidth', { value: 900 });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    new Proxy(Object.assign(Object.create(null), {
      measureText: () => ({ width: 12 }),
      getImageData: () => ({ data: new Uint8ClampedArray(0) }),
    }), { get: (ctx, key) => ctx[key] ?? (() => undefined) }),
  );
  const xml = body.includes('<score-partwise') ? body : `<?xml version="1.0" encoding="UTF-8"?>
    <score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Piano</part-name>
    </score-part></part-list><part id="P1"><measure number="1"><attributes>
    <divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time>
    <staves>${staves}</staves><clef><sign>G</sign><line>2</line></clef></attributes>
    ${body}</measure></part></score-partwise>`;
  const osmd = new OpenSheetMusicDisplay(root, {
    backend: 'svg', autoResize: false, renderSingleHorizontalStaffline: true, drawTitle: false,
    defaultColorMusic: '#ffffff', defaultColorNotehead: '#ffffff', defaultColorStem: '#ffffff',
  });
  await osmd.load(xml);
  osmd.render();
  const feedback = window.createOsmdBattleFeedback(osmd);
  const targets = collectChordOsmdMusicXmlAttacks(xml).map((attack, index) => ({
    ...attack, id: String(index), partIndex: attack.partIndex ?? 0, staff: attack.staff ?? 1,
    count: attack.midis.length,
  }));
  feedback.bind(targets);
  return { root, feedback, targets, groups: root.querySelectorAll('.vf-stavenote') };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('OSMD 1.9 battle feedback SVG binding', () => {
  it('matches every attack in the 80-target battle fixture, without retriggering ties', async () => {
    const xml = normalizeChordOsmdMusicXml(readFileSync('public/sozai/mq-b4-5-1-1.musicxml', 'utf8'));
    const { root, targets, feedback } = await render(xml);
    expect(targets).toHaveLength(80);
    for (const target of targets) feedback.hit(target.id);
    expect(root.querySelectorAll('.vf-notehead path[fill="#4ADE80"]')).toHaveLength(80);
  });

  it('isolates repeated notes, flags and beamed stems and restores the original colors', async () => {
    const { root, feedback, groups } = await render(
      note('C') + rest + note('C', '<beam number="1">begin</beam>') +
      note('C', '<beam number="1">end</beam>') + rest.repeat(4),
    );
    const original = root.innerHTML;
    feedback.hit('0');
    expect(groups[0].querySelector('.vf-flag path')?.getAttribute('fill')).toBe('#4ADE80');
    expect(groups[0].querySelector('.vf-notehead path')?.getAttribute('fill')).toBe('#4ADE80');
    expect(groups[0].querySelector('.vf-stem path')?.getAttribute('stroke')).toBe('#4ADE80');
    expect(groups[2].outerHTML).not.toContain('#4ADE80');
    feedback.hit('1');
    expect(document.getElementById(groups[2].id + '-stem')?.outerHTML).toContain('#4ADE80');
    expect(root.querySelector('.vf-beam')?.outerHTML).not.toContain('#4ADE80');
    expect(groups[3].outerHTML).not.toContain('#4ADE80');
    feedback.reset();
    expect(root.innerHTML).toBe(original);
  });

  it('pulses only chord heads once and never retriggers a completed note', async () => {
    const { feedback, groups, targets } = await render(note('C') + note('E', '', true) + rest.repeat(7));
    const cancel = vi.fn();
    const animate = vi.fn(() => ({ cancel }));
    const heads = groups[0].querySelectorAll('.vf-notehead');
    heads.forEach(head => Object.defineProperty(head, 'animate', { value: animate }));
    feedback.pulse('0', 62);
    feedback.pulse('0', 62);
    expect(animate).toHaveBeenCalledTimes(2);
    expect(animate).toHaveBeenCalledWith([{ transform: 'scale(1.08)' }, { transform: 'scale(1)' }], 62);
    feedback.hit('0');
    expect(groups[0].querySelectorAll('.vf-notehead path[fill="#4ADE80"]')).toHaveLength(2);
    feedback.bind(targets);
    expect(cancel).toHaveBeenCalledTimes(2);
    feedback.hit('0');
    feedback.pulse('0', 100);
    expect(animate).toHaveBeenCalledTimes(2);
  });

  it('does not color the tied continuation in a partially repeated chord', async () => {
    const tie = (type: string) => `<tie type="${type}"/><notations><tied type="${type}"/></notations>`;
    const { feedback, groups } = await render(
      note('C', tie('start')) + note('C', tie('stop')) + note('E', '', true) + rest.repeat(6),
    );
    feedback.hit('1');
    const heads = groups[1].querySelectorAll('.vf-notehead path');
    expect(heads).toHaveLength(2);
    expect(heads[0].getAttribute('fill')).not.toBe('#4ADE80');
    expect(heads[1].getAttribute('fill')).toBe('#4ADE80');
  });

  it('keeps the two staves distinct and excludes a simultaneous guide voice', async () => {
    const backup = '<backup><duration>1</duration></backup>';
    const { root, feedback, targets } = await render(
      note('C', '<voice>1</voice><staff>1</staff>') + backup +
      note('G', '<voice>4</voice><staff>1</staff>') + backup +
      note('C', '<voice>2</voice><staff>2</staff>') + rest.repeat(7), 2,
    );
    expect(targets).toHaveLength(2);
    feedback.hit('1');
    expect(root.querySelectorAll('.vf-notehead path[fill="#4ADE80"]')).toHaveLength(1);
    feedback.hit('0');
    expect(root.querySelectorAll('.vf-notehead path[fill="#4ADE80"]')).toHaveLength(2);
  });
});
