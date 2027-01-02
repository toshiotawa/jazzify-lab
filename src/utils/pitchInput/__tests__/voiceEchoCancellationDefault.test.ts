import { describe, expect, it } from 'vitest';
import {
  resolveMicSpeakerEchoDefault,
  voiceRouteSnapshot,
} from '@/utils/pitchInput/voiceEchoCancellationDefault';

describe('resolveMicSpeakerEchoDefault', () => {
  it('defaults echo cancellation on for a built-in mic and speaker', () => {
    expect(resolveMicSpeakerEchoDefault([
      { kind: 'audioinput', deviceId: 'default', label: 'iPhone Microphone' },
      { kind: 'audiooutput', deviceId: 'default', label: 'Speaker' },
    ], 'default', 'default')).toBe(true);
  });

  it('defaults echo cancellation off when the output is headphones', () => {
    expect(resolveMicSpeakerEchoDefault([
      { kind: 'audioinput', deviceId: 'default', label: 'iPhone Microphone' },
      { kind: 'audiooutput', deviceId: 'default', label: 'Headphones' },
    ], 'default', 'default')).toBe(false);
  });

  it('treats an unlabeled default route as speaker until labels arrive', () => {
    expect(resolveMicSpeakerEchoDefault([
      { kind: 'audioinput', deviceId: 'default', label: '' },
      { kind: 'audiooutput', deviceId: 'default', label: '' },
    ], null, null)).toBe(true);
  });

  it('changes the route snapshot when a headset appears', () => {
    const before = voiceRouteSnapshot([
      { kind: 'audioinput', deviceId: 'built-in', label: 'Mic' },
    ]);
    const after = voiceRouteSnapshot([
      { kind: 'audioinput', deviceId: 'built-in', label: 'Mic' },
      { kind: 'audiooutput', deviceId: 'headset', label: 'Headphones' },
    ]);
    expect(after).not.toBe(before);
  });
});
