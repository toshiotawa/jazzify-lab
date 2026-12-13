// Offline research only: manually annotated short guitar excerpts are not
// ground truth and are not representative device/instrument validation.
// Usage: node scripts/voice-audio-score-research.mjs --wav-dir <folder>
// Put the WAVs named in the chosen manifest in that folder.
// Add --bassoon for the separately annotated GFDL source; audio is not included.
// No detector receives pitch labels. Each clip starts with a fresh tracker.
import { readFileSync } from "node:fs";
import { classifyPassages } from "./voice-slide-passage-research.mjs";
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
const auditPassage = process.argv.includes("--trajectory-passage");
if (auditPassage && process.argv.includes("--bassoon"))
  throw Error("no bassoon passage annotations");
let corridors = null;
if (auditPassage) {
  const raw = readFileSync(
    join(dir, "fixtures/voice-guitar-blind-anchors.json"),
  );
  corridors = JSON.parse(
    readFileSync(
      join(dir, "fixtures/voice-guitar-slide-corridors.json"),
      "utf8",
    ),
  );
  const hash = createHash("sha256").update(raw).digest("hex");
  if (hash !== corridors.source.manifestSha256)
    throw Error("corridor baseline manifest mismatch");
}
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
    const passageAudit =
      auditPassage && corridors.clips.find((c) => c.id === clip.id);
    if (passageAudit && (passageAudit.startMs !== clip.departureMs || passageAudit.endMs !== clip.notes.at(-1)[1] || info.sha256 !== corridors.source.sha256)) throw Error(`corridor metadata mismatch for ${clip.id}`);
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
        ...(passageAudit
          ? {
              passageAudit: classifyPassages(nonTargetPitch, passageAudit, [
                clip.notes[0][0],
                clip.notes.at(-1)[0],
              ]),
            }
          : {}),
        events,
        warning:
          "approximate labels; stream times only, no gate or physical device latency; unmatched same pitch can be duplicate or late; non-target pitch may be a physically present partial",
      }),
    );
  }
}
