import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { PIXINotesRenderer, type PIXINotesRendererInstance } from '@/components/piano/PIXINotesRenderer';
import { getWindow } from '@/platform';
import { countWhiteKeysInMidiRange } from '@/utils/webKeyboardDisplayRange';

export interface EarTrainingPianoOverlayHandle {
  highlightKey: (midiNote: number, active: boolean) => void;
  setVoicingHints: (
    pendingMidiNotes: readonly number[],
    completedMidiNotes: readonly number[],
    referenceMidiNotes?: readonly number[],
  ) => void;
  setVoicingHintsByIntensity: (
    strongMidis: readonly number[],
    mediumMidis: readonly number[],
    softMidis: readonly number[],
    completedMidiNotes: readonly number[],
  ) => void;
  clearVoicingHints: () => void;
}

interface EarTrainingPianoOverlayProps {
  minMidi: number;
  maxMidi: number;
  onPianoKeyDown: (midiNote: number) => void;
  onPianoKeyUp: (midiNote: number) => void;
  allowHorizontalScroll?: boolean;
}

const PIANO_HEIGHT = 88;
const MIN_SCROLL_WHITE_KEY_WIDTH = 28;

const EarTrainingPianoOverlay = forwardRef<EarTrainingPianoOverlayHandle, EarTrainingPianoOverlayProps>(({
  minMidi,
  maxMidi,
  onPianoKeyDown,
  onPianoKeyUp,
  allowHorizontalScroll = false,
}, ref) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<PIXINotesRendererInstance | null>(null);
  const onPianoKeyDownRef = useRef(onPianoKeyDown);
  const onPianoKeyUpRef = useRef(onPianoKeyUp);
  const [renderer, setRenderer] = useState<PIXINotesRendererInstance | null>(null);
  const [pianoHeight, setPianoHeight] = useState(PIANO_HEIGHT);
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    onPianoKeyDownRef.current = onPianoKeyDown;
  }, [onPianoKeyDown]);

  useEffect(() => {
    onPianoKeyUpRef.current = onPianoKeyUp;
  }, [onPianoKeyUp]);

  useImperativeHandle(ref, () => ({
    highlightKey: (midiNote, active) => rendererRef.current?.highlightKey(midiNote, active),
    setVoicingHints: (pendingMidiNotes, completedMidiNotes, referenceMidiNotes) => {
      rendererRef.current?.setVoicingHints(pendingMidiNotes, completedMidiNotes, referenceMidiNotes ?? []);
    },
    setVoicingHintsByIntensity: (strongMidis, mediumMidis, softMidis, completedMidiNotes) => {
      rendererRef.current?.setVoicingHintsByIntensity(strongMidis, mediumMidis, softMidis, completedMidiNotes);
    },
    clearVoicingHints: () => {
      rendererRef.current?.clearVoicingHints();
    },
  }), []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) {
      return undefined;
    }

    const updateSize = () => {
      setPianoHeight(root.clientHeight || PIANO_HEIGHT);
      setContainerWidth(Math.max(320, Math.floor(root.clientWidth || getWindow().innerWidth)));
    };
    updateSize();

    const platformWindow = getWindow();
    platformWindow.addEventListener('resize', updateSize);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateSize);
      observer.observe(root);
    }

    return () => {
      platformWindow.removeEventListener('resize', updateSize);
      observer?.disconnect();
    };
  }, []);

  const whiteKeyCount = useMemo(
    () => countWhiteKeysInMidiRange(minMidi, maxMidi),
    [minMidi, maxMidi],
  );
  const pianoWidth = useMemo(() => {
    const viewportWidth = containerWidth || getWindow().innerWidth;
    if (!allowHorizontalScroll) return viewportWidth;
    return Math.max(viewportWidth, whiteKeyCount * MIN_SCROLL_WHITE_KEY_WIDTH);
  }, [allowHorizontalScroll, containerWidth, whiteKeyCount]);

  const handleRendererReady = useCallback((nextRenderer: PIXINotesRendererInstance | null) => {
    rendererRef.current = nextRenderer;
    setRenderer(nextRenderer);
    if (!nextRenderer) {
      return;
    }

    nextRenderer.setKeyCallbacks(
      note => onPianoKeyDownRef.current(note),
      note => onPianoKeyUpRef.current(note),
    );
  }, []);

  useEffect(() => {
    if (!renderer) {
      return;
    }

    const viewportWidth = containerWidth || getWindow().innerWidth;
    const fittedWhiteKeyWidth = viewportWidth / Math.max(1, whiteKeyCount);
    const whiteKeyWidth = allowHorizontalScroll
      ? Math.max(fittedWhiteKeyWidth, MIN_SCROLL_WHITE_KEY_WIDTH)
      : fittedWhiteKeyWidth;
    renderer.updateSettings({
      noteNameStyle: 'abc',
      simpleDisplayMode: true,
      pianoHeight,
      noteHeight: 12,
      noteWidth: Math.max(whiteKeyWidth - 2, 16),
      transpose: 0,
      practiceGuide: 'off',
      showHitLine: false,
      viewportHeight: pianoHeight,
      timingAdjustment: 0,
    });
    renderer.setTouchActionMode(allowHorizontalScroll ? 'pan-x' : 'none');
  }, [allowHorizontalScroll, containerWidth, pianoHeight, renderer, whiteKeyCount]);

  return (
    <div
      ref={rootRef}
      className="pointer-events-auto absolute inset-x-0 bottom-0 z-20 h-[var(--battle-piano-height,88px)] bg-black/20"
    >
      <div className={allowHorizontalScroll ? 'absolute inset-0 overflow-x-auto overflow-y-hidden' : 'absolute inset-0 overflow-hidden'}>
        <div
          className={allowHorizontalScroll ? 'h-full' : 'h-full w-full'}
          style={allowHorizontalScroll ? { width: pianoWidth, height: pianoHeight } : undefined}
        >
          <PIXINotesRenderer
            width={pianoWidth}
            height={pianoHeight}
            minMidi={minMidi}
            maxMidi={maxMidi}
            onReady={handleRendererReady}
            className={allowHorizontalScroll ? 'h-full' : 'h-full w-full'}
          />
        </div>
      </div>
    </div>
  );
});

EarTrainingPianoOverlay.displayName = 'EarTrainingPianoOverlay';

export default EarTrainingPianoOverlay;
