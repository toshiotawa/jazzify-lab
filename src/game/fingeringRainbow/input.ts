import { codeToKey, fingeringMask, type FluteKey } from './rules';

export interface KeyInput {
  mask: () => number;
  setTarget: (target: number) => void;
  pressCode: (code: string, repeat: boolean) => boolean;
  releaseCode: (code: string) => boolean;
  pointerDown: (id: number, key: FluteKey) => void;
  pointerUp: (id: number) => void;
  releaseAll: () => void;
  clear: () => void;
}

export const createKeyInput = (): KeyInput => {
  let target = 0;
  let latched = 0;
  let keyboard = 0;
  let blocked = 0;
  const pointers = new Map<number, FluteKey>();

  const bit = (key: FluteKey): number => fingeringMask([key]);

  const pointerMask = (): number => {
    let mask = 0;
    for (const key of pointers.values()) mask |= bit(key);
    return mask;
  };

  const held = (): number => keyboard | pointerMask();

  const mask = (): number => (latched | held()) & ~blocked;

  const accept = (key: FluteKey): void => {
    const bitKey = bit(key);
    if ((blocked & bitKey) !== 0) return;
    if ((target & bitKey) !== 0) latched |= bitKey;
  };

  const releaseHeld = (key: FluteKey): void => {
    const bitKey = bit(key);
    if ((held() & bitKey) === 0) blocked &= ~bitKey;
  };

  return {
    mask,
    setTarget: (next) => {
      target = next;
    },
    pressCode: (code, repeat) => {
      const key = codeToKey(code);
      if (!key) return false;
      if (repeat) return true;
      keyboard |= bit(key);
      accept(key);
      return true;
    },
    releaseCode: (code) => {
      const key = codeToKey(code);
      if (!key) return false;
      keyboard &= ~bit(key);
      releaseHeld(key);
      return true;
    },
    pointerDown: (id, key) => {
      pointers.set(id, key);
      accept(key);
    },
    pointerUp: (id) => {
      const key = pointers.get(id);
      pointers.delete(id);
      if (key) releaseHeld(key);
    },
    releaseAll: () => {
      latched = 0;
      blocked = held();
    },
    clear: () => {
      latched = 0;
      keyboard = 0;
      blocked = 0;
      pointers.clear();
    },
  };
};
