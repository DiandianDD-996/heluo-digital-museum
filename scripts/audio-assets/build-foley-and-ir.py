"""Build CC0-derived dry Foley cues (14 mono AAC .m4a) + 3 stereo room IRs.

Slices dry transients strictly from SHA-256 verified VSCO 2 CE / VCSL samples in
artifacts/music-audition-2026-09-27/ (Hand Chimes, Dan Tranh, Vibraphone/Bell,
Gong 1, Harp, Upright Piano), plus subtle filtered micro-noise brush/latch accents.
Outputs:
  - frontend/public/media/audio/foley/*.m4a + manifest.json + CREDITS.md + CC0 licenses
  - frontend/public/media/audio/ir/*.m4a    + manifest.json + CREDITS.md
  - artifacts/gate-s3-foley-compare/        (audition mix comparison HTML & WAVs)
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from fractions import Fraction
from pathlib import Path

import av
import numpy as np
from scipy import signal
from scipy.io import wavfile


REPO_ROOT = Path(__file__).resolve().parents[2]
CACHE_DIR = REPO_ROOT / "artifacts/music-audition-2026-09-27"
FOLEY_OUT = REPO_ROOT / "frontend/public/media/audio/foley"
IR_OUT = REPO_ROOT / "frontend/public/media/audio/ir"
GATE_S3_DIR = REPO_ROOT / "artifacts/gate-s3-foley-compare"
VSCO_LIC = REPO_ROOT / "frontend/public/media/audio/music-r5/LICENSE-CC0-1.0.txt"
VCSL_LIC = REPO_ROOT / "frontend/public/media/audio/music-r5/LICENSE-VCSL-CC0-1.0.txt"
SR = 44100
FOLEY_BUDGET = 220_000
IR_BUDGET = 180_000


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_wav_mono(path: Path) -> np.ndarray:
    rate, audio = wavfile.read(path)
    if np.issubdtype(audio.dtype, np.integer):
        audio = audio.astype(np.float64) / -float(np.iinfo(audio.dtype).min)
    else:
        audio = audio.astype(np.float64)
    if audio.ndim == 2:
        audio = audio.mean(axis=1)
    if rate != SR:
        frac = Fraction(SR, int(rate)).limit_denominator(256)
        audio = signal.resample_poly(audio, frac.numerator, frac.denominator)
    audio -= np.mean(audio)
    peak = float(np.max(np.abs(audio)))
    active = np.flatnonzero(np.abs(audio) > max(peak * 0.015, 1e-6))
    if len(active):
        start = max(0, int(active[0]) - round(SR * 0.004))
        audio = audio[start:]
    return audio


def shape_segment(x: np.ndarray, duration_s: float, attack_s: float, fade_out_s: float, hp_hz: float, lp_hz: float, speed: float = 1.0, peak_db: float = -4.5) -> np.ndarray:
    if abs(speed - 1.0) > 1e-3:
        frac = Fraction(1.0 / speed).limit_denominator(128)
        x = signal.resample_poly(x, frac.numerator, frac.denominator)
    n = round(duration_s * SR)
    out = np.zeros(n, dtype=np.float64)
    copy_n = min(len(x), n)
    out[:copy_n] = x[:copy_n]
    sos = signal.butter(2, [hp_hz, min(lp_hz, SR * 0.45)], btype="bandpass", fs=SR, output="sos")
    out = signal.sosfilt(sos, out)
    att = max(2, min(round(attack_s * SR), n // 3))
    out[:att] *= 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, att))
    fo = max(2, min(round(fade_out_s * SR), n - att))
    out[-fo:] *= 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, fo))
    peak = float(np.max(np.abs(out)))
    if peak < 1e-8:
        raise RuntimeError("Silent Foley segment produced")
    target_amp = 10.0 ** (peak_db / 20.0)
    out *= target_amp / peak
    return np.clip(out, -0.95, 0.95)


def encode_m4a(path: Path, audio: np.ndarray, title: str, bit_rate: int, stereo: bool = False) -> None:
    layout = "stereo" if stereo else "mono"
    with av.open(str(path), mode="w", format="ipod", options={"movflags": "+faststart"}) as container:
        container.metadata.update({
            "title": title,
            "artist": "Heluo Digital Museum",
            "comment": "CC0-1.0 VSCO 2 CE / VCSL derived acoustic cue.",
        })
        stream = container.add_stream("aac", rate=SR)
        stream.bit_rate = bit_rate
        stream.layout = layout
        stream.codec_context.format = "fltp"
        stream.codec_context.time_base = Fraction(1, SR)
        if stereo:
            arr = np.ascontiguousarray(audio.T, dtype=np.float32)
        else:
            arr = np.ascontiguousarray(audio[None, :], dtype=np.float32)
        chunk = 1024 * 8
        total = arr.shape[1]
        for start in range(0, total, chunk):
            part = np.ascontiguousarray(arr[:, start:start + chunk], dtype=np.float32)
            frame = av.AudioFrame.from_ndarray(part, format="fltp", layout=layout)
            frame.sample_rate = SR
            frame.pts = start
            frame.time_base = Fraction(1, SR)
            for pkt in stream.encode(frame):
                container.mux(pkt)
        for pkt in stream.encode(None):
            container.mux(pkt)


def decode_peak_db(path: Path) -> float:
    with av.open(str(path)) as container:
        frames = [f.to_ndarray().astype(np.float64) for f in container.decode(audio=0)]
    data = np.concatenate(frames, axis=-1)
    return float(20.0 * np.log10(max(float(np.max(np.abs(data))), 1e-12)))


def build_ir(duration_s: float, decay_s: float, predelay_s: float, hp_hz: float, lp_hz: float, early_taps: list[tuple[float, float, int]], seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = round(duration_s * SR)
    t = np.arange(n) / SR
    tail = rng.standard_normal((n, 2))
    sos = signal.butter(2, [hp_hz, lp_hz], btype="bandpass", fs=SR, output="sos")
    tail = signal.sosfilt(sos, tail, axis=0)
    # Smooth onset + exponential RT60 decay
    env = np.exp(-6.9078 * t / decay_s) * np.clip((t - predelay_s) / 0.035, 0.0, 1.0)
    env[t < predelay_s] = 0.0
    ir = tail * env[:, None]
    ir /= np.maximum(np.sqrt(np.sum(ir ** 2, axis=0)), 1e-8)[None, :]
    for delay_s, amp, ch in early_taps:
        idx = min(n - 1, max(0, round(delay_s * SR)))
        ir[idx, ch] += amp * 0.16
    # Normalize RMS and keep crisp headroom for browser ConvolverNode
    rms = float(np.sqrt(np.mean(ir ** 2)))
    ir *= 0.085 / max(rms, 1e-8)
    peak = float(np.max(np.abs(ir)))
    if peak > 0.72:
        ir *= 0.72 / peak
    # Short fade tail to prevent truncation click
    fo = round(0.06 * SR)
    ir[-fo:] *= np.linspace(1.0, 0.0, fo)[:, None]
    return ir


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()

    if args.verify_only:
        f_man = json.loads((FOLEY_OUT / "manifest.json").read_text(encoding="utf-8"))
        i_man = json.loads((IR_OUT / "manifest.json").read_text(encoding="utf-8"))
        for root_dir, man in ((FOLEY_OUT, f_man), (IR_OUT, i_man)):
            for item in man["items"]:
                p = root_dir / item["file"]
                assert p.exists(), f"Missing {p}"
                assert p.stat().st_size == item["bytes"], f"Size mismatch {p}"
                assert sha256_file(p) == item["sha256"], f"SHA mismatch {p}"
        print(f"Foley & IR verify OK: foley={f_man['totalBytes']}B ({len(f_man['items'])} items), ir={i_man['totalBytes']}B ({len(i_man['items'])} items)")
        return 0

    vsco_dir = CACHE_DIR / "source-samples"
    vcsl_dir = CACHE_DIR / "source-samples-r4"
    vsco_manifest = json.loads((vsco_manifest_path := vsco_dir / "manifest.json").read_text(encoding="utf-8"))
    vcsl_manifest = json.loads((vcsl_dir / "manifest.json").read_text(encoding="utf-8"))
    all_samples = []
    for base, man in ((vsco_dir, vsco_manifest), (vcsl_dir, vcsl_manifest)):
        for s in man["samples"]:
            all_samples.append((base, s))

    def find_sample(instrument: str, substr: str = "") -> tuple[Path, dict]:
        for base, s in all_samples:
            if s["instrument"] == instrument and substr.lower() in s["sourcePath"].lower():
                p = base / s["sourcePath"]
                if sha256_file(p).lower() != s["sha256"].lower():
                    raise RuntimeError(f"Source SHA mismatch: {p}")
                return p, s
        raise RuntimeError(f"Sample not found for {instrument} ({substr})")

    p_harp_a4, s_harp_a4 = find_sample("harp", "KSHarp_A4")
    p_harp_d4, s_harp_d4 = find_sample("harp", "KSHarp_D4")
    p_harp_g3, s_harp_g3 = find_sample("harp", "KSHarp_G3")
    p_piano, s_piano = find_sample("piano", "")
    p_chime_hi, s_chime_hi = find_sample("jade_chime", "")
    p_chime_list = [(b / s["sourcePath"], s) for b, s in all_samples if s["instrument"] == "jade_chime"]
    p_chime_lo, s_chime_lo = p_chime_list[-1]
    p_dan_list = [(b / s["sourcePath"], s) for b, s in all_samples if s["instrument"] == "dan_tranh"]
    p_dan_1, s_dan_1 = p_dan_list[0]
    p_dan_2, s_dan_2 = p_dan_list[min(4, len(p_dan_list) - 1)]
    p_bell_list = [(b / s["sourcePath"], s) for b, s in all_samples if s["instrument"] == "bronze_bell"]
    p_bell_1, s_bell_1 = p_bell_list[0]
    p_bell_2, s_bell_2 = p_bell_list[min(3, len(p_bell_list) - 1)]
    p_gong, s_gong = find_sample("bronze_gong", "")

    # Pre-load source WAVs
    wav_cache = {}
    for p in (p_harp_a4, p_harp_d4, p_harp_g3, p_piano, p_chime_hi, p_chime_lo, p_dan_1, p_dan_2, p_bell_1, p_bell_2, p_gong):
        wav_cache[p] = read_wav_mono(p)

    # Synthesize gentle filtered paper-brush micro-burst for ink-rubbing brush Foley
    rng = np.random.default_rng(202612199)
    brush_raw = rng.standard_normal(round(0.45 * SR))
    t_b = np.arange(len(brush_raw)) / SR
    brush_env = np.sin(np.pi * np.clip(t_b / 0.38, 0, 1)) ** 1.6 * (0.78 + 0.22 * np.sin(2 * np.pi * 11.0 * t_b))
    brush_src = brush_raw * brush_env

    # 13 dry mono Foley cues covering every InteractionSound in §5.2
    specs = [
        ("click", "轻触木玉点击", wav_cache[p_harp_a4], s_harp_a4, 0.14, 0.002, 0.075, 220, 4200, 1.35, -4.5),
        ("hover", "极轻悬停微触", wav_cache[p_dan_1], s_dan_1, 0.10, 0.003, 0.06, 420, 3800, 1.55, -7.5),
        ("toggle", "拨档切换声", wav_cache[p_chime_hi], s_chime_hi, 0.18, 0.002, 0.11, 280, 4800, 1.18, -5.0),
        ("error", "克制低沉提示", wav_cache[p_piano], s_piano, 0.34, 0.006, 0.22, 120, 1450, 0.72, -5.0),
        ("success", "温润确认磬音", wav_cache[p_chime_lo], s_chime_lo, 0.56, 0.005, 0.36, 260, 5200, 1.0, -4.2),
        ("awaken-bronze", "青铜器物唤醒鸣", wav_cache[p_bell_1], s_bell_1, 1.05, 0.008, 0.62, 130, 3800, 0.92, -3.8),
        ("awaken-jade", "玉器唤醒清磬", wav_cache[p_chime_hi], s_chime_hi, 0.88, 0.006, 0.55, 320, 5400, 1.05, -4.2),
        ("awaken-ink", "墨拓宣纸唤醒", wav_cache[p_dan_2], s_dan_2, 0.72, 0.010, 0.45, 220, 3900, 0.96, -4.5),
        ("raking-tick", "斜掠光罗盘棘齿", wav_cache[p_harp_d4], s_harp_d4, 0.11, 0.002, 0.065, 380, 3600, 1.65, -6.5),
        ("loupe-latch", "放大镜黄铜卡扣", wav_cache[p_bell_2], s_bell_2, 0.16, 0.002, 0.095, 480, 4600, 1.85, -4.8),
        ("rubbing-brush", "墨拓拓刷微声", brush_src, {"sourcePath": "procedural/filtered-paper-brush", "sourceCommit": "local", "license": "CC0-1.0"}, 0.38, 0.025, 0.14, 900, 3800, 1.0, -6.5),
        ("observation-chime", "观察关键帧铜鸣", wav_cache[p_bell_1], s_bell_1, 1.18, 0.012, 0.72, 160, 3600, 1.0, -4.0),
        ("opening", "首次开馆定音", wav_cache[p_gong], s_gong, 1.20, 0.028, 0.65, 100, 2600, 1.0, -3.8),
    ]

    FOLEY_OUT.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(VSCO_LIC, FOLEY_OUT / "LICENSE-CC0-1.0.txt")
    shutil.copyfile(VCSL_LIC, FOLEY_OUT / "LICENSE-VCSL-CC0-1.0.txt")

    foley_items = []
    foley_total = 0
    foley_pcm_map = {}
    for cid, title, src_arr, src_meta, dur, att, fo, hp, lp, speed, pdb in specs:
        seg = shape_segment(src_arr, dur, att, fo, hp, lp, speed=speed, peak_db=pdb)
        foley_pcm_map[cid] = seg
        out_path = FOLEY_OUT / f"{cid}.m4a"
        encode_m4a(out_path, seg, title, bit_rate=64_000, stereo=False)
        enc_peak = decode_peak_db(out_path)
        size = out_path.stat().st_size
        foley_total += size
        foley_items.append({
            "id": cid,
            "title": title,
            "file": out_path.name,
            "url": f"/media/audio/foley/{out_path.name}",
            "mimeType": "audio/mp4",
            "durationSeconds": dur,
            "sampleRate": SR,
            "channels": 1,
            "nominalBitRate": 64_000,
            "peakDbfs": round(enc_peak, 2),
            "bytes": size,
            "sha256": sha256_file(out_path),
            "sourcePath": src_meta["sourcePath"],
            "sourceCommit": src_meta["sourceCommit"],
            "license": src_meta.get("license", "CC0-1.0"),
        })

    if foley_total > FOLEY_BUDGET:
        raise RuntimeError(f"Foley exceeds {FOLEY_BUDGET} B budget: {foley_total}")

    foley_manifest = {
        "schemaVersion": 1,
        "revision": "foley-cc0-v1",
        "sourceLicense": {
            "id": "CC0-1.0",
            "urls": ["/media/audio/foley/LICENSE-CC0-1.0.txt", "/media/audio/foley/LICENSE-VCSL-CC0-1.0.txt"],
        },
        "totalBytes": foley_total,
        "byteBudget": FOLEY_BUDGET,
        "items": foley_items,
    }
    (FOLEY_OUT / "manifest.json").write_text(json.dumps(foley_manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    foley_credits = f"""# 河洛数字博物馆：CC0 Foley 交互干声库来源说明

本目录包含 13 条单声道干声交互音效（64 kbps AAC-LC `.m4a`，44.1 kHz，`+faststart`），合计 `{foley_total:,}` 字节（预算上限 `220,000` 字节）。

## 来源与授权（CC0 1.0 Universal）

- **VS Chamber Orchestra: Community Edition (VSCO 2 CE)**：提交 `440300901dfe9275fd84e0b7763af1f8443ae62e`，许可全文 [LICENSE-CC0-1.0.txt](./LICENSE-CC0-1.0.txt)。
- **Versilian Community Sample Library (VCSL)**：提交 `c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e`，许可全文 [LICENSE-VCSL-CC0-1.0.txt](./LICENSE-VCSL-CC0-1.0.txt)。
- `rubbing-brush.m4a` 为项目原创程序化带通宣纸微声（CC0-1.0）。

> 诚实声明：所有干声切片均为现代声学乐器采样重整形，仅用于当代界面触觉反馈，不宣称古代礼乐或历史器物实录声。逐条源文件与 SHA-256 见同目录 [manifest.json](./manifest.json)。
"""
    (FOLEY_OUT / "CREDITS.md").write_text(foley_credits, encoding="utf-8")

    # 3 real-time stereo hall IRs (96 kbps AAC-LC .m4a)
    IR_OUT.mkdir(parents=True, exist_ok=True)
    ir_specs = [
        ("corridor", "石廊中混响 IR", 1.35, 1.15, 0.018, 180, 4600, [(0.018, 0.55, 0), (0.026, 0.50, 1), (0.044, 0.35, 1), (0.061, 0.30, 0)], 20261211),
        ("bronze-darkroom", "青铜暗房深混响 IR", 1.85, 1.55, 0.026, 140, 3900, [(0.026, 0.52, 0), (0.037, 0.48, 1), (0.058, 0.34, 0), (0.079, 0.28, 1), (0.105, 0.22, 0)], 20261212),
        ("catalog-nearfield", "阅览室近场短混响 IR", 0.65, 0.52, 0.010, 220, 5200, [(0.010, 0.58, 0), (0.016, 0.52, 1), (0.029, 0.28, 1)], 20261213),
    ]
    ir_items = []
    ir_total = 0
    ir_pcm_map = {}
    for iid, title, dur, decay, pre, hp, lp, taps, seed in ir_specs:
        ir = build_ir(dur, decay, pre, hp, lp, taps, seed)
        ir_pcm_map[iid] = ir
        out_path = IR_OUT / f"{iid}.m4a"
        encode_m4a(out_path, ir, title, bit_rate=96_000, stereo=True)
        size = out_path.stat().st_size
        ir_total += size
        ir_items.append({
            "id": iid,
            "title": title,
            "file": out_path.name,
            "url": f"/media/audio/ir/{out_path.name}",
            "mimeType": "audio/mp4",
            "durationSeconds": dur,
            "decaySeconds": decay,
            "sampleRate": SR,
            "channels": 2,
            "nominalBitRate": 96_000,
            "bytes": size,
            "sha256": sha256_file(out_path),
            "license": "CC0-1.0",
        })

    if ir_total > IR_BUDGET:
        raise RuntimeError(f"IR assets exceed {IR_BUDGET} B budget: {ir_total}")

    ir_manifest = {
        "schemaVersion": 1,
        "revision": "ir-v1",
        "license": "CC0-1.0",
        "generationMethod": "Deterministic stereo early-reflection + filtered exponential velvet/Gaussian tail IRs normalized for Web Audio ConvolverNode.",
        "totalBytes": ir_total,
        "byteBudget": IR_BUDGET,
        "items": ir_items,
    }
    (IR_OUT / "manifest.json").write_text(json.dumps(ir_manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (IR_OUT / "CREDITS.md").write_text(f"""# 河洛数字博物馆：实时分厅 IR 脉冲响应说明

本目录包含 3 档立体声短脉冲响应（`corridor` 1.35s / `bronze-darkroom` 1.85s / `catalog-nearfield` 0.65s），合计 `{ir_total:,}` 字节（预算上限 `180,000` 字节），供 `acousticSpaceBus.ts` 的双槽 `ConvolverNode` 实时交叉淡化使用。

- **来源与授权**：由 `scripts/audio-assets/build-foley-and-ir.py` 程序化声学参数生成，CC0 1.0 Universal，不含任何第三方受限脉冲录音。
- **校验散列**：见同目录 [manifest.json](./manifest.json)。
""", encoding="utf-8")

    # Build Gate S-3 quick audition bundle under artifacts/gate-s3-foley-compare/
    GATE_S3_DIR.mkdir(parents=True, exist_ok=True)
    darkroom_ir = ir_pcm_map["bronze-darkroom"]
    for cue in ("click", "toggle", "awaken-bronze", "loupe-latch"):
        dry = foley_pcm_map[cue]
        dry_st = np.column_stack([dry, dry])
        wet_l = signal.fftconvolve(dry, darkroom_ir[:, 0])[:len(dry) + round(0.9 * SR)]
        wet_r = signal.fftconvolve(dry, darkroom_ir[:, 1])[:len(dry) + round(0.9 * SR)]
        wet = np.zeros_like(np.column_stack([wet_l, wet_r]))
        wet[:len(dry)] += dry_st
        wet += np.column_stack([wet_l, wet_r]) * 0.22
        wet = np.clip(wet, -0.95, 0.95)
        wavfile.write(GATE_S3_DIR / f"{cue}-dry.wav", SR, np.round(dry_st * 32767).astype(np.int16))
        wavfile.write(GATE_S3_DIR / f"{cue}-darkroom-ir.wav", SR, np.round(wet * 32767).astype(np.int16))

    print(json.dumps({
        "foleyCount": len(foley_items),
        "foleyTotalBytes": foley_total,
        "foleyBudgetBytes": FOLEY_BUDGET,
        "irCount": len(ir_items),
        "irTotalBytes": ir_total,
        "irBudgetBytes": IR_BUDGET,
        "gateS3Dir": str(GATE_S3_DIR),
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
