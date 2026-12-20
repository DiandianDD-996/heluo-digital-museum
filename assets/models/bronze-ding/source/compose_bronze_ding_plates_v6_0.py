"""Composite Cycles RGBA observation plates onto a seamless museum-catalogue backdrop and export WebP."""
from __future__ import annotations

import hashlib
import json
import os
import time
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = ROOT.parents[2]
PREVIEW_DIR = ROOT / "preview"
VIEWS_DIR = REPO_ROOT / "frontend" / "public" / "media" / "exhibits" / "views"
PLATE_SIZE = (960, 720)
THUMB_SIZE = (240, 180)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def composite_museum_backdrop(fg_rgba_path: Path, out_png_path: Path, is_top: bool) -> None:
    fg = Image.open(fg_rgba_path).convert("RGBA")
    w, h = fg.size
    fg_arr = np.asarray(fg, dtype=np.float32) / 255.0

    # Seamless museum-catalogue darkroom gradient (zero hard horizon line, zero plastic disc!)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = (xx / (w - 1) - 0.5) * 2.0
    ny = (yy / (h - 1) - (0.48 if is_top else 0.44)) * 2.0
    radial = np.sqrt((nx * 0.88) ** 2 + (ny * 1.04) ** 2)
    halo = np.exp(-(radial ** 2) * 1.45)

    # Subtle lower gallery plinth-surface soft sheen (completely seamless, no sharp edge)
    floor_aura = (
        np.exp(-(((yy / h) - 0.82) / 0.22) ** 2)
        * np.exp(-((nx * 0.85) ** 2) * 1.25)
        * (0.0 if is_top else 0.34)
    )

    # Refined museum-catalogue warm charcoal-slate palette matching Heluo Editorial
    edge_col = np.array([22.0, 24.0, 28.0], dtype=np.float32) / 255.0
    halo_col = np.array([54.0, 56.0, 58.0], dtype=np.float32) / 255.0
    floor_col = np.array([62.0, 59.0, 54.0], dtype=np.float32) / 255.0

    bg = edge_col * (1.0 - halo[..., None]) + halo_col * halo[..., None]
    bg = bg * (1.0 - floor_aura[..., None]) + floor_col * floor_aura[..., None]

    # Deterministic micro-dither eliminates 8-bit gradient banding cleanly
    rng = np.random.default_rng(20261220)
    dither = (rng.random((h, w, 1), dtype=np.float32) - 0.5) * (1.2 / 255.0)
    bg = np.clip(bg + dither, 0.0, 1.0)

    alpha = fg_arr[:, :, 3:4]
    rgb = fg_arr[:, :, :3] * alpha + bg * (1.0 - alpha)
    out = np.clip(np.round(rgb * 255.0), 0, 255).astype(np.uint8)
    Image.fromarray(out, mode="RGB").save(out_png_path, format="PNG")


def save_webp_under_budget(png_path: Path, webp_path: Path, size: tuple[int, int], max_bytes: int, start_q: int = 90) -> int:
    im = Image.open(png_path).convert("RGB")
    if im.size != size:
        im = im.resize(size, Image.Resampling.LANCZOS)
    tmp_path = webp_path.with_suffix(".webp.tmp")
    q = start_q
    while q >= 60:
        im.save(tmp_path, format="WEBP", quality=q, method=6)
        sz = tmp_path.stat().st_size
        if sz <= max_bytes:
            for attempt in range(5):
                try:
                    os.replace(tmp_path, webp_path)
                    return sz
                except OSError:
                    if attempt == 4:
                        raise
                    time.sleep(0.15)
        q -= 4
    os.replace(tmp_path, webp_path)
    return webp_path.stat().st_size


def main() -> None:
    VIEWS_DIR.mkdir(parents=True, exist_ok=True)
    total_webp_bytes = 0
    manifest = {}
    for view_name in ("front", "side", "back", "top"):
        raw_rgba = PREVIEW_DIR / f"_tmp_v6_plate_{view_name}_rgba.png"
        final_png = PREVIEW_DIR / f"heluo-bronze-ding-v6.0-plate-{view_name}.png"
        if raw_rgba.exists():
            composite_museum_backdrop(raw_rgba, final_png, is_top=(view_name == "top"))
            raw_rgba.unlink(missing_ok=True)
        elif not final_png.exists():
            raise FileNotFoundError(f"Missing Cycles RGBA or composited PNG for {view_name}")

        plate_webp = VIEWS_DIR / f"bronze-ding-{view_name}.webp"
        thumb_webp = VIEWS_DIR / f"bronze-ding-{view_name}-thumb.webp"
        plate_bytes = save_webp_under_budget(final_png, plate_webp, PLATE_SIZE, 85_000, start_q=90)
        thumb_bytes = save_webp_under_budget(final_png, thumb_webp, THUMB_SIZE, 20_000, start_q=86)
        total_webp_bytes += plate_bytes + thumb_bytes
        manifest[view_name] = {
            "plate": str(plate_webp.relative_to(REPO_ROOT)).replace("\\", "/"),
            "plateBytes": plate_bytes,
            "plateSha256": sha256_file(plate_webp),
            "thumb": str(thumb_webp.relative_to(REPO_ROOT)).replace("\\", "/"),
            "thumbBytes": thumb_bytes,
            "thumbSha256": sha256_file(thumb_webp),
        }
        print(f"PLATE_OK {view_name}: plate={plate_bytes}B thumb={thumb_bytes}B")

    meta_path = PREVIEW_DIR / "heluo-bronze-ding-v6.0-plates-render.json"
    meta_path.write_text(json.dumps({"totalWebpBytes": total_webp_bytes, "views": manifest}, indent=2) + "\n", encoding="utf-8")
    print(f"ALL_V6_PLATES_DONE total_webp_bytes={total_webp_bytes} / 420000")


if __name__ == "__main__":
    main()
