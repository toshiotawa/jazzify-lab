#!/usr/bin/env node
// Production Worker/Worklet + simulated main-thread OSMD/Canvas load benchmark.
import { createServer } from 'node:http';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { extname, resolve, dirname, basename } from 'node:path';
import { createHash } from 'node:crypto';

const { chromium } = await import(process.env.PESTO_PLAYWRIGHT_MODULE ?? 'playwright');
const [manifestPath, outputPath] = process.argv.slice(2);
if (!manifestPath || !outputPath) {
  throw new Error('Usage: node scripts/pesto/benchmark-pesto-gameplay.mjs <fixtures.json> <output.json>');
}

const durationSec = Number(process.env.PESTO_BENCHMARK_SECONDS ?? 30);
const isolated = process.env.PESTO_BENCHMARK_ISOLATED === '1';
const enableMainLoad = process.env.PESTO_GAMEPLAY_LOAD !== '0';
const frameDrawMs = Number(process.env.PESTO_FRAME_DRAW_MS ?? 4);
const phraseSpikeMs = Number(process.env.PESTO_PHRASE_SPIKE_MS ?? 35);
const phraseSpikePeriodMs = Number(process.env.PESTO_PHRASE_SPIKE_PERIOD_MS ?? 2000);
if (!(durationSec > 0) || frameDrawMs < 0 || phraseSpikeMs < 0 || phraseSpikePeriodMs < 200) {
  throw new Error('Invalid benchmark options');
}

const dist = new URL('../../dist/', import.meta.url);
const currentWorker = (await readdir(new URL('assets/', dist))).find((file) => /^pestoPitchWorker-.*\.js$/.test(file));
if (!currentWorker) throw new Error('Run npm run build:app first');

const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const sampleIds = ['salamander-phrase-250', 'felt-phrase-250', 'salamander-repeat-200-0', 'felt-repeat-200-0'];
const parts = [];
const events = [];
const hashes = {};
let length = 0;
for (const id of sampleIds) {
  const fixture = manifest.cases.find((item) => item.id === id);
  if (!fixture) throw new Error(`Missing ${id}`);
  const bytes = await readFile(resolve(dirname(manifestPath), 'fixtures', basename(fixture.file)));
  hashes[id] = createHash('sha256').update(bytes).digest('hex');
  if (hashes[id] !== fixture.pcmSha256) throw new Error(`PCM checksum mismatch: ${id}`);
  const pcm = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  parts.push(pcm);
  const isRepeatCase = id.includes('repeat');
  events.push(...fixture.events.map((event) => ({
    ...event,
    isRepeat: isRepeatCase,
    onset: event.onset + length / 48000,
    offset: event.offset + length / 48000,
  })));
  length += pcm.length;
}
const combined = new Float32Array(length);
let offset = 0;
for (const part of parts) {
  combined.set(part, offset);
  offset += part.length;
}

const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url, 'http://localhost').pathname;
    if (isolated) {
      response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
      response.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    }
    if (path === '/') {
      response.setHeader('Content-Type', 'text/html');
      response.end('<!doctype html><title>PESTO gameplay load benchmark</title><canvas id="osmd" width="1280" height="720"></canvas>');
      return;
    }
    if (path === '/piano.f32') {
      response.end(Buffer.from(combined.buffer));
      return;
    }
    const file = new URL(`.${path}`, dist);
    if (!file.href.startsWith(dist.href)) throw new Error('Invalid path');
    const contentTypes = {
      '.js': 'text/javascript',
      '.mjs': 'text/javascript',
      '.wasm': 'application/wasm',
      '.json': 'application/json',
    };
    response.setHeader('Content-Type', contentTypes[extname(file.pathname)] ?? 'application/octet-stream');
    response.end(await readFile(file));
  } catch {
    response.statusCode = 404;
    response.end();
  }
});

await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PESTO_CHROME_PATH,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
});

try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const result = await page.evaluate(async ({
    workerFile,
    durationSec,
    events,
    enableMainLoad,
    frameDrawMs,
    phraseSpikeMs,
    phraseSpikePeriodMs,
  }) => {
    const monotonicNowMs = () => (
      typeof performance.timeOrigin === 'number' ? performance.timeOrigin : 0
    ) + performance.now();

    const messages = [];
    const deliveryDelays = [];
    const context = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
    const worker = new Worker(`/assets/${workerFile}`, { type: 'module' });
    const channel = new MessageChannel();
    worker.postMessage({ type: 'connectPort' }, [channel.port1]);
    worker.onmessage = (event) => {
      const data = event.data;
      const nowEpoch = monotonicNowMs();
      if (data?.type === 'noteOn') {
        const postedEpoch = typeof data.postedEpochMs === 'number' ? data.postedEpochMs : null;
        if (postedEpoch !== null) deliveryDelays.push(Math.max(0, nowEpoch - postedEpoch));
      }
      messages.push({ ...data, receivedMs: performance.now(), receivedContextTime: context.currentTime });
    };

    const waitFor = async (predicate) => {
      const start = performance.now();
      while (!predicate()) {
        if (performance.now() - start > 30000) throw new Error('Worker timeout');
        await new Promise((resolveWait) => setTimeout(resolveWait, 10));
      }
    };

    const busyWait = (ms) => {
      if (ms <= 0) return;
      const end = performance.now() + ms;
      while (performance.now() < end) {
        // Simulate synchronous OSMD layout / Canvas draw cost.
      }
    };

    let loadTimer = null;
    let spikeTimer = null;
    try {
      worker.postMessage({
        type: 'init',
        pitchEngine: 'pesto',
        generationId: 1,
        sensitivity: 3,
        sensitivityScale: 'ui5',
        shiftSemitones: 0,
        config: { pitchStableFrames: 4, fastResponse: false },
        diagnostics: {
          deviceLabel: 'gameplay benchmark',
          sampleRate: 48000,
          requestedEchoCancellation: false,
          actualEchoCancellation: false,
        },
      });
      await waitFor(() => messages.some((m) => m.type === 'ready' || m.type === 'error'));
      if (messages.some((m) => m.type === 'error')) throw new Error('Worker initialization failed');

      const pcm = new Float32Array(await (await fetch('/piano.f32')).arrayBuffer());
      const audio = context.createBuffer(1, pcm.length, 48000);
      audio.copyToChannel(pcm, 0);
      const source = context.createBufferSource();
      source.buffer = audio;
      source.loop = true;
      await context.audioWorklet.addModule('/js/audio/pesto-capture-worklet.js');
      const worklet = new AudioWorkletNode(context, 'pesto-capture-processor');
      worklet.port.postMessage({ type: 'connectWorker', port: channel.port2 }, [channel.port2]);
      worklet.port.postMessage({ type: 'resetCapture', generationId: 1 });
      const mute = context.createGain();
      mute.gain.value = 0;
      source.connect(worklet).connect(mute).connect(context.destination);
      await context.resume();

      const canvas = document.getElementById('osmd');
      const ctx2d = canvas instanceof HTMLCanvasElement ? canvas.getContext('2d') : null;
      if (enableMainLoad) {
        loadTimer = setInterval(() => {
          if (ctx2d) {
            ctx2d.clearRect(0, 0, canvas.width, canvas.height);
            ctx2d.fillRect((performance.now() % 1000), 100, 120, 40);
          }
          busyWait(frameDrawMs);
        }, 16.7);
        if (phraseSpikeMs > 0) {
          spikeTimer = setInterval(() => {
            busyWait(phraseSpikeMs);
          }, phraseSpikePeriodMs);
        }
      }

      const startAt = context.currentTime + 0.05;
      source.start(startAt);
      await new Promise((resolveRun) => setTimeout(resolveRun, durationSec * 1000));
      if (loadTimer !== null) clearInterval(loadTimer);
      if (spikeTimer !== null) clearInterval(spikeTimer);

      worker.postMessage({ type: 'dumpDiagnostics' });
      await waitFor(() => messages.some((m) => m.type === 'diagnosticState'));
      const diagnostics = messages.findLast((m) => m.type === 'diagnosticState').diagnostics;
      const ons = messages.filter((m) => m.type === 'noteOn');
      const expected = [];
      for (let loop = 0; loop * audio.duration < durationSec; loop += 1) {
        for (const event of events) {
          const onset = startAt + loop * audio.duration + event.onset;
          if (onset + 0.25 < context.currentTime) expected.push({ ...event, onset });
        }
      }
      const used = new Set();
      let repeatExpected = 0;
      let repeatMatched = 0;
      for (let i = 0; i < expected.length; i += 1) {
        const event = expected[i];
        if (event.isRepeat) repeatExpected += 1;
        const deadline = Math.min(event.onset + 0.25, expected[i + 1]?.onset ?? Infinity);
        const idx = ons.findIndex((m, idx2) => (
          !used.has(idx2) && m.note === event.midi
          && m.receivedContextTime >= event.onset && m.receivedContextTime < deadline
        ));
        if (idx >= 0) {
          used.add(idx);
          if (event.isRepeat) repeatMatched += 1;
        }
      }
      const sortedDelays = [...deliveryDelays].sort((a, b) => a - b);
      const pct = (arr, p) => arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] ?? 0;
      const mainDeliveryDelayMs = {
        p50: pct(sortedDelays, 0.5),
        p95: pct(sortedDelays, 0.95),
        p99: pct(sortedDelays, 0.99),
        max: sortedDelays.length ? sortedDelays[sortedDelays.length - 1] : 0,
        spikesOver30Ms: sortedDelays.filter((v) => v > 30).length,
        count: sortedDelays.length,
      };
      source.stop();
      worklet.disconnect();
      return {
        crossOriginIsolated,
        durationSec,
        enableMainLoad,
        frameDrawMs,
        phraseSpikeMs,
        sessionInferenceMs: diagnostics?.sessionInferenceMs ?? null,
        sessionCaptureIntervalMs: diagnostics?.sessionCaptureIntervalMs ?? null,
        sessionQueueAgeMs: diagnostics?.sessionQueueAgeMs ?? null,
        sessionPortTransitMs: diagnostics?.sessionPortTransitMs ?? null,
        mainDeliveryDelayMs,
        dropRate: diagnostics?.dropRate ?? 0,
        droppedSamples: diagnostics?.droppedSamples ?? 0,
        totalSourceSamples: diagnostics?.totalSourceSamples ?? 0,
        expected: expected.length,
        matched: used.size,
        detected: ons.length,
        repeatExpected,
        repeatMatched,
        repeatSuccessRate: repeatExpected > 0 ? repeatMatched / repeatExpected : 0,
      };
    } finally {
      if (loadTimer !== null) clearInterval(loadTimer);
      if (spikeTimer !== null) clearInterval(spikeTimer);
      worker.terminate();
      await context.close();
    }
  }, {
    workerFile: currentWorker,
    durationSec,
    events,
    enableMainLoad,
    frameDrawMs,
    phraseSpikeMs,
    phraseSpikePeriodMs,
  });
  await writeFile(outputPath, JSON.stringify({ sampleIds, pcmSha256: hashes, result }, null, 2) + '\n');
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
} finally {
  await browser.close();
  server.close();
}
