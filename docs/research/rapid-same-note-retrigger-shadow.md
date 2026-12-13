# Rapid repeated-note retrigger shadow: result log

**Status: HOLD, not suitable for runtime.** Offline/research-only experiment. The fixed candidate was not adopted and no production code or detector/gate behavior changed.

## Fixed hypothesis and scoring
One Astra Max-prespecified shadow-only same-pitch retrigger. Five 20ms Hann windows over actual PCM at offsets -40, -30, -20, -10 and 0ms; f0 plus a shared overtone, valley/rebound thresholds, energy/level guards, ≥70ms same-note age, no competing strong pitch or repeat block. Events are timestamped at actual end of a pushed 10ms block. Existing tracker, gate, scoring and original note events remain unchanged. Gate decisions use the existing master gate, with clear=false for shadow additions. Strict one-to-one label window is [arrival, min(arrival+93.75ms, next arrival)).

## Runs
- Initial replay 7071656 failed before measurements: NSynth manifest records metadata separately from PCM; the experiment's sample lookup was wrong. No result was attributed to this run.
- Corrected replay GitHub Actions run [49111805447](https://github.com/toshiotawa/jazzify-lab/actions/runs/49111805447) completed, but used a stale transfer fixture (eight repeats starting at 810ms). It is retained as debugging evidence only, not as the final transfer result.
- Fixed-fixture replay [49111902897](https://github.com/toshiotawa/jazzify-lab/actions/runs/49111902897), code commit 3bd4f268282383f0c91ba994fcd63413dfb0248f, completed successfully on Ubuntu 26.04 / Node 22. It includes six adjacent 4,500-sample cuts beginning at 800ms, labels beginning at 810ms, both .02/.01 gains, and the fixed seeded low-level noise. Latest replay [49112023098](https://github.com/toshiotawa/jazzify-lab/actions/runs/49112023098) on commit 131131aae8847c0b455e4f5633c1dce2d047d0b7 removes an exact duplicate no-player control and confirms the same findings: 27 cases, 45 baseline vs 45 shadow gated labels, 23 raw/22 gate-passing candidates, zero incremental hits.

## Results from fixed-fixture run
- 27 cases: master baseline 45 gated label matches; shadow 45. Candidate generated 23 raw shadow events, 22 passing the unchanged gate, but **0 incremental raw hits and 0 incremental gated hits**. The extra shadow candidate on the low-pitched synthetic guitar repeat duplicated a hit already supplied by master; there was no repeat-note recovery benefit in these cases.
- The frozen #1153 near-performance transfer control scored **0/6 gated matches at both .02 and .01**, with no shadow additions. This mono/ffmpeg/float render is not an exact reproduction of #1153's manual stereo-channel averaging, float rounding and 288 mixed conditions, so it cannot establish transfer performance; it chiefly demonstrates that this fixture needs a validated player-only positive control before interpretation.
- The prespecified deep 93.75ms AM adversarial control produced **18 gated, unmatched shadow candidates** (false IDs below). A flute deep-AM control produced another gated unmatched candidate. These are clear false-positive failures of the fixed acoustic rule, not a small tuning issue.
- The no-player guitar repeated accompaniment control produced one additional gated unmatched candidate. This is source-confounded with the same NSynth guitar waveform used in the player-repeat case and is not independent evidence.
- The off-axis/low-pass synthetic guitar case generated one candidate that failed the current gate; it did not pass through to a note.
- No shadow additions occurred on the Guitar Style Dataset natural legato, slide, or vibrato clips. These are non-repeat controls only, not evidence for natural repeated-note performance.

### Gated unmatched false-candidate IDs (fixed-fixture run)
- Deep 440Hz harmonic AM: shadow:analytic-440-harmonics-deep-am:2 at 930ms; :3 1020ms; :4 1110ms; :5 1210ms; :6 1300ms; :7 1390ms; :8 1490ms; :9 1580ms; :10 1680ms; :13 1960ms; :14 2050ms; :16 2240ms; :17 2330ms; :18 2430ms; :19 2520ms; :20 2610ms; :21 2800ms; :22 2890ms. Every ID is note 69 and gate=true, with no ground-truth repeat label.
- Flute deep-AM: shadow:deep-am:flute_acoustic_003-060-025:3 at 1020ms, note 84, gate=true, unmatched.
- Source-confounded guitar backing-only repeat: shadow:backing-only-repeat:guitar_acoustic_002-060-025:3 at 1020ms, note 60, gate=true, unmatched.

The low-pass/off-axis candidate was shadow:off-axis-lowpass-guitar-repeat:3 at 1020ms, note 60, gate=false; it was not accepted as a note under the current gate.

## Decision
**Reject for this task and do not wire to runtime.** The rule added zero net recovery while producing repeated accepted false notes on a sustained AM negative. No threshold tuning is justified by these few synthetic clips. Natural rapid same-pitch performance data was not available: the Guitar Style Dataset clips cover legato, slides and vibrato, while #1153's repeated-note example is an edit/splice. The #1153 stereo playback transfer and actual iPhone speaker/microphone path were not reproduced.

## Remaining work
1. Obtain naturally performed repeated-note clips across piano, wind and string instruments, plus genuine no-player/same-pitch backing and deep-AM negatives, with source/onset annotations frozen before replay.
2. Validate a player-only positive control and reproduce #1153's stereo/mix path before interpreting any transfer comparison.
3. Revisit only with a new, Astra-reviewed hypothesis and independent held-out natural data. No device or user-facing improvement is claimed.

No audio files were committed or uploaded; only derived reports/log IDs were retained.
