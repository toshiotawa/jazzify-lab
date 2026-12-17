import assert from 'node:assert/strict';

// Times are integer capture positions. Never use a detector's backdated frame time.
// The end is exclusive, including when two successive chords share the same key.
export function score(chords, events) {
  const active = new Set();
  const onsets = [];
  const snapshots = [];
  let falseChords = 0;
  let lastSample = 0;
  for (const [i, event] of events.entries()) {
    const { note, sample, type } = event;
    assert.ok(Number.isInteger(sample) && sample >= lastSample);
    lastSample = sample;
    if (type === 'noteOn') {
      assert.ok(!active.has(note), 'Duplicate ON without OFF');
      active.add(note);
      onsets.push(event);
    } else {
      assert.equal(type, 'noteOff');
      assert.ok(active.delete(note), 'Unpaired OFF');
    }
    // All callbacks from a chunk have the same observable delivery time.
    if (events[i + 1]?.sample !== sample) {
      if (active.size >= 2 && (snapshots.at(-1)?.keys.length ?? 0) < 2) falseChords++;
      snapshots.push({ sample, keys: [...active] });
    }
  }
  const control = !chords.length || chords[0].voices.length === 1;
  const results = chords.map(({ start, voices }, index) => {
    const end = chords[index + 1]?.start ?? Infinity;
    const remaining = onsets.filter((e) => (index === 0 || e.sample >= start) && e.sample < end);
    const latencies = voices.map((voice) => {
      const i = remaining.findIndex((e) => e.note === voice.midi && e.sample >= voice.start
        && e.sample < voice.start + 12_000);
      return i < 0 ? null : remaining.splice(i, 1)[0].sample - voice.start;
    });
    const complete = !latencies.includes(null);
    const lastKey = Math.max(...voices.map((voice) => voice.start));
    const ready = complete ? Math.max(...voices.map((voice, i) => voice.start + latencies[i])) : Infinity;
    const together = snapshots.find(({ sample, keys }) =>
      sample >= ready && sample < Math.min(end, lastKey + 12_000) && keys.length === voices.length
      && voices.every(({ midi }) => keys.includes(midi)));
    return {
      latencies, complete, exact: Boolean(together) && !remaining.length,
      ready: together ? together.sample - lastKey : null, extras: remaining,
    };
  });
  return {
    control, falseChords: control ? falseChords : 0, results,
    extras: chords.length ? results.flatMap((item) => item.extras) : onsets,
  };
}

function percentile(samples, p) {
  if (!samples.length) return null;
  const sorted = samples.toSorted((a, b) => a - b);
  return Math.round(sorted[Math.ceil(p * sorted.length) - 1] / 48 * 10) / 10;
}

export function summarize(rows) {
  const results = rows.flatMap((row) => row.results);
  const all = results.flatMap((r) => r.latencies);
  const delays = all.filter((x) => x !== null);
  const ready = results.filter((r) => r.ready !== null).map((r) => r.ready);
  return {
    cases: rows.length, total: all.length, hits: delays.length, fast: delays.filter((x) => x < 4500).length,
    extra: rows.reduce((n, row) => n + row.extras.length, 0),
    chords: results.length, complete: results.filter((r) => r.complete).length,
    exact: results.filter((r) => r.exact).length, falseChords: rows.reduce((n, r) => n + r.falseChords, 0),
    p50: percentile(delays, 0.5), p95: percentile(delays, 0.95),
    ready50: percentile(ready, 0.5), ready95: percentile(ready, 0.95),
  };
}

export function checkRegression(rows, baseline) {
  assert.deepEqual(rows.map((r) => r.id), baseline.map((r) => r.id));
  for (const [i, row] of rows.entries()) {
    const ref = baseline[i];
    if (!row.control) continue;
    assert.ok(row.extras.length <= ref.extras.length && row.falseChords <= ref.falseChords,
      row.id + ' new control false positives');
    assert.ok(summarize([row]).hits >= summarize([ref]).hits, row.id + ' lost single');
  }
  const after = summarize(rows.filter((r) => !r.control));
  const before = summarize(baseline.filter((r) => !r.control));
  for (const field of ['hits', 'fast', 'complete', 'exact']) {
    assert.ok(after[field] >= before[field], field + ' regression');
  }
  assert.ok(after.extra <= before.extra, 'More chord extras');
  assert.ok(after.p50 <= before.p50 && after.p95 <= before.p95, 'Latency regression');
}
