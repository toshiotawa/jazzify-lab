import { expect, it, vi } from 'vitest';
import { FantasyPIXIInstance } from '../FantasyPIXIRenderer';

it('回転後も敵リストの更新なしでモンスターを描画領域の中央に保つ', () => {
  const canvas = document.createElement('canvas');
  const translate = vi.fn();
  const noop = (): void => undefined;
  const context = {
    setTransform: noop, save: noop, restore: noop, clearRect: noop, fillRect: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    translate, beginPath: noop, arc: noop, fill: noop, drawImage: noop,
  };
  Object.defineProperty(canvas, 'getContext', { value: () => context });
  const raf = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1);
  const renderer = new FantasyPIXIInstance(canvas, 844, 180);
  try {
    renderer.setDefaultMonsterIcon('preview.png');
    for (const width of [844, 390, 932]) {
      renderer.resize(width, 180);
      raf.mock.calls[raf.mock.calls.length - 1][0](0);
      expect(translate).toHaveBeenLastCalledWith(width / 2, expect.any(Number));
    }
  } finally {
    renderer.destroy();
    raf.mockRestore();
  }
});
