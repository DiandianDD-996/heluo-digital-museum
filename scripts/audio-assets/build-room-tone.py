"""Build 3 seamless 18s atonal museum room-tone loops (AAC-LC 48 kbps stereo).

Outputs to frontend/public/media/audio/ambience/:
  - hall-air.m4a      (airy limestone gallery floor)
  - darkroom-air.m4a  (deep quiet bronze darkroom)
  - reading-air.m4a   (intimate paper & timber study)
  - manifest.json
  - CREDITS.md

Strictly atonal shaped pink/brown noise (no pitched drones or tonal hums),
decorrelated stereo, 1.8s complementary raised-cosine loop fold, loudness
calibrated to -40 ± 2 LUFS, total budget <= 360,000 B.
"""

from __future__ import annotations

import hashlib
import json
from fractions import Fraction
from pathlib import Path

import av
import numpy as np
from scipy import signal


REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = REPO_ROOT / "frontend/public/media/audio/ambience"
SR = 44100
LOOP_SECONDS = 18.0
OVERLAP_SECONDS = 1.8
TARGET_LUFS = -40.0
TOTAL_BUDGET_BYTES = 360_000


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def k_weight(audio: np.ndarray) -> np.ndarray:
    k = np.tan(np.pi * 1681.974450955533 / SR)
    q = 0.7071752369554196
    vh = 10 ** (3.999843853973347 / 20)
    vb = vh ** 0.4996667741545416
    norm = 1 + k / q + k * k
    b = [(vh + vb * k / q + k * k) / norm, 2 * (k * k - vh) / norm, (vh - vb * k / q + k * k) / norm]
    a = [1, 2 * (k * k - 1) / norm, (1 - k / q + k * k) / norm]
    weighted = signal.lfilter(b, a, audio, axis=0)
    k = np.tan(np.pi * 38.13547087602444 / SR)
    q = 0.5003270373238773
    norm = 1 + k / q + k * k
    a = [1, 2 * (k * k - 1) / norm, (1 - k / q + k * k) / norm]
    return signal.lfilter([1, -2, 1], a, weighted, axis=0)


def integrated_loudness(audio: np.ndarray) -> float:
    weighted = k_weight(audio)
    window, hop = round(0.4 * SR), round(0.1 * SR)
    energies = np.array([
        np.sum(np.mean(weighted[i:i + window] ** 2, axis=0))
        for i in range(0, len(audio) - window + 1, hop)
    ])
    levels = -0.691 + 10 * np.log10(np.maximum(energies, 1e-20))
    valid = energies[levels > -70]
    if not len(valid):
        return -120.0
    rel = -0.691 + 10 * np.log10(valid.mean()) - 10
    inc = energies[(levels > -70) & (levels > rel)]
    return float(-0.691 + 10 * np.log10(inc.mean())) if len(inc) else -120.0


def pink_noise(n: int, rng: np.random.Generator) -> np.ndarray:
    """Voss-free spectral 1/f shaping using smooth FFT magnitude tilt."""
    white = rng.standard_normal(n)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n, d=1.0 / SR)
    scale = 1.0 / np.maximum(np.sqrt(freqs), 1.0)
    scale[0] = 0.0
    y = np.fft.irfft(spec * scale, n=n)
    y /= max(float(np.std(y)), 1e-8)
    return y


def brown_noise(n: int, rng: np.random.Generator) -> np.ndarray:
    white = rng.standard_normal(n)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n, d=1.0 / SR)
    scale = 1.0 / np.maximum(freqs, 15.0)
    scale[0] = 0.0
    y = np.fft.irfft(spec * scale, n=n)
    y /= max(float(np.std(y)), 1e-8)
    return y


def make_room_tone(spec: dict) -> np.ndarray:
    rng = np.random.default_rng(spec["seed"])
    raw_len = round((LOOP_SECONDS + OVERLAP_SECONDS) * SR)
    channels = []
    for ch in range(2):
        p = pink_noise(raw_len, rng)
        b = brown_noise(raw_len, rng)
        mix = spec["pinkWeight"] * p + spec["brownWeight"] * b
        # Gentle bandpass to eliminate DC rumble & harsh hiss; strictly atonal
        sos = signal.butter(2, [spec["hpHz"], spec["lpHz"]], btype="bandpass", fs=SR, output="sos")
        shaped = signal.sosfilt(sos, mix)
        # Subtle slow air-vent amplitude breath (non-periodic blend, < 0.8 dB)
        t = np.arange(raw_len) / SR
        breath = 1.0 + 0.045 * np.sin(2 * np.pi * t / (LOOP_SECONDS + OVERLAP_SECONDS) + ch * 1.3)
        channels.append(shaped * breath)

    stereo = np.column_stack(channels)
    # Blend very light mid/side crossfeed so headphones feel natural and spacious
    mid = stereo.mean(axis=1)
    side = (stereo[:, 0] - stereo[:, 1]) * 0.5 * spec["width"]
    stereo = np.column_stack([mid + side, mid - side])

    # Seamless 1.8s complementary raised-cosine fold
    overlap = round(OVERLAP_SECONDS * SR)
    period = round(LOOP_SECONDS * SR)
    loop = stereo[:period].copy()
    w = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, overlap))
    loop[:overlap] = stereo[period:period + overlap] * (1.0 - w[:, None]) + stereo[:overlap] * w[:, None]

    # Calibrate loudness precisely to TARGET_LUFS
    lufs = integrated_loudness(loop)
    gain = 10.0 ** ((spec["targetLufs"] - lufs) / 20.0)
    loop *= gain
    return np.clip(loop, -0.95, 0.95)


def encode_aac(path: Path, audio: np.ndarray, title: str, bit_rate: int = 48_000) -> None:
    with av.open(str(path), mode="w", format="ipod", options={"movflags": "+faststart"}) as container:
        container.metadata.update({
            "title": title,
            "artist": "Heluo Digital Museum",
            "album": "Heluo Gallery Room Tone",
            "comment": "CC0 procedural atonal filtered noise ambience.",
        })
        stream = container.add_stream("aac", rate=SR)
        stream.bit_rate = bit_rate
        stream.layout = "stereo"
        stream.codec_context.format = "fltp"
        stream.codec_context.time_base = Fraction(1, SR)
        chunk = 1024 * 8
        for start in range(0, len(audio), chunk):
            vals = np.ascontiguousarray(audio[start:start + chunk].T, dtype=np.float32)
            frame = av.AudioFrame.from_ndarray(vals, format="fltp", layout="stereo")
            frame.sample_rate = SR
            frame.pts = start
            frame.time_base = Fraction(1, SR)
            for pkt in stream.encode(frame):
                container.mux(pkt)
        for pkt in stream.encode(None):
            container.mux(pkt)


def decode_aac(path: Path, expected_samples: int) -> np.ndarray:
    with av.open(str(path)) as container:
        frames = [f.to_ndarray().T.astype(np.float64) for f in container.decode(audio=0)]
    return np.concatenate(frames)[:expected_samples]


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    specs = [
        {
            "id": "hall-air",
            "title": "展廊空气底噪",
            "seed": 202612191,
            "pinkWeight": 0.45,
            "brownWeight": 0.55,
            "hpHz": 70.0,
            "lpHz": 1150.0,
            "width": 0.72,
            "targetLufs": -40.0,
            "description": "开阔石廊的柔和低频空气感，严格无调性。",
        },
        {
            "id": "darkroom-air",
            "title": "青铜暗房空气底噪",
            "seed": 202612192,
            "pinkWeight": 0.25,
            "brownWeight": 0.75,
            "hpHz": 58.0,
            "lpHz": 680.0,
            "width": 0.60,
            "targetLufs": -40.5,
            "description": "深邃安静的暗房底噪，不抢占器物共鸣与低频呼吸。",
        },
        {
            "id": "reading-air",
            "title": "阅览室近场空气底噪",
            "seed": 202612193,
            "pinkWeight": 0.58,
            "brownWeight": 0.42,
            "hpHz": 95.0,
            "lpHz": 1550.0,
            "width": 0.52,
            "targetLufs": -40.0,
            "description": "近场轻柔宣纸与木质静读氛围，无嗡鸣、无音高。",
        },
    ]

    entries = []
    total_bytes = 0
    for spec in specs:
        audio = make_room_tone(spec)
        out_path = OUT_DIR / f"{spec['id']}.m4a"
        encode_aac(out_path, audio, spec["title"], bit_rate=48_000)
        decoded = decode_aac(out_path, len(audio))
        lufs = integrated_loudness(decoded)
        peak_db = float(20.0 * np.log10(max(float(np.max(np.abs(decoded))), 1e-12)))
        corr = float(np.corrcoef(decoded.T)[0, 1])
        size = out_path.stat().st_size
        total_bytes += size
        if not (-42.5 <= lufs <= -37.5):
            raise RuntimeError(f"{spec['id']} loudness out of range: {lufs:.2f} LUFS")
        entries.append({
            "id": spec["id"],
            "title": spec["title"],
            "description": spec["description"],
            "file": out_path.name,
            "url": f"/media/audio/ambience/{out_path.name}",
            "mimeType": "audio/mp4",
            "durationSeconds": LOOP_SECONDS,
            "sampleRate": SR,
            "channels": 2,
            "nominalBitRate": 48_000,
            "integratedLufs": round(lufs, 2),
            "peakDbfs": round(peak_db, 2),
            "monoCorrelation": round(corr, 4),
            "bytes": size,
            "sha256": sha256_file(out_path),
            "loop": {"method": "tail-folded-into-head-raised-cosine", "crossfadeSeconds": OVERLAP_SECONDS},
        })

    if total_bytes > TOTAL_BUDGET_BYTES:
        raise RuntimeError(f"Room tone exceeds {TOTAL_BUDGET_BYTES} B budget: {total_bytes}")

    manifest = {
        "schemaVersion": 1,
        "revision": "room-tone-v1",
        "license": "CC0-1.0",
        "generationMethod": "Deterministic procedural filtered pink/brown noise (SciPy FFT shaping + Butterworth bandpass), strictly atonal.",
        "totalBytes": total_bytes,
        "byteBudget": TOTAL_BUDGET_BYTES,
        "tracks": entries,
    }
    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    credits = f"""# 河洛展厅空气底噪（Room Tone）：来源与制作说明

本目录包含 3 段 `18.0s` 严格无调性的展厅空气底噪循环（`hall-air` / `darkroom-air` / `reading-air`），合计 `{total_bytes:,}` 字节（预算上限 `360,000` 字节）。

## 来源与授权

- **生成方式**：使用 `scripts/audio-assets/build-room-tone.py` 基于确定性伪随机粉红/褐噪经 FFT 频谱整形与巴特沃斯带通滤波生成，再经 `1.8s` 互补余弦折叠实现无缝循环。
- **许可协议**：CC0 1.0 Universal（项目原创程序化声学底噪，不含任何外部录音或受版权保护素材）。
- **编码参数**：44.1 kHz 双声道、48 kbps AAC-LC（`.m4a`，`+faststart`），响度标定 `-40 ± 2 LUFS`。
"""
    (OUT_DIR / "CREDITS.md").write_text(credits, encoding="utf-8")
    print(json.dumps({"totalBytes": total_bytes, "budgetBytes": TOTAL_BUDGET_BYTES, "tracks": entries}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
