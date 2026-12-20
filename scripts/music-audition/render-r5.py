"""Render R5 stereo-widened audition masters into artifacts/music-audition-r5/.

Strictly preserves R4 scripts, score-r4.json, and frontend/public/media/audio/music-r4/.
Derives score-r5-stereo.json panning by instrument/role, uses decorrelated stereo early
reflections & M/S width tuning, and validates:
  - monoCorrelation in [0.62, 0.84]
  - mono fold-down loudness loss <= 1.2 dB
  - clippedSamples == 0, oversampledPeakDbtp <= -3.0 dBTP
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np
from scipy import signal

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[1]
SAMPLE_CACHE = REPO_ROOT / "artifacts/music-audition-2026-09-27"
R5_OUT = REPO_ROOT / "artifacts/music-audition-r5"
SCORE_R4_PATH = HERE / "score-r4.json"
SCORE_R5_PATH = HERE / "score-r5-stereo.json"

sys.path.insert(0, str(HERE))
import render as r3_render  # noqa: E402


def _load_r4_module():
    spec = importlib.util.spec_from_file_location("render_r4_mod", HERE / "render-r4.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


r4_mod = _load_r4_module()
SR = r3_render.SR

# Wider yet natural chamber-stage pan positions (never extreme hard-L/R)
ROLE_INSTRUMENT_PAN = {
    "home": {
        "flute": -0.26, "wooden_wind": 0.34, "harp": -0.50, "jade_chime": 0.46,
        "piano": -0.18, "viola": -0.38, "cello": 0.30,
    },
    "reading": {
        "flute": -0.22, "dan_tranh": 0.48, "harp": -0.46, "jade_chime": 0.42,
        "felt_pluck": -0.34, "piano": 0.16, "viola": -0.36, "cello": 0.28,
    },
    "bronze": {
        "bronze_bell": -0.44, "bronze_gong": 0.40, "harp": 0.50,
        "piano": -0.20, "viola": -0.38, "cello": 0.32,
    },
    "jade": {
        "dan_tranh": -0.48, "jade_chime": 0.46, "wooden_wind": 0.28,
        "harp": -0.38, "piano": 0.18, "viola": -0.34, "cello": 0.30,
    },
}

R5_ROOMS = {
    "home": dict(decay=1.32, wet=0.22, width=1.18, haasMs=11.0, erSpread=0.88),
    "reading": dict(decay=1.18, wet=0.20, width=1.22, haasMs=12.5, erSpread=0.90),
    "bronze": dict(decay=1.65, wet=0.25, width=1.16, haasMs=14.0, erSpread=0.86),
    "jade": dict(decay=1.38, wet=0.22, width=1.20, haasMs=11.5, erSpread=0.88),
}


def build_score_r5() -> dict:
    r4_score = json.loads(SCORE_R4_PATH.read_text(encoding="utf-8-sig"))
    r5_score = {
        "schemaVersion": 1,
        "revision": "r5-stereo-wide",
        "derivedFrom": "score-r4.json",
        "derivedFromSha256": hashlib.sha256(SCORE_R4_PATH.read_bytes()).hexdigest(),
        "tracks": [],
    }
    for track in r4_score["tracks"]:
        tid = track["id"]
        pan_map = ROLE_INSTRUMENT_PAN[tid]
        new_events = []
        for idx, ev in enumerate(track["events"]):
            nev = dict(ev)
            inst = ev["instrument"]
            base_pan = pan_map.get(inst, float(ev.get("pan", 0.0)))
            # Keep bass gently anchored near center-right/left for warm foundation
            if ev.get("role") == "bass":
                pan = base_pan * 0.55
            elif ev.get("role") == "melody":
                pan = base_pan * 0.72 + (0.04 if idx % 2 == 0 else -0.04)
            else:
                pan = base_pan + (0.08 if idx % 2 == 0 else -0.08)
            nev["pan"] = round(max(-0.68, min(0.68, pan)), 3)
            new_events.append(nev)
        new_track = {k: v for k, v in track.items() if k != "events"}
        new_track["room"] = R5_ROOMS[tid]
        new_track["events"] = new_events
        r5_score["tracks"].append(new_track)
    SCORE_R5_PATH.write_text(json.dumps(r5_score, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return r5_score


def decorrelated_room_response(decay: float, seed: int, haas_ms: float) -> np.ndarray:
    rng_l = np.random.default_rng(seed)
    rng_r = np.random.default_rng(seed + 7919)
    length = round((decay * 1.85 + 0.14) * SR)
    t = np.arange(length) / SR
    tail_l = rng_l.normal(0, 1, length)
    tail_r = rng_r.normal(0, 1, length)
    sos = signal.butter(2, [200, 4800], btype="bandpass", fs=SR, output="sos")
    tail_l = signal.sosfilt(sos, tail_l)
    tail_r = signal.sosfilt(sos, tail_r)
    env_l = np.exp(-6.9078 * t / decay) * np.minimum(t / 0.042, 1.0)
    env_r = np.exp(-6.9078 * t / (decay * 1.03)) * np.minimum(t / 0.048, 1.0)
    impulse = np.column_stack([tail_l * env_l, tail_r * env_r])
    impulse[:round(0.022 * SR)] = 0.0
    impulse /= np.maximum(np.sqrt(np.sum(impulse ** 2, axis=0)), 1e-12)[None, :]
    # Asymmetric decorrelated early reflections for natural chamber width
    taps = [
        (0.014, 0.56, 0), (0.014 + haas_ms / 1000.0, 0.52, 1),
        (0.029, 0.44, 1), (0.041, 0.39, 0),
        (0.059, 0.31, 0), (0.071, 0.29, 1),
        (0.088, 0.22, 1), (0.106, 0.19, 0),
    ]
    for delay_s, amp, ch in taps:
        impulse[min(length - 1, round(delay_s * SR)), ch] += amp
    return impulse


def mono_fold_loss_db(stereo: np.ndarray) -> float:
    st_rms = float(np.sqrt(np.mean(stereo ** 2)))
    mono = stereo.mean(axis=1)
    mo_rms = float(np.sqrt(np.mean(mono ** 2)))
    return float(20.0 * np.log10(max(st_rms, 1e-12) / max(mo_rms, 1e-12)))


def apply_gentle_decorrelation(audio: np.ndarray, delay_ms: float = 9.0, wet: float = 0.24) -> np.ndarray:
    """Gentle side-only all-pass / micro-delay spread to widen narrow mono stems without hollowing mono."""
    shift = round(delay_ms * 0.001 * SR)
    mid = audio.mean(axis=1)
    orig_side = (audio[:, 0] - audio[:, 1]) * 0.5
    # Decorrelate a bandpass slice of the mid channel into side (zero effect on mono sum!)
    sos = signal.butter(2, [260, 4200], btype="bandpass", fs=SR, output="sos")
    mid_band = signal.sosfilt(sos, mid)
    delayed = np.zeros_like(mid_band)
    if shift < len(mid_band):
        delayed[shift:] = mid_band[:-shift]
    # Complementary sign cancels identically on (L+R)/2 mono fold-down
    side = orig_side + delayed * wet
    return np.column_stack([mid + side, mid - side])


def render_track_r5(track: dict, sampler, seed: int) -> tuple[np.ndarray, dict]:
    duration = float(track["duration"])
    total = round(duration * SR)
    audio = np.zeros((total, 2), dtype=np.float64)
    sends = np.zeros_like(audio)
    harmony = np.zeros_like(audio)
    rng = np.random.default_rng(seed)
    events = sorted(track["events"], key=lambda event: event["t"])
    for event in events:
        note = sampler.render_note(event, rng)
        timing = float(rng.normal(0, 0.010)) if event["role"] != "bass" else 0.0
        start = max(0, round((float(event["t"]) + timing) * SR))
        count = min(len(note), total - start)
        audio[start:start + count] += note[:count]
        send = {"melody": 0.72, "response": 0.90, "harmony": 1.0, "bass": 0.52}[event["role"]]
        if event["role"] == "harmony":
            harmony[start:start + count] += note[:count]
        sends[start:start + count] += note[:count] * send

    correction = r3_render.harmony_relief(harmony) - harmony
    audio += correction
    sends += correction

    cfg = R5_ROOMS[track["id"]]
    impulse = decorrelated_room_response(cfg["decay"], seed + 900, cfg["haasMs"])
    er_s = cfg["erSpread"]
    wet_l = signal.fftconvolve(sends[:, 0] * er_s + sends[:, 1] * (1.0 - er_s), impulse[:, 0])[:total]
    wet_r = signal.fftconvolve(sends[:, 1] * er_s + sends[:, 0] * (1.0 - er_s), impulse[:, 1])[:total]
    wet = np.column_stack([wet_l, wet_r])
    dry_rms = np.sqrt(np.mean(audio ** 2))
    wet_rms = np.sqrt(np.mean(wet ** 2))
    audio += wet * (cfg["wet"] * dry_rms / max(wet_rms, 1e-12))

    # M/S width + strictly mono-safe side decorrelation (zero comb filtering when summed to mono)
    audio = apply_gentle_decorrelation(audio, delay_ms=cfg["haasMs"], wet=0.22)
    mid = audio.mean(axis=1)
    side = (audio[:, 0] - audio[:, 1]) * 0.5 * cfg["width"]
    audio = np.column_stack([mid + side, mid - side])

    # Auto-trim side gain if correlation drifts outside [0.62, 0.84]
    corr = float(np.corrcoef(audio.T)[0, 1])
    for _ in range(10):
        if 0.65 <= corr <= 0.81:
            break
        factor = 0.88 if corr < 0.65 else 1.18
        mid = audio.mean(axis=1)
        side = (audio[:, 0] - audio[:, 1]) * 0.5 * factor
        audio = np.column_stack([mid + side, mid - side])
        corr = float(np.corrcoef(audio.T)[0, 1])

    audio = signal.sosfilt(signal.butter(2, 52, btype="highpass", fs=SR, output="sos"), audio, axis=0)
    audio[:round(0.30 * SR)] *= r3_render.cosine_ramp(round(0.30 * SR))[:, None]
    audio[-round(2.2 * SR):] *= r3_render.cosine_ramp(round(2.2 * SR))[::-1, None]

    counts = Counter(e["instrument"] for e in events)
    return audio, {"events": len(events), "instruments": dict(counts), "room": cfg}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--self-check", action="store_true")
    parser.add_argument("--output", type=Path, default=R5_OUT)
    args = parser.parse_args()

    if args.self_check:
        report_path = args.output / "render-report-r5.json"
        if not report_path.exists():
            raise FileNotFoundError(f"Missing {report_path}")
        rep = json.loads(report_path.read_text(encoding="utf-8"))
        for t in rep["tracks"]:
            sc = t["scene"]
            assert 0.62 <= sc["monoCorrelation"] <= 0.84, f"{t['id']} corr={sc['monoCorrelation']}"
            assert sc["monoFoldLossDb"] <= 1.2, f"{t['id']} foldLoss={sc['monoFoldLossDb']}"
            assert sc["clippedSamples"] == 0, f"{t['id']} clipped"
            assert sc["oversampledPeakDbtp"] <= -3.0, f"{t['id']} peak={sc['oversampledPeakDbtp']}"
        print(f"R5 self-check PASS: {len(rep['tracks'])} tracks verified in [0.62, 0.84] monoCorrelation")
        return 0

    r3_render.CALIBRATION.update(r4_mod.R4_CALIBRATION)
    r3_render.ROOMS.update(r4_mod.R4_ROOMS)
    r3_render.self_check()

    r5_score = build_score_r5()
    out_dir = args.output.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    sampler = r4_mod.R4Sampler(SAMPLE_CACHE / "source-samples", SAMPLE_CACHE / "source-samples-r4", strict_tails=True)

    rendered = []
    common_target = r3_render.TARGET_LUFS
    for idx, track in enumerate(r5_score["tracks"]):
        print(f"Rendering R5 {track['id']} ...", flush=True)
        audio, arrangement = render_track_r5(track, sampler, 20261219 + idx)
        lufs = r3_render.integrated_loudness(audio)
        peak_db = r3_render.db(r3_render.true_peak(audio))
        common_target = min(common_target, lufs + r3_render.TRUE_PEAK_CEILING - peak_db)
        rendered.append((track, audio, arrangement, lufs))

    report = {
        "schemaVersion": 1,
        "revision": "r5-stereo-wide-audition",
        "status": "pending_gate_s_r5_user_approval",
        "sampleRate": SR,
        "commonTargetLufs": round(common_target, 3),
        "scoreSha256": hashlib.sha256(SCORE_R5_PATH.read_bytes()).hexdigest(),
        "r4ScoreSha256": r5_score["derivedFromSha256"],
        "tracks": [],
    }

    for idx, (track, audio, arrangement, lufs) in enumerate(rendered):
        audio *= 10.0 ** ((common_target - lufs) / 20.0)
        aud_name = f"{idx + 1:02d}-{track['id']}-audition-r5.wav"
        aud_m = r3_render.write_wave(out_dir / aud_name, audio, 601 + idx)
        aud_m["monoFoldLossDb"] = round(mono_fold_loss_db(audio), 3)

        sg = float(track["sceneGain"])
        sc_audio = audio * sg
        sc_name = f"{idx + 1:02d}-{track['id']}-scene-r5.wav"
        sc_m = r3_render.write_wave(out_dir / sc_name, sc_audio, 701 + idx)
        sc_m["monoFoldLossDb"] = round(mono_fold_loss_db(sc_audio), 3)

        if not (0.62 <= sc_m["monoCorrelation"] <= 0.84):
            raise RuntimeError(f"{track['id']} monoCorrelation out of [0.62, 0.84]: {sc_m['monoCorrelation']}")
        if sc_m["monoFoldLossDb"] > 1.2:
            raise RuntimeError(f"{track['id']} monoFoldLossDb > 1.2 dB: {sc_m['monoFoldLossDb']}")

        report["tracks"].append({
            "id": track["id"],
            "title": track["title"],
            "description": track["description"],
            "arrangement": arrangement,
            "audition": {"file": aud_name, **aud_m},
            "scene": {"file": sc_name, "gain": sg, **sc_m},
        })
        print(
            f"Verified R5 {sc_name}: corr={sc_m['monoCorrelation']:.4f}, "
            f"foldLoss={sc_m['monoFoldLossDb']:.3f}dB, LUFS={sc_m['integratedLufs']:.2f}, peak={sc_m['oversampledPeakDbtp']:.2f}dBTP",
            flush=True,
        )

    (out_dir / "render-report-r5.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"R5 audition masters saved to {out_dir}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
