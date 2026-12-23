import { describe, expect, it } from 'vitest';
import { getLpDiscordCommunityShot } from '@/components/landing/landingAssets';

describe('getLpDiscordCommunityShot', () => {
  it('uses the Japanese community artwork for the Japanese LP', () => {
    const shot = getLpDiscordCommunityShot(false);
    expect(shot.src).toBe('/newLP/discord-community-ja.webp');
    expect(shot.mobileSrc).toBe('/newLP/discord-community-ja-640.webp');
  });

  it('keeps the English community artwork for the English LP', () => {
    const shot = getLpDiscordCommunityShot(true);
    expect(shot.src).toBe('/newLP/discord-community.webp');
    expect(shot.mobileSrc).toBe('/newLP/discord-community-640.webp');
  });
});
