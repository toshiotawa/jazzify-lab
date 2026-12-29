import { describe, expect, it } from 'vitest';
import { resolveDefensePlaybackGate } from '@/game/defense/defensePlaybackGate';

describe('defensePlaybackGate', () => {
  it('blocks countdown and play until the context is running', () => {
    expect(resolveDefensePlaybackGate('running')).toBe('ready');
    expect(resolveDefensePlaybackGate('suspended')).toBe('blocked');
    expect(resolveDefensePlaybackGate('closed')).toBe('blocked');
    expect(resolveDefensePlaybackGate('none')).toBe('blocked');
  });
});
