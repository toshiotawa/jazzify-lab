import React, { Suspense } from 'react';
import type { EarTrainingPianoOverlayHandle } from './EarTrainingPianoOverlay';

const LazyEarTrainingPianoOverlay = React.lazy(
  () => import('./EarTrainingPianoOverlay'),
);

export type { EarTrainingPianoOverlayHandle };

interface DeferredEarTrainingPianoOverlayProps {
  minMidi: number;
  maxMidi: number;
  onPianoKeyDown: (note: number) => void;
  onPianoKeyUp: (note: number) => void;
  allowHorizontalScroll?: boolean;
  pianoHeight?: number;
}

const pianoOverlayFallback = (pianoHeight: number) => (
  <div
    className="pointer-events-auto absolute inset-x-0 bottom-0 z-20 bg-slate-900/85"
    style={{ height: pianoHeight }}
    aria-hidden="true"
  />
);

const DeferredEarTrainingPianoOverlay = React.forwardRef<
  EarTrainingPianoOverlayHandle,
  DeferredEarTrainingPianoOverlayProps
>(({ pianoHeight = 88, ...props }, ref) => (
  <Suspense fallback={pianoOverlayFallback(pianoHeight)}>
    <LazyEarTrainingPianoOverlay ref={ref} pianoHeight={pianoHeight} {...props} />
  </Suspense>
));

DeferredEarTrainingPianoOverlay.displayName = 'DeferredEarTrainingPianoOverlay';

export default DeferredEarTrainingPianoOverlay;
