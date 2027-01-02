import { useSyncExternalStore } from 'react';
import {
  getVoiceInputRuntimeStatus,
  subscribeVoiceInputRuntimeStatus,
} from '@/utils/pitchInput/voiceInputRuntimeStatus';

const getNoteHeard = (): boolean => getVoiceInputRuntimeStatus().noteHeard;

export const useVoiceNoteHeard = (): boolean => useSyncExternalStore(
  subscribeVoiceInputRuntimeStatus,
  getNoteHeard,
  getNoteHeard,
);

export const useVoiceStartBlocked = (inputMethod: string): boolean => {
  const noteHeard = useVoiceNoteHeard();
  return inputMethod === 'voice' && !noteHeard;
};
