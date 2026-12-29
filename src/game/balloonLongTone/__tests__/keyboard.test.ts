import { createBalloonKeyboard } from '../keyboard';

const pointer = (type: string, pointerId: number): PointerEvent => {
  const event = new Event(type, { bubbles: true }) as PointerEvent;
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  return event;
};

describe('balloon keyboard', () => {
  it('holds a concert pitch while pressed and stops on release', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const pitches: Array<number | null> = [];
    const keyboard = createBalloonKeyboard(host, (pitch) => {
      pitches.push(pitch);
    });
    const cKey = host.querySelector('[data-midi="60"]');
    const eFlat = host.querySelector('[data-midi="63"]');
    if (!(cKey instanceof HTMLButtonElement) || !(eFlat instanceof HTMLButtonElement)) {
      throw new Error('keys');
    }
    cKey.dispatchEvent(pointer('pointerdown', 1));
    expect(keyboard.heldPitch()).toBe(60);
    eFlat.dispatchEvent(pointer('pointerdown', 2));
    expect(keyboard.heldPitch()).toBe(63);
    eFlat.dispatchEvent(pointer('pointerup', 2));
    expect(keyboard.heldPitch()).toBe(60);
    cKey.dispatchEvent(pointer('pointerup', 1));
    expect(keyboard.heldPitch()).toBeNull();
    expect(pitches).toEqual([60, 63, 60, null]);
    keyboard.destroy();
    host.remove();
  });

  it('puts the first concert note on the left edge for transposing instruments', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const keyboard = createBalloonKeyboard(host, () => undefined, 58);
    const keys = [...host.querySelectorAll('[data-midi]')].map((node) => node.getAttribute('data-midi'));
    expect(keys[0]).toBe('71');
    expect(host.querySelector('.balloon-key.black.edge-left')?.getAttribute('data-midi')).toBe('70');
    expect(host.querySelector('[data-midi="70"]')).toBeTruthy();
    expect(host.querySelector('[data-midi="72"]')).toBeTruthy();
    keyboard.setStartMidi(51);
    expect(host.querySelector('.balloon-key.black.edge-left')?.getAttribute('data-midi')).toBe('63');
    keyboard.destroy();
    host.remove();
  });
});
