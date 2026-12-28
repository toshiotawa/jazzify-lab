// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BalloonPlayer from '../BalloonPlayer';
import { BalloonCategory } from '../BalloonCategory';
import { fetchBalloonPresets, type BalloonConfig } from '@/platform/balloonLongTone';

vi.mock('@/platform/balloonLongTone', () => ({ fetchBalloonPresets: vi.fn() }));

const config: BalloonConfig = {
  notes: ['C4', 'D#4'], order: 'ordered', seconds: 90, octaves: true, transpose: -2,
};

describe('BalloonPlayer', () => {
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

  it('loads the presets once on expansion and launches the selected accidental group', async () => {
    const base = { ...config, order: 'random', seconds: 60 } as const;
    vi.mocked(fetchBalloonPresets).mockResolvedValueOnce([
      { ...base, id: '1', category: 'white', notes: ['C4'] },
      { ...base, id: '2', category: 'black', notes: ['D#4'] },
      { ...base, id: '3', category: 'mixed' },
    ]);
    const { rerender } = render(<BalloonCategory instrument="flute" isEnglish={false} />);
    expect(fetchBalloonPresets).not.toHaveBeenCalled();
    const category = screen.getByText('ミニゲーム');
    fireEvent.click(category);
    await screen.findByText('臨時記号あり');
    screen.getByText('臨時記号なし');
    screen.getByText('混合');
    rerender(<BalloonCategory instrument="flute" isEnglish />);
    screen.getByText('No accidentals');
    screen.getByText('With accidentals');
    screen.getByText('Mixed');
    rerender(<BalloonCategory instrument="flute" isEnglish={false} />);
    fireEvent.click(category);
    fireEvent.click(category);
    expect(fetchBalloonPresets).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText('練習（エンドレス）')).toHaveLength(6);
    screen.getByText('運指・レインボウ');
    fireEvent.click(screen.getAllByText('本番（1分）')[1]);
    const frame = screen.getByTitle('Balloon Long Tone');
    if (!(frame instanceof HTMLIFrameElement)) throw new Error('Missing balloon frame');
    expect(Object.fromEntries(new URL(frame.src).searchParams)).toMatchObject({
      category: 'black', instrument: 'flute', notes: 'D#4', mode: 'challenge', seconds: '60', order: 'random',
    });
  });

  it.each(['challenge', 'practice'] as const)('validates the source and mode for %s', (mode) => {
    const onResult = vi.fn();
    const onClose = vi.fn();
    const { unmount } = render(<React.StrictMode>
      <BalloonPlayer config={config} mode={mode} onResult={onResult} onClose={onClose} />
    </React.StrictMode>);
    const frame = screen.getByTitle('Balloon Long Tone');
    if (!(frame instanceof HTMLIFrameElement)) throw new Error('Missing balloon frame');
    const url = new URL(frame.src);
    expect(url.pathname).toBe('/games/balloon/');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      mode, notes: 'C4,D#4', order: 'ordered', seconds: '90', octaves: '1', transpose: '-2',
    });
    const send = (data: unknown, origin = location.origin, source = frame.contentWindow) =>
      window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
    const result = { type: 'balloon:result', mode: 'challenge', score: 45 };
    send(result, 'https://example.invalid');
    send(result, location.origin, window);
    send({ ...result, mode: 'practice' });
    send({ ...result, score: NaN });
    send({ ...result, score: 0.5 });
    expect(onResult).not.toHaveBeenCalled();
    send(result);
    expect(onResult).toHaveBeenCalledTimes(mode === 'challenge' ? 1 : 0);
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const urlToShare = 'https://jazzify.jp/games/balloon/';
    send({ type: 'balloon:share', text: `Score 45 ${urlToShare}` });
    const intent = new URL(String(open.mock.calls[0]?.[0]));
    expect(intent.origin).toBe('https://twitter.com');
    expect(Object.fromEntries(intent.searchParams)).toEqual({ text: 'Score 45', url: urlToShare });
    send({ type: 'balloon:close' });
    const source = frame.contentWindow;
    unmount();
    send({ type: 'balloon:close' }, location.origin, source);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
