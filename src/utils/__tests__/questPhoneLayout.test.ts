import { afterEach, describe, expect, it, vi } from 'vitest';
import { matchesQuestPhoneLayout, QUEST_PHONE_LAYOUT_QUERY } from '@/utils/questPhoneLayout';

describe('quest phone layout', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('treats narrow or short viewports as the map-only quest layout', () => {
    const matchMedia = vi.fn((query: string) => ({
      matches: query === QUEST_PHONE_LAYOUT_QUERY,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
      onchange: null,
    }));
    vi.stubGlobal('matchMedia', matchMedia);

    expect(QUEST_PHONE_LAYOUT_QUERY).toBe('(max-width: 767px), (max-height: 500px)');
    expect(matchesQuestPhoneLayout()).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith(QUEST_PHONE_LAYOUT_QUERY);
  });
});
