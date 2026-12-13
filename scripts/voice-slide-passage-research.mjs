// Retrospective scoring only; not an audio detector or product decision.
// A certified optional passage may be counted neutral at most once. Endpoint
// matches and original counters are left untouched by callers.
export function classifyPassages(events, corridor, endpoints) {
  if (!corridor) return { passage: [], unresolved: [], unrelated: [] };
  const { startMs, endMs, windows, ambiguous = [] } = corridor;
  const [lo, hi] = [Math.min(...endpoints), Math.max(...endpoints)];
  const ascending = endpoints[1] > endpoints[0];
  const result = { passage: [], unresolved: [], unrelated: [] };
  const seen = new Set();
  let last = ascending ? -Infinity : Infinity;
  for (const event of events) {
    const time = event.modelMs;
    if (!(event.note > lo && event.note < hi)) {
      result.unrelated.push({ ...event, reason: "outside-interior" });
      continue;
    }
    if (!Number.isFinite(time)) {
      result.unresolved.push({ ...event, reason: "no-acoustic-timestamp" });
      continue;
    }
    if (time < startMs || time >= endMs) {
      result.unrelated.push({ ...event, reason: "outside-sweep" });
      continue;
    }
    if (ambiguous.some(([a, b]) => time >= a && time < b)) {
      result.unresolved.push({ ...event, reason: "ambiguous-interval" });
      continue;
    }
    const window = windows.find(
      ([n, a, b]) => n === event.note && time >= a && time < b,
    );
    if (!window) {
      result.unresolved.push({ ...event, reason: "outside-certified-window" });
      continue;
    }
    if (seen.has(event.note)) {
      result.unresolved.push({ ...event, reason: "repeated-passage" });
      continue;
    }
    if (ascending ? event.note <= last : event.note >= last) {
      result.unresolved.push({ ...event, reason: "wrong-order" });
      continue;
    }
    seen.add(event.note);
    last = event.note;
    result.passage.push({ ...event, reason: "retrospective-certified-window" });
  }
  return result;
}
