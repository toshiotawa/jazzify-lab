import {
  CONCERT_KEYBOARD_HEIGHT,
  CONCERT_KEYBOARD_MIN_MIDI,
  concertKeyboardRangeForFirstMidi,
  foldMidiToConcertKeyboard,
} from '../../utils/concertKeyboard';
import { isPianoBlackKey } from '../../utils/webKeyboardDisplayRange';

const NOTE_LABELS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'] as const;

export interface BalloonKeyboard {
  heldPitch: () => number | null;
  highlight: (midi: number | null) => void;
  setStartMidi: (startMidi: number) => void;
  setVisible: (visible: boolean) => void;
  destroy: () => void;
}

interface HeldKey {
  midi: number;
  pointerId: number;
}

const pitchClassOf = (midi: number): number => ((midi % 12) + 12) % 12;

export const createBalloonKeyboard = (
  host: HTMLElement,
  onChange: (pitch: number | null) => void,
  startMidi: number = CONCERT_KEYBOARD_MIN_MIDI,
): BalloonKeyboard => {
  host.style.height = `${CONCERT_KEYBOARD_HEIGHT}px`;

  const buttons = new Map<number, HTMLButtonElement>();
  const held: HeldKey[] = [];
  let highlighted: number | null = null;
  let rangeStart = concertKeyboardRangeForFirstMidi(startMidi).minMidi;

  const paint = (): void => {
    const active = new Set(held.map((item) => item.midi));
    if (highlighted !== null) active.add(highlighted);
    for (const [midi, button] of buttons) {
      button.classList.toggle('on', active.has(midi));
    }
  };

  const emit = (): void => {
    const last = held[held.length - 1];
    onChange(last ? last.midi : null);
    paint();
  };

  const press = (midi: number, pointerId: number): void => {
    if (held.some((item) => item.pointerId === pointerId)) return;
    held.push({ midi, pointerId });
    emit();
  };

  const releasePointer = (pointerId: number): void => {
    const index = held.findIndex((item) => item.pointerId === pointerId);
    if (index < 0) return;
    held.splice(index, 1);
    emit();
  };

  const bind = (button: HTMLButtonElement, midi: number): void => {
    button.type = 'button';
    button.dataset.midi = String(midi);
    button.setAttribute('aria-label', NOTE_LABELS[pitchClassOf(midi)] ?? 'C');
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      if (typeof button.setPointerCapture === 'function') {
        button.setPointerCapture(event.pointerId);
      }
      press(midi, event.pointerId);
    });
    const end = (event: PointerEvent): void => {
      releasePointer(event.pointerId);
    };
    button.addEventListener('pointerup', end);
    button.addEventListener('pointercancel', end);
    buttons.set(midi, button);
  };

  const render = (): void => {
    held.length = 0;
    highlighted = null;
    buttons.clear();
    host.replaceChildren();
    const whiteRow = document.createElement('div');
    whiteRow.className = 'balloon-keys-white';
    const blackRow = document.createElement('div');
    blackRow.className = 'balloon-keys-black';
    host.append(whiteRow, blackRow);

    const whites: number[] = [];
    const blacks: number[] = [];
    for (let midi = rangeStart; midi <= rangeStart + 11; midi += 1) {
      if (isPianoBlackKey(midi)) blacks.push(midi);
      else whites.push(midi);
    }

    for (const midi of whites) {
      const button = document.createElement('button');
      button.className = 'balloon-key white';
      bind(button, midi);
      whiteRow.append(button);
    }

    const whiteCount = Math.max(1, whites.length);
    for (const midi of blacks) {
      const button = document.createElement('button');
      button.className = 'balloon-key black';
      const whitesBefore = whites.filter((white) => white < midi).length;
      if (whitesBefore === 0) {
        button.classList.add('edge-left');
        button.style.left = '0%';
      } else if (whitesBefore >= whiteCount) {
        button.classList.add('edge-right');
        button.style.left = '100%';
      } else {
        button.style.left = `${(whitesBefore / whiteCount) * 100}%`;
      }
      bind(button, midi);
      blackRow.append(button);
    }
    paint();
  };

  render();

  return {
    heldPitch: () => held[held.length - 1]?.midi ?? null,
    highlight: (midi) => {
      highlighted = midi === null ? null : foldMidiToConcertKeyboard(midi, rangeStart);
      paint();
    },
    setStartMidi: (nextStartMidi) => {
      const next = concertKeyboardRangeForFirstMidi(nextStartMidi).minMidi;
      if (next === rangeStart) return;
      rangeStart = next;
      render();
    },
    setVisible: (visible) => {
      host.hidden = !visible;
    },
    destroy: () => {
      held.length = 0;
      host.replaceChildren();
    },
  };
};
