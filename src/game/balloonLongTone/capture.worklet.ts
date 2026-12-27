/// <reference lib="webworker" />

/** Copies microphone samples into a reusable window and posts it about 30 times a second. */
class BalloonCaptureProcessor extends AudioWorkletProcessor {
  private readonly windowSize: number;
  private readonly hop: number;
  private readonly ring: Float32Array;
  private write = 0;
  private filled = 0;
  private sinceHop = 0;
  private readonly slots: Float32Array[];
  private readonly busy: boolean[];

  constructor() {
    super();
    this.windowSize = sampleRate > 80000 ? 8192 : 4096;
    this.hop = Math.max(1, Math.round(sampleRate / 30));
    this.ring = new Float32Array(this.windowSize * 2);
    this.slots = [new Float32Array(this.windowSize), new Float32Array(this.windowSize)];
    this.busy = [false, false];
    this.port.onmessage = (event: MessageEvent<{ slot: number; buffer: ArrayBuffer }>) => {
      const slot = event.data.slot;
      if (slot !== 0 && slot !== 1) return;
      this.slots[slot] = new Float32Array(event.data.buffer);
      this.busy[slot] = false;
    };
  }

  process(inputs: Float32Array[][]): boolean {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      this.ring[this.write] = channel[i] ?? 0;
      this.write = (this.write + 1) % this.ring.length;
      if (this.filled < this.ring.length) this.filled += 1;
      this.sinceHop += 1;
      if (this.sinceHop < this.hop || this.filled < this.windowSize) continue;
      this.sinceHop = 0;
      const slot = this.busy[0] ? (this.busy[1] ? -1 : 1) : 0;
      if (slot < 0) continue;
      const target = this.slots[slot];
      if (!target) continue;
      let read = (this.write - this.windowSize + this.ring.length) % this.ring.length;
      for (let n = 0; n < this.windowSize; n++) {
        target[n] = this.ring[read] ?? 0;
        read = (read + 1) % this.ring.length;
      }
      this.busy[slot] = true;
      this.port.postMessage({ slot, rate: sampleRate, buffer: target.buffer }, [target.buffer]);
    }
    return true;
  }
}

registerProcessor('balloon-capture', BalloonCaptureProcessor);
