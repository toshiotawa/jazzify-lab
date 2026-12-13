# Offline audio-input research (2026-12-13)

Research only. None of these scripts is routed into Jazzify. No production detection or speaker gate was changed. These tests do not represent iPhone/MacBook recordings, the full application, or measured hardware latency. Model/tracker replay below is based on the detector bundle at PR head `26faf7f60ba4c8d0733574736496d8823fd76f24`, sensitivity 3, mask 0, cold state, no gate, no padding beyond each crop. The score uses stream delivery time, not inferred model time. Expected pitches and approximate timing are independently annotated and never supplied to detectors.

## Reproduction

- `node scripts/voice-trajectory-signed-research.mjs --independent`
- `node scripts/voice-trajectory-signed-research.mjs --signed --independent`
- `node scripts/voice-partial-veto-research.mjs`
- `node scripts/voice-audio-score-research.mjs --wav-dir /path/to/audio`
- `node scripts/voice-audio-score-research.mjs --wav-dir /path/to/audio --bassoon`

The frozen manifests identify source, credit, license, hashes, clip bounds and annotation uncertainty. Audio is not included. The guitar WAVs are CC BY 4.0; the bassoon source is GFDL 1.2 only. Bassoon's Ogg and decoding instructions are in its manifest; the script checks the recorded decoded WAV hash, while the original Ogg hash is provided for separate verification. Decoder/header variations can change the decoded WAV hash.

Scoring matches one-to-one same pitches in [arrival −25 ms, arrival +150 ms), with the upper bound excluded. This is a matching window, **not** a 150 ms timing guarantee. The next-transition/departure metrics and timestamps are separate. An unmatched same-pitch event may be early, late or a duplicate; a score-non-target pitch can be a physically present overtone, and a glissando endpoint-only annotation is a test convention. The manual reference has ±15–35 ms uncertainty. Each clip is reset and cropped; the guitar legato last note has only 100 ms context.

## Findings

- Three short electric-guitar takes: PitchPlease raw tracker matched 6/6 annotated legato notes (4/5 before the next annotated arrival), both endpoints in each slide (3 and 4 score-non-target note-ons), and the vibrato note (2 score-non-target note-ons). Fractional trajectory probe matched 1/6 legato notes, 0/2 upward endpoints and 1/2 downward endpoints nominally, with out-of-window same-pitch events and a score-non-target low pitch; wide vibrato target was more than 500 ms late. Downward endpoint results near +150 ms are within annotation uncertainty. This is one guitarist, not a broad evaluation.
- A separate studio bassoon recording: PitchPlease matched 8/8 on each of two slow scales, with 8 and 6 score-non-target note-ons plus one unmatched same-pitch event per clip. The signed trajectory mode matched 2/8 and 3/8, with unmatched same-pitch events; neither clip establishes 160 BPM or device behavior.
- Synthetic independent controls: signed-drift plus a 60 ms fast-transition latch improves some 160 BPM sequences and suppresses slowly traversed intermediates, but introduces an extra semitone during an already-anchored ±90-cent, 3 Hz vibrato. A stricter adjacent-note condition removes that extra while losing previously correct fast notes. Initial ±60/±90-cent vibrato anchors and polyphonic input remain unsupported. Do not route this lane into the product.
- A separate partial-persistence veto is a callback-only counterfactual; the tracker state is not modified. Although it can flag two guitar score-non-target low notes used while developing the heuristic, it would veto genuinely played lower MIDI 60 in two synthetic held-upper/soft-lower cases (19- and 24-semitone intervals). Reject the veto; do not classify the guitar clips as independent holdout for it.

`results/*.jsonl` preserves exact per-event observations, synthetic inputs/expected events are in the scripts, and the two human-annotation manifests contain no WAV data. New validation should include disjoint real instruments, quiet/off-axis recording, mixtures and genuine interval changes, platform-specific playback conditions, and an independent final review.

The veto script checks whether MIDI 60 appears between 625 and 1,000 ms for its synthetic lower-entry controls. This broad presence check is not the −25/+150 ms match-window or a timing-accuracy result.

## Retrospective slide-passage audit

The user permits actual pitch traversal in slides. `node scripts/voice-audio-score-research.mjs --wav-dir /path/to/audio --trajectory-passage` preserves all original target and non-target counters and adds a separate optional audit. On the same one-guitarist recording, three up-slide and three down-slide raw model-time events fall within individually documented spectrogram-supported pitch/time corridors in `voice-guitar-slide-corridors.json`. They are optional supported passages, not new expected targets. The later down-slide MIDI 47 remains unrelated to the sweep. Vibrato 52 and 65 remain separate; these events are not proof that those frequencies were absent. Old endpoint counts and the original non-target count remain unchanged.

The corridor was annotated retrospectively after observing detector events, not as an independent holdout. It uses centered offline windows and a mono downmix; the two MIDI 74 crossings agree with the right channel, while the left has competing energy. Exact half-open windows are reproducible but not a claim of millisecond accuracy. Boundary disagreement, reversed/repeated events, ambiguous intervals and missing acoustic model timestamps are unresolved rather than forgiven. Run `node --test scripts/voice-slide-passage-research.test.mjs` for controls. No app detector or audio gate uses these annotations.

## Quiet-gate counterexample (not an application change)

Run `node scripts/voice-quiet-gate-research.mjs --wav-dir /path/to/audio`. The original, hash-checked guitar clips are arithmetically scaled to 0.02 and combined; each stereo channel is quantized to PCM16 before mono downmix. Five cold-start cases compare a target-only excerpt, a slide excerpt treated as backing only, their mixture, another legato excerpt treated as backing only, and the exact target waveform relabeled as backing only. These are not speaker recordings or independently recorded mixtures.

The gate is an offline approximation: 10 ms chunk RMS, 180 ms peak hold, output 0.7, sensitivity 3, threshold −35.6 dB and matching-hop floors −51.6/−62.6 dB. All event-time held peaks for the initial three cases were below −35.6 dB. Target-only produced 6 raw note-ons, 1 ordinary accepted and 1 additional via a rejected exploratory continuation rule. Slide backing-only produced 4/1/+0 and the mixture 9/0/+0. The other legato backing-only and the same-PCM backing-only each produced an additional note through the counterfactual rule. The 120 ms crop overlaps the 430 ms target crop by 325 ms and contains the same 71 event, so it is not an independent negative. These are note-on counts, not counts of matched targets; the output stores the actual notes and times.

The rejected counterfactual uses the last gate-accepted or counterfactually accepted event as an anchor, within 160 ms and ±2 semitones with confidence at least 0.95. It permits recursive chaining, unison and concurrent events and does not prove source identity, playback absence, route stability or note-off state. The identical waveform demonstrates the identifiability problem rather than an independent recording. Neither the output slider nor a previously accepted note proves the current note is a live performer. No production gate change is justified by this test, and true device, room, echo, playback and mixed-source controls remain necessary.
