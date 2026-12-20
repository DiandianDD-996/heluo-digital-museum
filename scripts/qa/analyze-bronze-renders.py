"""Objective image metrics for the 10-round Bronze Ding visual self-iteration."""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image


def analyze_image(path: Path) -> dict:
    img = Image.open(path).convert("RGB")
    arr = np.asarray(img, dtype=np.float32) / 255.0
    h, w, _ = arr.shape
    # Center crop covering the bronze ding body (avoiding header/dock chrome)
    y0, y1 = int(h * 0.22), int(h * 0.78)
    x0, x1 = int(w * 0.30), int(w * 0.70)
    roi = arr[y0:y1, x0:x1, :]
    lum = 0.2126 * roi[:, :, 0] + 0.7152 * roi[:, :, 1] + 0.0722 * roi[:, :, 2]

    # Separate vessel foreground roughly from dark/bright uniform backdrop via edge-aware mask
    # For dark shots, vessel is brighter than deep backdrop or has warm bronze chroma;
    # keep full ROI stats plus highlight/gradient stats for consistent cross-round comparison.
    gx = np.abs(np.diff(lum, axis=1))
    gy = np.abs(np.diff(lum, axis=0))
    sobel_mean = float(0.5 * (gx.mean() + gy.mean()))
    sobel_p95 = float(0.5 * (np.percentile(gx, 95) + np.percentile(gy, 95)))
    lap = (
        -4.0 * lum[1:-1, 1:-1]
        + lum[:-2, 1:-1]
        + lum[2:, 1:-1]
        + lum[1:-1, :-2]
        + lum[1:-1, 2:]
    )
    lap_std = float(lap.std())

    p05, p25, p50, p90, p98, p995 = [
        float(np.percentile(lum, q)) for q in (5, 25, 50, 90, 98, 99.5)
    ]
    spec_ratio = float(p98 / max(p50, 0.02))
    highlight_pct = float((lum > 0.55).mean() * 100.0)
    clipped_pct = float((lum > 0.96).mean() * 100.0)
    warmth = float((roi[:, :, 0] - roi[:, :, 2]).mean())
    sat = float((roi.max(axis=2) - roi.min(axis=2)).mean())

    return {
        "file": path.name,
        "sobelMean": round(sobel_mean * 1000, 2),
        "sobelP95": round(sobel_p95 * 1000, 2),
        "lapStd": round(lap_std * 1000, 2),
        "lumP05": round(p05, 4),
        "lumP50": round(p50, 4),
        "lumP90": round(p90, 4),
        "lumP98": round(p98, 4),
        "lumP995": round(p995, 4),
        "specContrast": round(spec_ratio, 2),
        "highlightPct": round(highlight_pct, 2),
        "clippedPct": round(clipped_pct, 3),
        "warmthRB": round(warmth, 4),
        "meanSat": round(sat, 4),
    }


def main():
    round_dir = Path(sys.argv[1])
    out = {}
    for png in sorted(round_dir.glob("*.png")):
        out[png.name] = analyze_image(png)
    out_path = round_dir / "visual-metrics.json"
    out_path.write_text(json.dumps(out, indent=2), encoding="utf-8")
    for name, m in out.items():
        print(
            f"{name:30s} sharp={m['sobelMean']:5.2f} lap={m['lapStd']:5.2f} "
            f"p50={m['lumP50']:.3f} p98={m['lumP98']:.3f} spec={m['specContrast']:4.2f}x "
            f"hi={m['highlightPct']:5.2f}% clip={m['clippedPct']:.2f}%"
        )


if __name__ == "__main__":
    main()
