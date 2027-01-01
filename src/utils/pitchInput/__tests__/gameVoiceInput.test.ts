import { beforeEach, describe, expect, it, vi } from 'vitest';

const pesto = vi.hoisted(() => ({
  connect: vi.fn().mockResolvedValue(true),
  disconnect: vi.fn().mockResolvedValue(undefined),
  setSensitivity: vi.fn(),
  setExpectedPitchCandidates: vi.fn(),
  setInstrumentFamily: vi.fn(),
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
    setExpectedPitchCandidates = pesto.setExpectedPitchCandidates;
    setInstrumentFamily = pesto.setInstrumentFamily;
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
    expect(await input.connect(callbacks, undefined, 1, 3, 'chord')).toBe(true);
    expect(await input.connect(callbacks, undefined, 1, 3, 'single')).toBe(true);
    expect(order).toEqual([
      'pitchplease-connect',
      'pitchplease-disconnect',
      'pesto-connect',
    ]);
  });

  it('disconnects the previous single-note controller before reconnecting', async () => {
    const { GameVoiceInput } = await import('@/utils/pitchInput/gameVoiceInput');
    const input = new GameVoiceInput();
    const callbacks = { onNoteOn: vi.fn(), onNoteOff: vi.fn() };
    expect(await input.connect(callbacks, undefined, 1, 3, 'single')).toBe(true);
    expect(await input.connect(callbacks, 'external-mic', 2, 3, 'single')).toBe(true);
    expect(order).toEqual([
      'pesto-connect',
      'pesto-disconnect',
      'pesto-connect',
    ]);
  });

  it('forwards score candidates to PESTO and only the pitch-class mask to PitchPlease', async () => {
    const { GameVoiceInput } = await import('@/utils/pitchInput/gameVoiceInput');
    const input = new GameVoiceInput();
    const callbacks = { onNoteOn: vi.fn(), onNoteOff: vi.fn() };
    const candidates = { pitchClassMask: 1, midis: [60], repeatPitchClassMask: 1 };
    input.setExpectedPitchCandidates(candidates);
    expect(await input.connect(callbacks, undefined, 1, 3, 'single')).toBe(true);
    expect(pesto.setExpectedPitchCandidates).toHaveBeenCalledWith(candidates);
    expect(await input.connect(callbacks, undefined, 1, 3, 'chord')).toBe(true);
    expect(pitchPlease.setExpectedPitchClassMask).toHaveBeenCalledWith(1);
  });

  it('reconnects the same chord engine with the new microphone session', async () => {
    const { GameVoiceInput } = await import('@/utils/pitchInput/gameVoiceInput');
    const input = new GameVoiceInput();
    const callbacks = { onNoteOn: vi.fn(), onNoteOff: vi.fn() };
    expect(await input.connect(callbacks, undefined, 1, 3, 'chord')).toBe(true);
    expect(await input.connect(callbacks, 'external-mic', 1, 3, 'chord')).toBe(true);
    expect(order).toEqual([
      'pitchplease-connect',
      'pitchplease-connect',
    ]);
    expect(pitchPlease.connect).toHaveBeenLastCalledWith(callbacks, 'external-mic', 1, 3, false);
  });

  it('restores score candidates after reconnecting the same engine', async () => {
    const { GameVoiceInput } = await import('@/utils/pitchInput/gameVoiceInput');
    const input = new GameVoiceInput();
    const callbacks = { onNoteOn: vi.fn(), onNoteOff: vi.fn() };
    const candidates = { pitchClassMask: 1, midis: [60], repeatPitchClassMask: 1 };
    input.setExpectedPitchCandidates(candidates);
    expect(await input.connect(callbacks, undefined, 1, 3, 'single')).toBe(true);
    pesto.setExpectedPitchCandidates.mockClear();
    expect(await input.connect(callbacks, 'external-mic', 2, 3, 'single')).toBe(true);
    expect(pesto.setExpectedPitchCandidates).toHaveBeenCalledWith(candidates);
  });
});
