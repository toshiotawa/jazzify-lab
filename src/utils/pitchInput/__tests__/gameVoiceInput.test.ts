import { beforeEach, describe, expect, it, vi } from 'vitest';

const pesto = vi.hoisted(() => ({
  connect: vi.fn().mockResolvedValue(true),
  disconnect: vi.fn().mockResolvedValue(undefined),
  setSensitivity: vi.fn(),
  setExpectedPitchMask: vi.fn(),
  setLowRegister: vi.fn(),
}));

const pitchPlease = vi.hoisted(() => ({
  connect: vi.fn().mockResolvedValue(true),
  disconnect: vi.fn().mockResolvedValue(undefined),
  setSensitivity: vi.fn(),
  setExpectedPitchClassMask: vi.fn(),
  setInstrumentFamily: vi.fn(),
}));

const order = vi.hoisted(() => [] as string[]);

vi.mock('@/utils/PitchInputController', () => ({
  PitchInputController: class {
    connect = pesto.connect;
    disconnect = async () => {
      order.push('pesto-disconnect');
      await pesto.disconnect();
    };
    setSensitivity = pesto.setSensitivity;
    setExpectedPitchMask = pesto.setExpectedPitchMask;
    setLowRegister = pesto.setLowRegister;
  },
}));

vi.mock('@/utils/pitchInput/polyPitchVoiceInput', () => ({
  PolyPitchVoiceInput: class {
    connect = pitchPlease.connect;
    disconnect = async () => {
      order.push('pitchplease-disconnect');
      await pitchPlease.disconnect();
    };
    setSensitivity = pitchPlease.setSensitivity;
    setExpectedPitchClassMask = pitchPlease.setExpectedPitchClassMask;
    setInstrumentFamily = pitchPlease.setInstrumentFamily;
  },
}));

describe('GameVoiceInput', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    order.length = 0;
    pesto.connect.mockImplementation(async () => {
      order.push('pesto-connect');
      return true;
    });
    pitchPlease.connect.mockImplementation(async () => {
      order.push('pitchplease-connect');
      return true;
    });
  });

  it('stops the previous engine before starting the other mode', async () => {
    const { GameVoiceInput } = await import('@/utils/pitchInput/gameVoiceInput');
    const input = new GameVoiceInput();
    const callbacks = { onNoteOn: vi.fn(), onNoteOff: vi.fn() };
    expect(await input.connect(callbacks, undefined, true, 1, 3, 'chord')).toBe(true);
    expect(await input.connect(callbacks, undefined, true, 1, 3, 'single')).toBe(true);
    expect(order).toEqual([
      'pitchplease-connect',
      'pitchplease-disconnect',
      'pesto-connect',
    ]);
  });

  it('selects the experimental worker only when explicitly requested', async () => {
    const { GameVoiceInput } = await import('@/utils/pitchInput/gameVoiceInput');
    const input = new GameVoiceInput();
    const callbacks = { onNoteOn: vi.fn(), onNoteOff: vi.fn() };
    await input.connect(callbacks, undefined, false, 1, 3, 'signalsmith');
    expect(pesto.connect).toHaveBeenLastCalledWith(undefined, false, 1, 'signalsmith');
    await input.connect(callbacks, undefined, false, 1, 3, 'single');
    expect(pesto.connect).toHaveBeenLastCalledWith(undefined, false, 1, 'pesto');
    expect(order).toEqual(['pesto-connect', 'pesto-disconnect', 'pesto-connect']);
  });

  it('disconnects the previous single-note controller before reconnecting', async () => {
    const { GameVoiceInput } = await import('@/utils/pitchInput/gameVoiceInput');
    const input = new GameVoiceInput();
    const callbacks = { onNoteOn: vi.fn(), onNoteOff: vi.fn() };
    expect(await input.connect(callbacks, undefined, true, 1, 3, 'single')).toBe(true);
    expect(await input.connect(callbacks, 'external-mic', false, 2, 3, 'single')).toBe(true);
    expect(order).toEqual([
      'pesto-connect',
      'pesto-disconnect',
      'pesto-connect',
    ]);
  });
});
