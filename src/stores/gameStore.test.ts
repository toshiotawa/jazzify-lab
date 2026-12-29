import { beforeEach, describe, expect, it } from 'vitest';
import { stripRetiredVoiceSettings, useGameStore } from '@/stores/gameStore';

describe('useGameStore updateSettings', () => {
  beforeEach(() => {
    useGameStore.getState().resetSettings();
  });

  it('部分更新で selectedMidiDevice を維持する', () => {
    useGameStore.getState().updateSettings({ selectedMidiDevice: 'device-abc' });
    useGameStore.getState().updateSettings({ midiVolume: 0.4 });

    expect(useGameStore.getState().settings.selectedMidiDevice).toBe('device-abc');
    expect(useGameStore.getState().settings.midiVolume).toBe(0.4);
  });

  it('部分更新で inputMethod を維持する', () => {
    useGameStore.getState().updateSettings({ inputMethod: 'voice', selectedAudioDevice: 'mic-1' });
    useGameStore.getState().updateSettings({ soundEffectVolume: 0.5 });

    expect(useGameStore.getState().settings.inputMethod).toBe('voice');
    expect(useGameStore.getState().settings.selectedAudioDevice).toBe('mic-1');
    expect(useGameStore.getState().settings.soundEffectVolume).toBe(0.5);
  });

  it('voiceSensitivity の既定値は 3 で 1〜5 にクランプされる', () => {
    expect(useGameStore.getState().settings.voiceSensitivity).toBe(3);
    useGameStore.getState().updateSettings({ voiceSensitivity: 10 });
    expect(useGameStore.getState().settings.voiceSensitivity).toBe(5);
    useGameStore.getState().updateSettings({ voiceSensitivity: 0 });
    expect(useGameStore.getState().settings.voiceSensitivity).toBe(1);
  });

  it('voiceRecognitionMode の既定値は chord で、single に切り替えられる', () => {
    expect(useGameStore.getState().settings.voiceRecognitionMode).toBe('chord');
    useGameStore.getState().updateSettings({ voiceRecognitionMode: 'single' });
    expect(useGameStore.getState().settings.voiceRecognitionMode).toBe('single');
  });

  it('discards retired echo cancellation and output route settings', () => {
    const saved = {
      voiceEchoCancellation: true,
      voiceOutputRoute: 'headphones',
      voiceSensitivity: 4,
    };
    stripRetiredVoiceSettings(saved);
    expect(saved).toEqual({ voiceSensitivity: 4 });
  });
});
