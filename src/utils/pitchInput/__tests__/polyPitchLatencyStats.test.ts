import { describe, expect, it } from 'vitest';
import { PolyPitchLatencyTracker } from '@/utils/pitchInput/polyPitchLatencyStats';

describe('PolyPitchLatencyTracker', () => {
  it('keeps first-note delivery separate from later playing samples', () => {
    const tracker = new PolyPitchLatencyTracker();
    tracker.record({
      captureQueueAgeMs: 4,
      workerQueueAgeMs: 2,
      processMs: 3,
      noteDeliveryMs: 40,
    });
    tracker.record({
      captureQueueAgeMs: 6,
      workerQueueAgeMs: 1,
      processMs: 2,
      noteDeliveryMs: 18,
    });

    expect(tracker.snapshot()).toMatchObject({
      captureQueueAgeMs: 6,
      workerQueueAgeMs: 1,
      processMs: 2,
      noteDeliveryMs: 18,
      firstNoteDeliveryMs: 40,
    });
    expect(tracker.snapshot().noteDeliveryMsP95).toBe(40);
  });
});
