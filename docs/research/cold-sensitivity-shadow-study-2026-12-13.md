# iOS cold microphone sensitivity and same-frame shadow study

Status: **research only; not ready to merge or wire into runtime.** No production source files are changed.

## Reproducibility
- Branch: `research/cold-sensitivity-init-20261213`
- Master input SHA used by the harness: `0630345a697e5fae0c1f265a014debc3e91a276a`
- Corrected replay run: [GitHub Actions #49114659536](https://github.com/toshiotawa/jazzify-lab/actions/runs/49114659536) (same-level sensitivity initialization/timing comparison)
- Same-frame shadow run: [GitHub Actions #49115591572](https://github.com/toshiotawa/jazzify-lab/actions/runs/49115591572)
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
- The earlier .27 volume experiment is invalid for default-gate claims and is superseded by the .7 replay above.
