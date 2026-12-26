#!/usr/bin/env python3
"""
Robust two-stage audio synchronization between two video/audio files.

Designed for difficult real-world pairs where naive GCC-PHAT fails:
  - Large volume / SNR mismatch (e.g., camera mic vs. quiet iPad / screen recording)
  - Sparse audio (e.g., >90% silent screen recordings with short app audio cues)
  - Strong speaker/mic EQ differences (e.g., low-heavy line audio vs. small speaker)
  - Jump-cut / multi-clip reference videos (detects per-segment offsets & cut deltas)
  - Clock drift across long recordings

Pipeline:
  1. Extract mono 16kHz & 48kHz float32 audio via ffmpeg + inspect PTS via ffprobe.
  2. Detect active (non-silent) segments in target (or sample windows if continuous).
  3. Coarse search (16kHz): frequency-bin normalized STFT log-magnitude onset flux
     2D cross-correlation (cancels EQ/volume differences).
  4. Fine alignment (48kHz): band-limited PHAT-beta (default 400-4000Hz, beta=0.5)
     cross-checked with smoothed amplitude envelope correlation.
  5. Diagnose single-offset vs. jump-cut timeline & estimate clock drift (ppm).
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
import sys
import tempfile
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

import numpy as np
from scipy.fft import irfft, rfft, rfftfreq
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt, stft


@dataclass
class MediaInfo:
    path: str
    duration: float
    audio_start_time: float
    audio_sample_rate: int
    audio_channels: int
    audio_bitrate: int


@dataclass
class ActiveSegment:
    index: int
    start_s: float
    end_s: float
    rms_db: float
    peak_db: float


@dataclass
class SyncAnchor:
    segment_index: int
    target_start_s: float
    target_end_s: float
    query_start_s: float
    query_end_s: float
    ref_time_s: float
    offset_wav_s: float
    offset_pts_s: float
    phat_z: float
    env_offset_wav_s: float
    env_corr: float
    env_z: float
    coarse_mode: str
    cut_delta_from_prev_s: float | None = None
    body_confirmed: bool = False
    body_offset_wav_s: float | None = None
    body_phat_z: float | None = None


def fmt_tc(seconds: float) -> str:
    sign = "-" if seconds < 0 else ""
    s = abs(seconds)
    h = int(s // 3600)
    m = int((s % 3600) // 60)
    rem = s - h * 3600 - m * 60
    if h > 0:
        return f"{sign}{h:02d}:{m:02d}:{rem:06.3f}"
    return f"{sign}{m:02d}:{rem:06.3f}"


def probe_media(path: Path) -> MediaInfo:
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_format",
        "-show_streams",
        "-of",
        "json",
        str(path),
    ]
    raw = subprocess.check_output(cmd, text=True)
    data = json.loads(raw)
    audio_stream = next(
        (s for s in data.get("streams", []) if s.get("codec_type") == "audio"),
        None,
    )
    if audio_stream is None:
        raise RuntimeError(f"No audio stream found in {path}")
    fmt = data.get("format", {})
    dur = float(audio_stream.get("duration") or fmt.get("duration") or 0.0)
    start_time = float(audio_stream.get("start_time") or fmt.get("start_time") or 0.0)
    sr = int(audio_stream.get("sample_rate") or 48000)
    ch = int(audio_stream.get("channels") or 1)
    br = int(audio_stream.get("bit_rate") or fmt.get("bit_rate") or 0)
    return MediaInfo(
        path=str(path),
        duration=dur,
        audio_start_time=start_time,
        audio_sample_rate=sr,
        audio_channels=ch,
        audio_bitrate=br,
    )


def check_pts_gaps(path: Path, threshold_s: float = 0.05) -> list[tuple[float, float, float]]:
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-select_streams",
        "a:0",
        "-show_entries",
        "packet=pts_time,duration_time",
        "-of",
        "csv=p=0",
        str(path),
    ]
    out = subprocess.check_output(cmd, text=True)
    pts: list[float] = []
    durs: list[float] = []
    for line in out.splitlines():
        parts = line.split(",")
        if len(parts) >= 2 and parts[0] != "N/A" and parts[1] != "N/A":
            pts.append(float(parts[0]))
            durs.append(float(parts[1]))
    if len(pts) < 2:
        return []
    pts_arr = np.asarray(pts, dtype=np.float64)
    durs_arr = np.asarray(durs, dtype=np.float64)
    gaps = np.diff(pts_arr) - durs_arr[:-1]
    bad = np.where(np.abs(gaps) > threshold_s)[0]
    return [(float(pts_arr[i]), float(pts_arr[i + 1]), float(gaps[i])) for i in bad]


def extract_wavs(src: Path, out_16k: Path, out_48k: Path, align_first_pts: bool) -> None:
    af_args = ["-af", "aresample=async=1:first_pts=0"] if align_first_pts else []
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(src),
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        *af_args,
        "-c:a",
        "pcm_f32le",
        str(out_16k),
        "-vn",
        "-ac",
        "1",
        "-ar",
        "48000",
        *af_args,
        "-c:a",
        "pcm_f32le",
        str(out_48k),
        "-loglevel",
        "error",
    ]
    subprocess.run(cmd, check=True)


def detect_active_segments(
    x: np.ndarray,
    sr: int,
    silence_db: float = -75.0,
    merge_gap_s: float = 5.0,
    min_dur_s: float = 1.5,
    max_continuous_slices: int = 6,
    slice_dur_s: float = 30.0,
) -> tuple[list[ActiveSegment], float]:
    """Detect non-silent segments. If mostly continuous, sample evenly spaced slices."""
    win = max(1, sr // 2)  # 0.5s frames
    n = len(x) // win
    if n == 0:
        return [], 1.0
    frames = x[: n * win].reshape(n, win).astype(np.float64)
    rms = np.sqrt(np.mean(frames * frames, axis=1))
    db = 20.0 * np.log10(rms + 1e-12)
    active = db > silence_db
    silence_ratio = float(1.0 - np.mean(active))

    raw_segs: list[list[float]] = []
    in_seg = False
    start_i = 0
    for i, is_act in enumerate(active):
        if is_act and not in_seg:
            start_i = i
            in_seg = True
        elif not is_act and in_seg:
            raw_segs.append([start_i * 0.5, i * 0.5])
            in_seg = False
    if in_seg:
        raw_segs.append([start_i * 0.5, n * 0.5])

    merged: list[list[float]] = []
    for s, e in raw_segs:
        if merged and s - merged[-1][1] <= merge_gap_s:
            merged[-1][1] = e
        else:
            merged.append([s, e])

    # If the recording is continuous (e.g., 1 huge active segment > 3 minutes),
    # split into evenly spaced probe windows so both offset and drift/cuts are measured.
    total_dur = len(x) / sr
    if len(merged) == 1 and (merged[0][1] - merged[0][0]) > max(180.0, slice_dur_s * 3):
        s0, e0 = merged[0]
        span = e0 - s0 - slice_dur_s
        if span > 0:
            starts = np.linspace(s0, s0 + span, max_continuous_slices)
            merged = [[float(st), float(st + slice_dur_s)] for st in starts]

    segments: list[ActiveSegment] = []
    idx = 0
    for s, e in merged:
        if e - s < min_dur_s:
            continue
        seg = x[int(s * sr) : int(min(e, total_dur) * sr)].astype(np.float64)
        if len(seg) == 0:
            continue
        seg_rms = 20.0 * math.log10(float(np.sqrt(np.mean(seg * seg))) + 1e-12)
        seg_pk = 20.0 * math.log10(float(np.max(np.abs(seg))) + 1e-12)
        idx += 1
        segments.append(
            ActiveSegment(
                index=idx,
                start_s=s,
                end_s=min(e, total_dur),
                rms_db=seg_rms,
                peak_db=seg_pk,
            )
        )
    return segments, silence_ratio


def compute_onset_flux(
    x: np.ndarray,
    sr: int = 16000,
    nperseg: int = 512,
    hop: int = 160,
) -> tuple[np.ndarray, float, np.ndarray]:
    f, t, Z = stft(x, fs=sr, nperseg=nperseg, noverlap=nperseg - hop, boundary=None)
    log_mag = np.log1p(np.abs(Z) * 1e4)
    flux = np.maximum(0.0, np.diff(log_mag, axis=1, prepend=log_mag[:, :1]))
    dt = float(t[1] - t[0]) if len(t) > 1 else hop / sr
    return f, dt, flux


def coarse_search_candidates(
    FA_ref: np.ndarray,
    n_bins: int,
    T_ref: int,
    nfft: int,
    dt: float,
    F_qry: np.ndarray,
    fmask: np.ndarray,
    top_k: int = 6,
    min_sep_s: float = 3.0,
) -> list[tuple[float, float, float]]:
    """Return top-K (ref_t_s, corr, z_score) candidates via precomputed 2D FFT cross-correlation."""
    B = F_qry[fmask, :].astype(np.float32)
    B -= B.mean(axis=1, keepdims=True)
    B /= B.std(axis=1, keepdims=True) + np.float32(1e-8)
    T_qry = B.shape[1]
    if T_ref <= T_qry:
        return []
    FB = rfft(B, n=nfft, axis=1, workers=-1)
    # Accumulate sum(FA * conj(FB)) across frequency bins in complex64 to save RAM/CPU
    cross = np.sum(FA_ref * np.conj(FB), axis=0)
    cc = irfft(cross, n=nfft, workers=-1)[: T_ref - T_qry + 1].astype(np.float64)
    cc /= n_bins * T_qry
    mu = float(cc.mean())
    sd = float(cc.std()) + 1e-12

    work = cc.copy()
    sep_frames = max(1, int(min_sep_s / dt))
    out: list[tuple[float, float, float]] = []
    for _ in range(top_k):
        idx = int(np.argmax(work))
        val = float(work[idx])
        if val <= -1e8:
            break
        z = (val - mu) / sd
        out.append((idx * dt, val, z))
        lo = max(0, idx - sep_frames)
        hi = min(len(work), idx + sep_frames + 1)
        work[lo:hi] = -1e9
    return out


def fine_align_48k(
    ref_48k: np.ndarray,
    tgt_48k: np.ndarray,
    sr: int,
    sos: np.ndarray,
    query_start_s: float,
    query_end_s: float,
    ref_guess_s: float,
    half_win_s: float,
    band_lo: float,
    band_hi: float,
    beta: float,
) -> tuple[float, float, float, float, float] | None:
    """
    Fine alignment at 48kHz around ref_guess_s +- half_win_s.
    Returns (phat_ref_t, phat_z, env_ref_t, env_corr, env_z).
    """
    q0 = int(round(query_start_s * sr))
    q1 = int(round(query_end_s * sr))
    qi = tgt_48k[q0:q1].astype(np.float64)
    if len(qi) < sr // 4:
        return None

    dur_s = len(qi) / sr
    c_start_s = max(0.0, ref_guess_s - half_win_s)
    c_end_s = min(len(ref_48k) / sr, ref_guess_s + dur_s + half_win_s)
    rc = ref_48k[int(round(c_start_s * sr)) : int(round(c_end_s * sr))].astype(np.float64)
    if len(rc) <= len(qi) + 16:
        return None

    qi_f = sosfiltfilt(sos, qi)
    rc_f = sosfiltfilt(sos, rc)

    nfft = 1 << int(math.ceil(math.log2(len(rc_f) + len(qi_f))))
    FR = rfft(rc_f, n=nfft)
    FQ = rfft(qi_f, n=nfft)
    freqs = rfftfreq(nfft, 1.0 / sr)
    G = FR * np.conj(FQ)
    mag = np.abs(G)
    if beta == 0.0:
        W = np.where((freqs >= band_lo) & (freqs <= band_hi), 1.0, 0.0)
    else:
        W = np.where(
            (freqs >= band_lo) & (freqs <= band_hi),
            1.0 / (np.power(mag, beta) + 1e-9),
            0.0,
        )
    cc_p = np.abs(irfft(G * W, n=nfft)[: len(rc_f) - len(qi_f) + 1])
    idx_p = int(np.argmax(cc_p))
    excl = int(0.05 * sr)
    bg_p = np.delete(cc_p, slice(max(0, idx_p - excl), min(len(cc_p), idx_p + excl + 1)))
    phat_z = float((cc_p[idx_p] - bg_p.mean()) / (bg_p.std() + 1e-12)) if len(bg_p) > 0 else 0.0
    phat_ref_t = c_start_s + idx_p / sr

    # Envelope cross-correlation (2ms smoothing) for independent verification
    win = max(1, int(0.002 * sr))
    ker = np.ones(win, dtype=np.float64) / win
    qi_e = np.convolve(np.abs(qi_f), ker, mode="same")
    rc_e = np.convolve(np.abs(rc_f), ker, mode="same")
    qi_e -= qi_e.mean()
    rc_e -= rc_e.mean()
    cc_e = irfft(
        rfft(rc_e, n=nfft) * np.conj(rfft(qi_e, n=nfft)),
        n=nfft,
    )[: len(rc_e) - len(qi_e) + 1]
    L = len(qi_e)
    cs = np.empty(len(rc_e) + 1, dtype=np.float64)
    cs[0] = 0.0
    np.cumsum(rc_e * rc_e, out=cs[1:])
    win_energy = np.maximum(1e-18, cs[L:] - cs[:-L])
    denom = np.linalg.norm(qi_e) * np.sqrt(win_energy)
    cc_e = cc_e / (denom + 1e-12)
    idx_e = int(np.argmax(cc_e))
    bg_e = np.delete(cc_e, slice(max(0, idx_e - excl), min(len(cc_e), idx_e + excl + 1)))
    env_z = float((cc_e[idx_e] - bg_e.mean()) / (bg_e.std() + 1e-12)) if len(bg_e) > 0 else 0.0
    env_corr = float(cc_e[idx_e])
    env_ref_t = c_start_s + idx_e / sr

    return phat_ref_t, phat_z, env_ref_t, env_corr, env_z


def write_verify_mix(
    ref_48k: np.ndarray,
    tgt_48k: np.ndarray,
    sr: int,
    anchor: SyncAnchor,
    out_wav: Path,
    dur_s: float = 15.0,
) -> None:
    """Export stereo verification WAV: Left = Reference, Right = Target (normalized)."""
    t_s = anchor.query_start_s
    r_s = anchor.ref_time_s
    n = int(round(dur_s * sr))
    r0 = max(0, int(round(r_s * sr)))
    t0 = max(0, int(round(t_s * sr)))
    r_seg = ref_48k[r0 : r0 + n].astype(np.float64)
    t_seg = tgt_48k[t0 : t0 + n].astype(np.float64)
    m = min(len(r_seg), len(t_seg))
    r_seg = r_seg[:m]
    t_seg = t_seg[:m]
    r_seg /= np.max(np.abs(r_seg)) + 1e-9
    t_seg /= np.max(np.abs(t_seg)) + 1e-9
    stereo = np.stack([r_seg * 0.8, t_seg * 0.8], axis=1).astype(np.float32)
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    wavfile.write(str(out_wav), sr, stereo)


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(
        description="Two-stage robust audio sync (onset-flux coarse + band-limited PHAT-beta fine)."
    )
    p.add_argument("ref", type=Path, help="Reference video/audio file (e.g., camera)")
    p.add_argument("target", type=Path, help="Target video/audio file to align (e.g., iPad)")
    p.add_argument("--band", type=float, nargs=2, default=[400.0, 4000.0], metavar=("LO", "HI"),
                   help="Fine-stage bandpass Hz (default: 400 4000)")
    p.add_argument("--coarse-band", type=float, nargs=2, default=[200.0, 5000.0], metavar=("LO", "HI"),
                   help="Coarse-stage onset flux band Hz (default: 200 5000)")
    p.add_argument("--beta", type=float, default=0.5,
                   help="PHAT-beta exponent in [0.0, 1.0] (default: 0.5)")
    p.add_argument("--silence-db", type=float, default=-75.0,
                   help="Target silence threshold in dBFS for active segment extraction (default: -75)")
    p.add_argument("--merge-gap", type=float, default=5.0,
                   help="Merge active segments separated by <= seconds (default: 5.0)")
    p.add_argument("--min-dur", type=float, default=1.5,
                   help="Minimum active segment duration in seconds (default: 1.5)")
    p.add_argument("--head-dur", type=float, default=6.0,
                   help="Head probe duration per segment in seconds to catch count-ins/cues (default: 6.0)")
    p.add_argument("--min-z", type=float, default=12.0,
                   help="Minimum 48kHz PHAT-beta Z-score to accept an anchor (default: 12.0)")
    p.add_argument("--max-env-diff-ms", type=float, default=15.0,
                   help="Require envelope & PHAT-beta agreement within ms unless PHAT-Z >= 30 (default: 15.0; <=0 disables)")
    p.add_argument("--top-k", type=int, default=8,
                   help="Number of coarse candidates to test at 48kHz per probe (default: 8)")
    p.add_argument("--align-first-pts", action="store_true",
                   help="Pad/trim extracted audio to PTS=0 using ffmpeg aresample=async=1:first_pts=0")
    p.add_argument("--check-pts-gaps", action="store_true",
                   help="Inspect target audio packet PTS continuity via ffprobe")
    p.add_argument("--json", type=Path, default=None, help="Write structured JSON report to path")
    p.add_argument("--verify-mix", type=Path, default=None,
                   help="Write stereo verification WAV (L=ref, R=target) at best anchor")
    return p.parse_args()


def main() -> int:
    args = parse_args()
    if not args.ref.exists():
        print(f"Error: reference file not found: {args.ref}", file=sys.stderr)
        return 1
    if not args.target.exists():
        print(f"Error: target file not found: {args.target}", file=sys.stderr)
        return 1

    ref_info = probe_media(args.ref)
    tgt_info = probe_media(args.target)
    pts_delta_s = 0.0 if args.align_first_pts else (ref_info.audio_start_time - tgt_info.audio_start_time)

    print(f"Reference : {args.ref.name}  dur={fmt_tc(ref_info.duration)} ({ref_info.duration:.2f}s)  "
          f"sr={ref_info.audio_sample_rate}Hz  start_time={ref_info.audio_start_time:+.4f}s")
    print(f"Target    : {args.target.name}  dur={fmt_tc(tgt_info.duration)} ({tgt_info.duration:.2f}s)  "
          f"sr={tgt_info.audio_sample_rate}Hz  start_time={tgt_info.audio_start_time:+.4f}s")

    pts_gaps: list[tuple[float, float, float]] = []
    if args.check_pts_gaps:
        pts_gaps = check_pts_gaps(args.target)
        print(f"Target PTS gaps (>50ms): {len(pts_gaps)}")

    tmpdir = Path(tempfile.mkdtemp(prefix="audio_sync_"))
    try:
        ref_16_p = tmpdir / "ref_16k.wav"
        ref_48_p = tmpdir / "ref_48k.wav"
        tgt_16_p = tmpdir / "tgt_16k.wav"
        tgt_48_p = tmpdir / "tgt_48k.wav"

        extract_wavs(args.ref, ref_16_p, ref_48_p, args.align_first_pts)
        extract_wavs(args.target, tgt_16_p, tgt_48_p, args.align_first_pts)

        sr16_r, ref_16 = wavfile.read(str(ref_16_p))
        sr16_t, tgt_16 = wavfile.read(str(tgt_16_p))
        sr48_r, ref_48 = wavfile.read(str(ref_48_p))
        sr48_t, tgt_48 = wavfile.read(str(tgt_48_p))
        assert sr16_r == 16000 and sr16_t == 16000 and sr48_r == 48000 and sr48_t == 48000

        segments, silence_ratio = detect_active_segments(
            tgt_16,
            sr=16000,
            silence_db=args.silence_db,
            merge_gap_s=args.merge_gap,
            min_dur_s=args.min_dur,
        )
        print(f"Target silence ratio: {silence_ratio * 100:.1f}% -> {len(segments)} active segment(s)")
        if not segments:
            print("No active audio segments detected in target.", file=sys.stderr)
            return 2

        # Coarse STFT onset flux on full reference (precompute FFT once!)
        f_axis, dt, F_ref = compute_onset_flux(ref_16.astype(np.float32), sr=16000)
        fmask = (f_axis >= args.coarse_band[0]) & (f_axis <= args.coarse_band[1])
        A_norm = F_ref[fmask, :].astype(np.float32)
        A_norm -= A_norm.mean(axis=1, keepdims=True)
        A_norm /= A_norm.std(axis=1, keepdims=True) + np.float32(1e-8)
        n_bins, T_ref = A_norm.shape
        max_qry_frames = int(math.ceil(65.0 / dt))
        coarse_nfft = 1 << int(math.ceil(math.log2(T_ref + max_qry_frames)))
        FA_ref = rfft(A_norm, n=coarse_nfft, axis=1, workers=-1)
        del A_norm, F_ref

        sos = butter(4, [args.band[0], args.band[1]], btype="bandpass", fs=48000, output="sos")

        # For each active segment, collect top candidates from head probe and full probe,
        # evaluate them at 48kHz, then choose monotonic time-consistent anchors.
        per_seg_candidates: list[tuple[ActiveSegment, list[SyncAnchor]]] = []

        for seg in segments:
            seg_dur = seg.end_s - seg.start_s
            probes: list[tuple[str, float, float]] = []
            if seg_dur > args.head_dur + 2.0:
                probes.append(("head", seg.start_s, seg.start_s + args.head_dur))
                probes.append(("full", seg.start_s, min(seg.end_s, seg.start_s + 60.0)))
            else:
                probes.append(("full", seg.start_s, seg.end_s))

            tested_refs: list[float] = []
            cand_anchors: list[SyncAnchor] = []

            for mode, q0, q1 in probes:
                q_sig = tgt_16[int(q0 * 16000) : int(q1 * 16000)].astype(np.float32)
                if len(q_sig) < 16000 // 2:
                    continue
                _, _, F_q = compute_onset_flux(q_sig, sr=16000)
                coarse_cands = coarse_search_candidates(
                    FA_ref, n_bins, T_ref, coarse_nfft, dt, F_q, fmask, top_k=args.top_k
                )

                for ref_guess_s, _corr, _cz in coarse_cands:
                    # Skip duplicate reference locations already refined for this segment
                    if any(abs(ref_guess_s - prev) < 1.5 for prev in tested_refs):
                        continue
                    tested_refs.append(ref_guess_s)

                    # Refine using up to 6s window for sharp transients (or full query if shorter)
                    fine_q1 = min(q1, q0 + max(args.head_dur, 5.0))
                    res = fine_align_48k(
                        ref_48,
                        tgt_48,
                        48000,
                        sos,
                        query_start_s=q0,
                        query_end_s=fine_q1,
                        ref_guess_s=ref_guess_s,
                        half_win_s=1.5,
                        band_lo=args.band[0],
                        band_hi=args.band[1],
                        beta=args.beta,
                    )
                    if res is None:
                        continue
                    phat_ref_t, phat_z, env_ref_t, env_corr, env_z = res
                    if phat_z < args.min_z:
                        continue

                    off_wav = phat_ref_t - q0
                    off_pts = off_wav + pts_delta_s
                    env_off = env_ref_t - q0
                    if (
                        args.max_env_diff_ms > 0
                        and phat_z < 30.0
                        and abs(env_off - off_wav) * 1000.0 > args.max_env_diff_ms
                    ):
                        continue

                    # If segment is long (>20s), also verify body (+6s..+28s) at this offset
                    body_ok = False
                    body_off: float | None = None
                    body_z: float | None = None
                    if seg_dur > 20.0:
                        b0 = seg.start_s + 6.0
                        b1 = min(seg.end_s, seg.start_s + 28.0)
                        bres = fine_align_48k(
                            ref_48,
                            tgt_48,
                            48000,
                            sos,
                            query_start_s=b0,
                            query_end_s=b1,
                            ref_guess_s=b0 + off_wav,
                            half_win_s=1.0,
                            band_lo=args.band[0],
                            band_hi=args.band[1],
                            beta=args.beta,
                        )
                        if bres is not None:
                            b_ref_t, bz, _, _, _ = bres
                            boff = b_ref_t - b0
                            body_off = boff
                            body_z = bz
                            if abs(boff - off_wav) < 0.02 and bz >= 7.0:
                                body_ok = True

                    cand_anchors.append(
                        SyncAnchor(
                            segment_index=seg.index,
                            target_start_s=seg.start_s,
                            target_end_s=seg.end_s,
                            query_start_s=q0,
                            query_end_s=fine_q1,
                            ref_time_s=phat_ref_t,
                            offset_wav_s=off_wav,
                            offset_pts_s=off_pts,
                            phat_z=phat_z,
                            env_offset_wav_s=env_off,
                            env_corr=env_corr,
                            env_z=env_z,
                            coarse_mode=mode,
                            body_confirmed=body_ok,
                            body_offset_wav_s=body_off,
                            body_phat_z=body_z,
                        )
                    )

            if cand_anchors:
                # Deduplicate candidates that landed on the same ref_time_s
                cand_anchors.sort(key=lambda a: (a.body_confirmed, a.phat_z), reverse=True)
                uniq: list[SyncAnchor] = []
                for ca in cand_anchors:
                    if not any(abs(ca.ref_time_s - u.ref_time_s) < 1.0 for u in uniq):
                        uniq.append(ca)
                per_seg_candidates.append((seg, uniq))

        # Dynamic programming to pick highest-scoring strictly time-ordered sequence
        # (prevents repeated identical count-ins from cross-matching out of order).
        selected = select_monotonic_anchors(per_seg_candidates)

        # Compute cut deltas between consecutive anchors
        for i in range(1, len(selected)):
            selected[i].cut_delta_from_prev_s = selected[i].offset_wav_s - selected[i - 1].offset_wav_s

        # Print report
        print("\n=== Detected Sync Anchors (offset = ref - target) ===")
        if not selected:
            print("  (No anchors exceeded --min-z threshold. Try lowering --min-z or adjusting --band.)")
        else:
            header = (
                f"{'Seg':>3s} | {'Target Time':>11s} | {'Ref Time':>11s} | "
                f"{'Offset (WAV)':>12s} | {'DeltaPrev':>10s} | {'PHAT-Z':>6s} | {'EnvDiff':>8s} | {'Body'}"
            )
            print(header)
            print("-" * len(header))
            for a in selected:
                delta_str = f"{a.cut_delta_from_prev_s:+9.3f}s" if a.cut_delta_from_prev_s is not None else "       ---"
                env_diff_ms = (a.env_offset_wav_s - a.offset_wav_s) * 1000.0
                body_str = f"OK(Z={a.body_phat_z:.1f})" if a.body_confirmed and a.body_phat_z is not None else "-"
                print(
                    f"{a.segment_index:3d} | {fmt_tc(a.query_start_s):>11s} | {fmt_tc(a.ref_time_s):>11s} | "
                    f"{a.offset_wav_s:+11.4f}s | {delta_str:>10s} | {a.phat_z:6.1f} | {env_diff_ms:+6.2f}ms | {body_str}"
                )

        # Timeline diagnosis
        diagnosis = diagnose_timeline(selected)
        print(f"\n=== Diagnosis ===\n{diagnosis['summary']}")
        if abs(pts_delta_s) > 1e-4:
            print(f"PTS note: ref_start({ref_info.audio_start_time:+.4f}s) - tgt_start({tgt_info.audio_start_time:+.4f}s) = {pts_delta_s*1000:+.2f}ms")

        if args.verify_mix and selected:
            best = max(selected, key=lambda a: (a.body_confirmed, a.phat_z))
            write_verify_mix(ref_48, tgt_48, 48000, best, args.verify_mix)
            print(f"Wrote verification stereo mix (L=ref, R=target) around Seg#{best.segment_index} -> {args.verify_mix}")

        if args.json:
            payload: dict[str, Any] = {
                "reference": asdict(ref_info),
                "target": asdict(tgt_info),
                "params": {
                    "band_hz": args.band,
                    "coarse_band_hz": args.coarse_band,
                    "beta": args.beta,
                    "silence_db": args.silence_db,
                    "min_z": args.min_z,
                    "align_first_pts": args.align_first_pts,
                },
                "target_silence_ratio": silence_ratio,
                "target_pts_gaps": pts_gaps,
                "active_segments": [asdict(s) for s in segments],
                "anchors": [asdict(a) for a in selected],
                "diagnosis": diagnosis,
            }
            args.json.parent.mkdir(parents=True, exist_ok=True)
            args.json.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            print(f"Wrote JSON report -> {args.json}")

        return 0
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)


def select_monotonic_anchors(
    per_seg_candidates: list[tuple[ActiveSegment, list[SyncAnchor]]],
) -> list[SyncAnchor]:
    """Select at most one candidate per segment maximizing score while keeping ref_time strictly increasing."""
    if not per_seg_candidates:
        return []

    # Score each candidate: PHAT-Z + bonus if envelope agrees within 5ms + bonus if body confirmed
    def cand_score(a: SyncAnchor) -> float:
        score = min(a.phat_z, 100.0)
        if abs(a.env_offset_wav_s - a.offset_wav_s) < 0.005:
            score += 15.0
        if a.body_confirmed:
            score += 40.0
        return score

    # Build DAG over (seg_idx, cand_idx) allowing skipping any segment
    nodes: list[tuple[int, SyncAnchor, float]] = []
    for seg_i, (_seg, cands) in enumerate(per_seg_candidates):
        for ca in cands:
            nodes.append((seg_i, ca, cand_score(ca)))

    n = len(nodes)
    dp = [nodes[i][2] for i in range(n)]
    parent = [-1] * n

    for i in range(n):
        seg_i, a_i, _ = nodes[i]
        for j in range(i + 1, n):
            seg_j, a_j, sc_j = nodes[j]
            if seg_j <= seg_i:
                continue
            # Reference time must strictly increase with target time
            if a_j.ref_time_s <= a_i.ref_time_s + 1.0:
                continue
            # Prefer consistent offsets (small penalty for jumps so genuine cuts still win,
            # while identical count-ins prefer consistent offset when available)
            jump = abs(a_j.offset_wav_s - a_i.offset_wav_s)
            consistency_bonus = 25.0 if jump < 0.5 else 0.0
            cand_val = dp[i] + sc_j + consistency_bonus
            if cand_val > dp[j]:
                dp[j] = cand_val
                parent[j] = i

    best_end = int(np.argmax(dp))
    chain: list[SyncAnchor] = []
    cur = best_end
    while cur != -1:
        chain.append(nodes[cur][1])
        cur = parent[cur]
    chain.reverse()
    return chain


def diagnose_timeline(anchors: list[SyncAnchor]) -> dict[str, Any]:
    if not anchors:
        return {"mode": "none", "summary": "No reliable sync anchor found."}
    if len(anchors) == 1:
        a = anchors[0]
        return {
            "mode": "single_anchor",
            "offset_wav_s": a.offset_wav_s,
            "summary": f"Single anchor found: offset (ref - target) = {a.offset_wav_s:+.4f}s (Z={a.phat_z:.1f}).",
        }

    offsets = [a.offset_wav_s for a in anchors]
    span_off = max(offsets) - min(offsets)
    if span_off < 0.5:
        # Essentially continuous: fit linear drift
        t_vals = np.array([a.query_start_s for a in anchors], dtype=np.float64)
        o_vals = np.array(offsets, dtype=np.float64)
        slope = float(np.polyfit(t_vals, o_vals, 1)[0]) if (t_vals[-1] - t_vals[0]) > 10.0 else 0.0
        ppm = slope * 1e6
        ms_per_hr = slope * 3600.0 * 1000.0
        median_off = float(np.median(o_vals))
        return {
            "mode": "continuous",
            "offset_wav_s": median_off,
            "drift_ppm": ppm,
            "drift_ms_per_hour": ms_per_hr,
            "summary": (
                f"Continuous timeline (offset spread {span_off*1000:.2f}ms across {len(anchors)} anchors).\n"
                f"Recommended offset (ref - target): {median_off:+.4f}s  "
                f"(estimated drift: {ppm:+.1f} ppm / {ms_per_hr:+.1f} ms/hour)"
            ),
        }

    # Jump-cut / multi-clip timeline
    cuts = [
        {
            "between_segments": [anchors[i - 1].segment_index, anchors[i].segment_index],
            "delta_s": anchors[i].offset_wav_s - anchors[i - 1].offset_wav_s,
        }
        for i in range(1, len(anchors))
        if abs(anchors[i].offset_wav_s - anchors[i - 1].offset_wav_s) >= 0.5
    ]
    return {
        "mode": "jump_cuts",
        "num_cuts": len(cuts),
        "cuts": cuts,
        "summary": (
            f"Multi-offset / jump-cut timeline detected ({len(cuts)} offset jump(s) >= 0.5s, "
            f"total offset shift {offsets[-1] - offsets[0]:+.3f}s).\n"
            f"A single global offset cannot align both files; apply per-segment offsets above."
        ),
    }


if __name__ == "__main__":
    raise SystemExit(main())
