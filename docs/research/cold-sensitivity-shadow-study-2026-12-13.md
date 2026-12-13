# iOS cold microphone sensitivity and same-frame shadow study

Status: **research only; not ready to merge or wire into runtime.** No production source files are changed.

## Reproducibility
- Branch: `research/cold-sensitivity-init-20261213`
- Master input SHA used by the harness: `0630345a697e5fae0c1f265a014debc3e91a276a`
- Corrected replay run: [GitHub Actions #49114659536](https://github.com/toshiotawa/jazzify-lab/actions/runs/49114659536) (same-level sensitivity initialization/timing comparison)
- Same-frame shadow run: [GitHub Actions #49115591572](https://github.com/toshiotawa/jazzify-lab/actions/runs/49115591572)
- Final matched-transfer run: [GitHub Actions #49117227104](https://github.com/toshiotawa/jazzify-lab/actions/runs/49117227104), 87 rows, successful.
- Harness extracts the exact inline module from `pitchplease-voice.html` and uses repository PitchPlease JS/WASM and the repository-pinned `FuchsMoehrFeltPianoLite.sf2`. The note-attack sequence is rendered from its embedded sample with deterministic seeded noise. It is not iPhone/MacBook microphone capture or a natural performance.
- Native no-headphones speaker-gate logic is mirrored from master and uses the default phrase output volume 0.7 (not the earlier incorrect 0.27). No-headphones thresholds at volume 0.7: S1 -29.6 dB, S2 -32.6 dB, S3 -35.6 dB, S4 -41.0 dB, S5 -46.4 dB. Verified and clear attack floors are unchanged.
- The GitHub workflow completed successfully on Ubuntu / Node 22.

## Cold-start setting race result
The 0/10/20/40/60 ms PCM offsets crossed with 0/10/20/40/60 ms async setter delays were compared against an immediate same-sensitivity setter, at saved levels 1/3/4/5 and -62/-55 dBFS. No timing condition changed note or gate results. This synthetic run does not substantiate a cold-initialization race. The default sensitivity remains 3.

## Narrow shadow hypothesis, frozen before further holdout
In a separate **shadow-only diagnostic**, a second ordinary S3 onset tracker consumes the *same frame probabilities* produced by the selected S4 or S5 detector. It does not represent a full S3 detector: the cochlear preprocessing and model input remain those of S4/S5. Candidate window was frozen to exactly +1 contiguous hop before this run.

Candidate rules used for this diagnostic:
- selected sensitivity 4 or 5; high-sensitivity note-on is raw-active but rejected by the unchanged simulated native gate;
- its attack DB is null and clear=false;
- no same-pitch active/retrigger/previously accepted note or competing onset before proof;
- at exactly +1 hop, the S3-threshold shadow tracker emits the same pitch with clear=true, finite verified attack DB in [-62.6, 0] dB, and the event passes the actual selected-sensitivity simulated gate;
- event is scored at proof arrival time, one-to-one against strict 93.75 ms note windows; it is never backdated.

### Every emitted shadow admission (all other proofs rejected by the strict one-hop/state rules)

| source | saved S | notes already admitted by unchanged native gate | candidate delivered | pending (hop, ms; gate-rejected raw) | +1 hop proof DB / gate | strict label hit |
|---|---:|---:|---|---|---|---|
| Piano fixture -62 dBFS | 4 | 6/8 | MIDI 65 at 330 ms | 25, 320 ms; null, non-clear | -59.49 dB, pass | sixteenth-3 |
| Piano fixture -62 dBFS | 5 | 3/8 | MIDI 65 at 330 ms | 25, 320 ms; null, non-clear | -59.49 dB, pass | sixteenth-3 |
| Piano fixture -62 dBFS | 5 | 3/8 | MIDI 67 at 420 ms | 33, 410 ms; null, non-clear | -58.84 dB, pass | sixteenth-4 |
| Piano fixture -62 dBFS | 5 | 3/8 | MIDI 71 at 630 ms | 51, 620 ms; null, non-clear | -58.90 dB, pass | sixteenth-6 |
| Piano fixture -62 dBFS | 5 | 3/8 | MIDI 72 at 730 ms | 59, 710 ms; null, non-clear | -58.83 dB, pass | sixteenth-7 |
| Piano fixture -55 dBFS | 4 | 6/8 | MIDI 65 at 330 ms | 25, 320 ms; null, non-clear | -52.49 dB, pass | sixteenth-3 |
| Piano fixture -55 dBFS | 5 | 6/8 | MIDI 65 at 330 ms | 25, 320 ms; null, non-clear | -52.49 dB, pass | sixteenth-3 |

All seven diagnostic admissions fell in an unmatched label window; zero extra/mistimed label IDs. The same-run unchanged gate had zero extras. On a 1-second deterministic -62 dBFS white-noise-only control, S4 and S5 each produced zero raw note-ons, zero shadow note-ons, zero gate admissions, and zero extra IDs.

## Decision and limitations
- The cold-setting race hypothesis is **not supported** by this replay.
- The shadow hypothesis has a positive **single rendered piano fixture** only. These observations are not device-quality evidence and are not an estimate of real-world improvement.
- No natural guitar/flute recording, accompaniment-only leakage, held note/decay, vibrato, slide, or room/speaker playback control has been completed. A white-noise-only control is insufficient to establish safety.
- Do not wire the shadow path, change gate thresholds, or merge on this evidence. Next required work is paired held-out instrument audio plus held/decay, accompaniment/ambient/no-player controls, full event-by-event strict label and false-positive audit, and independent review.

## Independent held-out transfer panel (final run #49117227104)

The panel used a separately sourced NSynth acoustic keyboard sample (keyboard_acoustic_000/060-025.mp3) transposed/spliced into the fixed descending/jump sequence [72,65,71,64,69,62,67,60], 75 ms fragments at 93.75 ms spacing, -62 dBFS target, plus a 350 ms tail. This is synthetic material, not a live keyboard recording.

The repository's existing NSynth manifest contains a truncated 62-character SHA value for this path. The harness pins the observed SHA-256 of the exact downloaded bytes, 1771ed444f27928910564b3d38ab345f5f9944f6a9ed42a35679d50e8c1f15a3, after the first fetch; this is a reproducibility pin derived from that download, not an independent cross-check against valid upstream metadata. No existing manifest was edited.

Results:
- Dry keyboard fixture: full S3 reference and selected S4/S5 each gated 6/8; no shadow proofs or extra IDs. S4/S5 retained the same 6/8 across three 10.67 ms callback phases (0, 3.2, 6.4 ms).
- With Jazzify Dm7-G7 accompaniment (-62 dBFS, 1.5 s offset), S4/S5 admitted 0/8 under the unchanged gate at 10 ms, modeled 40 ms callback, and 10.67 ms callback. The same-length, same-offset BGM/noise-only controls also had 0 gate admissions and 0 candidate proofs; this is no evidence of transfer or recovery.
- The same BGM/noise-only controls emitted existing baseline gate extras: MIDI 43/40 in the tested excerpt (availability depends on callback period). These are pre-existing simulated-gate events, not shadow-added IDs.
- No shadow proofs occurred in the acoustic-keyboard transfer panel or the NSynth guitar/flute phrase, repeated-note, and sustain-tail controls. Guitar/flute content is also transposed/spliced sample material, not natural performances.
- At 40 ms callback availability on the piano+BGM transfer fixture, the MIDI 72 event arrived at 760 ms, outside its strict [656.25, 750) ms label. It is a late real event, not a no-player false positive. 40 ms here is a modeled screen-recording callback, not a universal device timing claim.

## Decision and limitations
- The cold-setting race hypothesis is not supported by replay.
- The shadow hypothesis still has positives only on one rendered Fuchs piano fixture. It did not transfer to the independent acoustic-keyboard sample, paired BGM case, guitar, or flute; do not wire it into runtime.
- The BGM is a digital mix, not acoustically captured iPhone speaker bleed. No natural performance or real-device microphone/speaker measurement exists. Silent-skip/packet-gap reset has not been tested, and the upstream keyboard checksum provenance is limited as described above.
- Do not merge, change thresholds, or claim a product improvement on this evidence. Next useful evidence is a consented, device-recorded, held-out set: actual iPhone speaker playing Jazzify BGM with performer playing the instrument, paired BGM-only room capture, separate keyed and non-keyed instruments, soft/off-axis notes, repeated attacks, sustained/legato/slide/vibrato, and explicit drop/reconnect controls. Preserve event-level labels and arrival timestamps, then rerun unchanged gate and candidate-only attribution.
- The earlier .27 volume experiment is invalid for default-gate claims and is superseded by the .7 replay above.
