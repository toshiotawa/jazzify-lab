// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RainbowPlayer from '../RainbowPlayer';
import { RainbowCategory } from '../RainbowCategory';

describe('RainbowPlayer', () => {
  const prototype = HTMLDialogElement.prototype;
  const original = Object.getOwnPropertyDescriptors(prototype);
  beforeEach(() => {
    Object.defineProperties(prototype, {
      showModal: { configurable: true, value: vi.fn() },
      close: { configurable: true, value: vi.fn() },
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Reflect.deleteProperty(prototype, 'showModal');
    Reflect.deleteProperty(prototype, 'close');
    Object.defineProperties(prototype, original);
  });

  it('launches the selected key group', () => {
    render(<RainbowCategory isEnglish={false} />);
    screen.getByText('運指・レインボウ');
    fireEvent.click(screen.getAllByText('本番（1分）')[1]);
    const frame = screen.getByTitle('Fingering Rainbow');
    if (!(frame instanceof HTMLIFrameElement)) throw new Error('Missing rainbow frame');
    expect(Object.fromEntries(new URL(frame.src).searchParams)).toEqual({
      mode: 'challenge', group: 'abdbgbb', seconds: '60',
    });
  });

  it.each(['challenge', 'practice'] as const)('validates the source and mode for %s', (mode) => {
    const onResult = vi.fn();
    const onClose = vi.fn();
    const { unmount } = render(<React.StrictMode>
      <RainbowPlayer group="eadg" mode={mode} onResult={onResult} onClose={onClose} />
    </React.StrictMode>);
    const frame = screen.getByTitle('Fingering Rainbow');
    if (!(frame instanceof HTMLIFrameElement)) throw new Error('Missing rainbow frame');
    const url = new URL(frame.src);
    expect(url.pathname).toBe('/games/rainbow/');
    expect(Object.fromEntries(url.searchParams)).toEqual({ mode, group: 'eadg', seconds: '60' });
    const send = (data: unknown, origin = location.origin, source = frame.contentWindow) =>
      window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
    const result = { type: 'rainbow:result', mode: 'challenge', score: 8 };
    send(result, 'https://example.invalid');
    send(result, location.origin, window);
    send({ ...result, mode: 'practice' });
    send({ ...result, score: 0.5 });
    expect(onResult).not.toHaveBeenCalled();
    send(result);
    expect(onResult).toHaveBeenCalledTimes(mode === 'challenge' ? 1 : 0);
    send({ type: 'rainbow:close' });
    const source = frame.contentWindow;
    unmount();
    send({ type: 'rainbow:close' }, location.origin, source);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
