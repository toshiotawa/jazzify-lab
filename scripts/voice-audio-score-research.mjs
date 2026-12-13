// Offline research only: manually annotated short guitar excerpts are not
// ground truth and are not representative device/instrument validation.
// Usage: node scripts/voice-audio-score-research.mjs --wav-dir <folder>
// Put the WAVs named in the chosen manifest in that folder.
// Add --bassoon for the separately annotated GFDL source; audio is not included.
// No detector receives pitch labels. Each clip starts with a fresh tracker.
import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
const dir = dirname(fileURLToPath(import.meta.url));
const i = process.argv.indexOf("--wav-dir");
if (i < 0 || !process.argv[i + 1]) throw Error("missing --wav-dir");
const wavDir = process.argv[i + 1];
const manifest = JSON.parse(
  readFileSync(
    join(
      dir,
      process.argv.includes("--bassoon")
        ? "fixtures/voice-bassoon-blind-anchors.json"
        : "fixtures/voice-guitar-blind-anchors.json",
    ),
    "utf8",
  ),
);
for (const clip of manifest.clips) {
  const info = manifest.files[clip.file],
    wav = join(wavDir, basename(info.wav));
  const actual = createHash("sha256").update(readFileSync(wav)).digest("hex");
  if (actual !== info.sha256) throw Error(`SHA-256 mismatch for ${clip.id}`);
  for (const engine of [
    "pitchplease",
    "trajectory-default",
    "trajectory-signed",
  ]) {
    const script =
      engine === "pitchplease"
        ? "voice-pitchplease-audio-research.mjs"
        : "voice-trajectory-signed-research.mjs";
    const args = [
      join(dir, script),
      "--wav",
      wav,
      "--start-ms",
      String(clip.startMs),
      "--end-ms",
      String(clip.endMs),
    ];
    if (engine === "trajectory-signed") args.push("--signed");
    const proc = spawnSync(process.execPath, args, { encoding: "utf8" });
    if (proc.status !== 0)
      throw Error(`runner failure ${engine} ${clip.id}: ${proc.stderr}`);
    const result = JSON.parse(proc.stdout),
      events = result.events.map((e) => ({
        ...e,
        timeMs: engine === "pitchplease" ? e.deliveryMs : e.absoluteMs,
      })),
      remaining = events.slice(),
      matched = [],
      misses = [];
    for (const [idx, [note, arrivalMs]] of clip.notes.entries()) {
      const at = remaining.findIndex(
        (e) =>
          e.note === note &&
          e.timeMs >= arrivalMs - 25 &&
          e.timeMs < arrivalMs + 150,
      );
      if (at < 0) misses.push({ note, arrivalMs });
      else {
        const [event] = remaining.splice(at, 1);
        const next = clip.notes[idx + 1]?.[1];
        matched.push({
          note,
          arrivalMs,
          timeMs: event.timeMs,
          delayMs: event.timeMs - arrivalMs,
          beforeNext: next === undefined ? null : event.timeMs < next,
          beforeSlideDeparture:
            idx === 0 && clip.departureMs !== undefined
              ? event.timeMs < clip.departureMs
              : null,
        });
      }
    }
    const unmatchedSamePitch = remaining.filter((e) =>
      clip.notes.some(([n]) => n === e.note),
    );
    const nonTargetPitch = remaining.filter(
      (e) => !clip.notes.some(([n]) => n === e.note),
    );
    console.log(
      JSON.stringify({
        clip: clip.id,
        engine,
        startMs: clip.startMs,
        endMs: clip.endMs,
        uncertaintyMs: clip.uncertaintyMs,
        matchWindowMs: [-25, 150],
        matched,
        misses,
        unmatchedSamePitch,
        nonTargetPitch,
        events,
        warning:
          "approximate labels; stream times only, no gate or physical device latency; unmatched same pitch can be duplicate or late; non-target pitch may be a physically present partial",
      }),
    );
  }
}
