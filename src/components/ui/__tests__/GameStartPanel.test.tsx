import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetVoiceInputRuntimeStatus, updateVoiceInputRuntimeStatus } from '@/utils/pitchInput/voiceInputRuntimeStatus';
import { GameStartPanel } from '@/components/ui/GameStartPanel';

vi.mock('@/components/ui/InputMethodSelector', () => ({
  InputMethodSelector: () => <div>input-method</div>,
}));

const inputMethodState = vi.hoisted(() => ({ current: 'midi' }));

vi.mock('@/stores/gameStore', () => ({
  useGameStore: (selector: (state: { settings: { inputMethod: string } }) => unknown) =>
    selector({ settings: { inputMethod: inputMethodState.current } }),
}));

describe('GameStartPanel', () => {
  beforeEach(() => {
    inputMethodState.current = 'midi';
    resetVoiceInputRuntimeStatus();
  });

  it('lets the player switch practice mode and start', () => {
    const onPracticeModeChange = vi.fn();
    const onStart = vi.fn();
    render(
      <GameStartPanel
        title="Stage"
        practiceMode={false}
        canChangePracticeMode
        onPracticeModeChange={onPracticeModeChange}
        startLabel="START"
        onStart={onStart}
        midiDeviceId={null}
        onMidiDeviceChange={() => undefined}
        isMidiConnected={false}
        isEnglishCopy={false}
        locale="ja"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '練習' }));
    expect(onPracticeModeChange).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'START' }));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(screen.getByText('input-method')).toBeVisible();
  });

  it('keeps voice start disabled until the first note is heard', async () => {
    inputMethodState.current = 'voice';
    const onStart = vi.fn();
    render(
      <GameStartPanel
        title="Stage"
        practiceMode={false}
        canChangePracticeMode
        onPracticeModeChange={() => undefined}
        startLabel="START"
        onStart={onStart}
        midiDeviceId={null}
        onMidiDeviceChange={() => undefined}
        isMidiConnected={false}
        isEnglishCopy={false}
        locale="ja"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'START' }));
    expect(onStart).not.toHaveBeenCalled();
    act(() => {
      updateVoiceInputRuntimeStatus({ noteHeard: true });
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'START' })).toHaveProperty('disabled', false));
    fireEvent.click(screen.getByRole('button', { name: 'START' }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('keeps start disabled until input is ready', () => {
    const onStart = vi.fn();
    render(
      <GameStartPanel
        title="Stage"
        practiceMode={false}
        canChangePracticeMode
        onPracticeModeChange={() => undefined}
        startLabel="START"
        startDisabled
        onStart={onStart}
        midiDeviceId={null}
        onMidiDeviceChange={() => undefined}
        isMidiConnected={false}
        isEnglishCopy={false}
        locale="ja"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'START' }));
    expect(onStart).not.toHaveBeenCalled();
  });

  it('keeps the start panel scrollable from the top', () => {
    const { container } = render(
      <GameStartPanel
        title="Stage"
        practiceMode={false}
        canChangePracticeMode
        onPracticeModeChange={() => undefined}
        startLabel="START"
        onStart={() => undefined}
        midiDeviceId={null}
        onMidiDeviceChange={() => undefined}
        isMidiConnected={false}
        isEnglishCopy={false}
        locale="ja"
      />,
    );

    const overlay = container.firstElementChild;
    expect(overlay?.className).toContain('overflow-y-auto');
    expect(overlay?.className).not.toContain('items-center');
    expect(overlay?.querySelector('.min-h-full')).not.toBeNull();
    expect(overlay?.querySelector('.my-auto')).not.toBeNull();
  });
});
