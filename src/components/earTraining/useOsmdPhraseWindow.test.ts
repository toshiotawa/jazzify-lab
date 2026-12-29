import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EarTrainingChordVoicingPhrasePlayer } from '@/utils/earTrainingChordVoicingPhrasePlayer';
import { useOsmdPhraseWindow } from './useOsmdPhraseWindow';

vi.mock('@/utils/earTrainingPhrasePitchShift', () => ({}));

vi.mock('@/utils/prefetchEarTrainingLobbyAssets', () => ({
  fetchEarTrainingMusicXml: async (url: string) =>
    `<score-partwise><part id="${url}"><measure number="9"/></part></score-partwise>`,
  fetchEarTrainingMidi: async () => null,
}));

const buffer: AudioBuffer = {
  duration: 1, sampleRate: 44100, length: 44100, numberOfChannels: 1,
  getChannelData: () => new Float32Array(44100),
  copyFromChannel: () => undefined, copyToChannel: () => undefined,
};

const setup = () => {
  const player = new EarTrainingChordVoicingPhrasePlayer();
  const prepare = vi.spyOn(player, 'prepare').mockImplementation(async url => ({
    url, buffer,
  }));
  const phrases = [0, 1].map(index => ({
    id: String(index), stage_id: 's', order_index: index, note_count: 1,
    loop_duration_sec: 4, audio_duration_sec: 4, audio_url: `/${index}.mp3`,
    music_xml_url: `/${index}.xml`, chords: [],
  }));
  const getPlayer = () => player;
  const mount = () => renderHook((activeIndex: number) => useOsmdPhraseWindow({
    phrases, activeIndex, getPlayer, transpose: 0, speed: 100, selfPaced: false, countIn: false,
  }), { initialProps: 0 });
  return { prepare, mount };
};

describe('OSMDバトルの開始条件', () => {
  it('2枚の描画後でも2本目の音源が未準備なら開始不可。切替は該当譜面の表示を待つ', async () => {
    const { prepare, mount } = setup();
    let release: () => void = () => undefined;
    const delayed = new Promise<void>(resolve => { release = resolve; });
    prepare.mockImplementation(async url => {
      if (url.endsWith('1.mp3')) await delayed;
      return { url, buffer };
    });
    const { result, rerender } = mount();
    await waitFor(() => expect(result.current.scores.size).toBe(2));
    act(() => {
      for (const [index, xml] of result.current.scores) result.current.onRenderState(index, xml, 'ready');
    });
    expect(result.current.ready).toBe(false);
    await act(async () => { release(); await delayed; });
    await waitFor(() => expect(result.current.ready).toBe(true));

    const activated = vi.fn();
    act(() => { void result.current.waitForScore(1, result.current.scores.get(1) ?? '').then(activated); });
    expect(activated).not.toHaveBeenCalled();
    rerender(1);
    await waitFor(() => expect(activated).toHaveBeenCalledWith(true));
  });

  it('連結予約は次譜面が描画済みなら表示切替を待たない', async () => {
    const { mount } = setup();
    const { result } = mount();
    await waitFor(() => expect(result.current.scores.size).toBe(2));
    act(() => {
      for (const [index, xml] of result.current.scores) result.current.onRenderState(index, xml, 'ready');
    });
    await waitFor(() => expect(result.current.ready).toBe(true));

    const rendered = vi.fn();
    const activated = vi.fn();
    act(() => {
      void result.current.waitForScoreRendered(1, result.current.scores.get(1) ?? '').then(rendered);
      void result.current.waitForScore(1, result.current.scores.get(1) ?? '').then(activated);
    });
    await waitFor(() => expect(rendered).toHaveBeenCalledWith(true));
    expect(activated).not.toHaveBeenCalled();
  });

  it('音源の取得失敗と描画失敗ではSTARTを解放しない', async () => {
    const { prepare, mount } = setup();
    prepare.mockRejectedValueOnce(new Error('offline'));
    const { result } = mount();
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.ready).toBe(false);
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.scores.size).toBe(2));
    expect(result.current.failed).toBe(false);
    act(() => {
      for (const [index, xml] of result.current.scores) {
        result.current.onRenderState(index, xml, index === 0 ? 'ready' : 'error');
      }
    });
    expect(result.current.ready).toBe(false);
    expect(result.current.failed).toBe(true);
  });
});
