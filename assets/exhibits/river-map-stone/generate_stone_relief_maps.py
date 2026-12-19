"""Generate tangent-space normal and relief/AO maps for the River Map Stone exhibit.

Reads frontend/public/media/editorial/explore-river-map-stone-user-v2.webp (900x347 RGBA),
separates chromatic stains in CIE Lab space, extracts clean incised groove depth via
edge-preserving bilateral filtering + multi-scale black-hat morphology, and outputs:
  - frontend/public/media/exhibits/stone/river-map-stone-normal.webp (900x347 RGB)
  - frontend/public/media/exhibits/stone/river-map-stone-relief-ao.webp (900x347 RGBA)
    channels: R = height, G = AO, B = valley/incised groove mask, A = stone edge mask
  - frontend/public/media/exhibits/stone/manifest.json

Also writes side-by-side Gate S-4 comparison images (legacy luminance Sobel vs baked maps)
into artifacts/gate-s4-stone-compare/.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage


REPO_ROOT = Path(__file__).resolve().parents[3]
SRC_PATH = REPO_ROOT / "frontend/public/media/editorial/explore-river-map-stone-user-v2.webp"
OUT_DIR = REPO_ROOT / "frontend/public/media/exhibits/stone"
ARTIFACTS_DIR = REPO_ROOT / "artifacts/gate-s4-stone-compare"
TOTAL_BUDGET_BYTES = 650_000


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def normalize01(arr: np.ndarray, low_pct: float = 1.0, high_pct: float = 99.0) -> np.ndarray:
    lo = float(np.percentile(arr, low_pct))
    hi = float(np.percentile(arr, high_pct))
    if hi - lo < 1e-6:
        return np.zeros_like(arr, dtype=np.float32)
    return np.clip((arr - lo) / (hi - lo), 0.0, 1.0).astype(np.float32)


def compute_horizon_ao(height: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Fast multi-radius directional horizon ambient occlusion."""
    h, w = height.shape
    ao = np.zeros((h, w), dtype=np.float32)
    directions = [
        (1, 0), (-1, 0), (0, 1), (0, -1),
        (1, 1), (-1, 1), (1, -1), (-1, -1),
    ]
    radii = [2, 5, 10, 18]
    height_scale = 26.0
    total_w = 0.0

    for r in radii:
        weight = 1.0 / (0.65 + 0.35 * r)
        occ_sum = np.zeros((h, w), dtype=np.float32)
        for dx, dy in directions:
            shift_y = int(round(dy * r))
            shift_x = int(round(dx * r))
            dist = float(np.hypot(shift_x, shift_y))
            shifted = ndimage.shift(height, shift=(-shift_y, -shift_x), order=1, mode="nearest")
            delta = (shifted - height) * height_scale
            angle = np.arctan2(np.maximum(delta, 0.0), dist)
            occ_sum += angle / (np.pi * 0.5)
        ao += (occ_sum / len(directions)) * weight
        total_w += weight

    ao = np.clip(1.0 - (ao / max(total_w, 1e-6)) * 1.45, 0.14, 1.0)
    # Soften AO outside the stone silhouette so alpha fringe stays neutral
    return np.where(mask > 0.02, ao, 1.0).astype(np.float32)


def render_raking_preview(albedo_rgb: np.ndarray, normal: np.ndarray, height: np.ndarray, ao: np.ndarray, valley: np.ndarray, alpha: np.ndarray, azimuth_deg: float = 28.0, elevation_deg: float = 12.0, rubbing: bool = False) -> np.ndarray:
    az = np.deg2rad(azimuth_deg)
    el = np.deg2rad(elevation_deg)
    lx = np.cos(el) * np.cos(az)
    ly = np.cos(el) * np.sin(az)
    lz = np.sin(el)
    light_dir = np.array([lx, ly, lz], dtype=np.float32)
    light_dir /= np.linalg.norm(light_dir)

    if rubbing:
        # Traditional ink-rubbing visualization: dark xuan paper ink on untouched face, crisp white carved grooves
        paper = np.array([232.0, 224.0, 206.0], dtype=np.float32) / 255.0
        ink = np.array([24.0, 23.0, 22.0], dtype=np.float32) / 255.0
        groove_strength = np.clip(valley * 1.25 + (1.0 - ao) * 0.45, 0.0, 1.0)[..., None]
        rgb = ink * (1.0 - groove_strength) + paper * groove_strength
    else:
        ndotl = np.clip(
            normal[..., 0] * light_dir[0] + normal[..., 1] * light_dir[1] + normal[..., 2] * light_dir[2],
            0.0,
            1.0,
        )
        # 6-tap grazing self-shadow from height field
        shadow = np.ones_like(height, dtype=np.float32)
        for step in (2, 5, 9, 14):
            sx = -lx * step
            sy = -ly * step
            sampled = ndimage.shift(height, shift=(sy, sx), order=1, mode="nearest")
            expected = height + np.tan(el) * step * 0.065
            shadow *= np.where(sampled > expected + 0.025, 0.84, 1.0)
        view_dir = np.array([0.0, 0.0, 1.0], dtype=np.float32)
        half_v = light_dir + view_dir
        half_v /= np.linalg.norm(half_v)
        spec = np.power(np.clip(
            normal[..., 0] * half_v[0] + normal[..., 1] * half_v[1] + normal[..., 2] * half_v[2],
            0.0,
            1.0,
        ), 28.0) * 0.14
        lit = albedo_rgb * (0.20 + 0.95 * ndotl * shadow)[..., None] * (0.45 + 0.55 * ao)[..., None] + spec[..., None] * np.array([1.0, 0.93, 0.80], dtype=np.float32)
        rgb = np.clip(lit, 0.0, 1.0)

    bg = np.array([0.06, 0.06, 0.065], dtype=np.float32)
    out = rgb * alpha[..., None] + bg * (1.0 - alpha[..., None])
    return np.clip(out * 255.0, 0, 255).astype(np.uint8)


def save_best_webp(img: Image.Image, path: Path, budget_hint: int) -> dict:
    # Try lossless first (best for tangent-space normal precision), fallback to high-quality near-lossless
    img.save(path, format="WEBP", lossless=True, method=6)
    mode = "lossless"
    if path.stat().st_size > budget_hint:
        for q in (96, 94, 92, 90, 88):
            img.save(path, format="WEBP", quality=q, method=6, exact=True)
            mode = f"near-lossless-q{q}"
            if path.stat().st_size <= budget_hint:
                break
    return {"mode": mode, "bytes": path.stat().st_size, "sha256": sha256_file(path)}


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

    im = Image.open(SRC_PATH).convert("RGBA")
    w, h = im.size
    if (w, h) != (900, 347):
        raise RuntimeError(f"Expected 900x347 stone image, got {w}x{h}")
    rgba = np.asarray(im, dtype=np.uint8)
    rgb = rgba[..., :3]
    alpha_u8 = rgba[..., 3]
    alpha = alpha_u8.astype(np.float32) / 255.0

    # Smooth eroded edge mask to prevent silhouette border halos in normals
    solid_mask = (alpha > 0.35).astype(np.uint8)
    eroded = cv2.erode(solid_mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)), iterations=1)
    edge_weight = cv2.GaussianBlur(eroded.astype(np.float32), (5, 5), 1.2)

    # Convert to CIE Lab to isolate luminance structure from warm/cool mineral stains
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    L = lab[..., 0]
    a_ch = lab[..., 1] - 128.0
    b_ch = lab[..., 2] - 128.0
    chroma = np.sqrt(a_ch * a_ch + b_ch * b_ch)

    # Suppress chromatic blotches: high-chroma stains pull down apparent L in photography
    median_chroma = float(np.median(chroma[solid_mask > 0]))
    stain_excess = np.maximum(chroma - median_chroma * 1.15, 0.0)
    stain_weight = np.clip(stain_excess / 18.0, 0.0, 1.0)
    L_clean = L + stain_weight * 8.5 * np.where(a_ch > 0, 1.0, 0.45)

    # Fill exterior background with interior median luminance before filtering to stop seam rings
    fill_val = float(np.median(L_clean[solid_mask > 0]))
    L_filled = np.where(solid_mask > 0, L_clean, fill_val).astype(np.float32)

    # Edge-preserving bilateral filter suppresses fine grain speckle while keeping carved grooves crisp
    L_smooth = cv2.bilateralFilter(L_filled, d=7, sigmaColor=16.0, sigmaSpace=5.0)
    # Remove very low-frequency lighting gradient across the photographed slab
    broad_bg = cv2.GaussianBlur(L_smooth, (0, 0), sigmaX=24.0, sigmaY=24.0)
    L_detrended = L_smooth - broad_bg

    # Multi-scale morphological black-hat isolates dark incised grooves & dots
    u8_detrend = np.clip((L_detrended + 60.0) * (255.0 / 120.0), 0, 255).astype(np.uint8)
    bh_fine = cv2.morphologyEx(u8_detrend, cv2.MORPH_BLACKHAT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))).astype(np.float32)
    bh_mid = cv2.morphologyEx(u8_detrend, cv2.MORPH_BLACKHAT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11))).astype(np.float32)
    bh_wide = cv2.morphologyEx(u8_detrend, cv2.MORPH_BLACKHAT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (19, 19))).astype(np.float32)
    groove_raw = bh_fine * 0.48 + bh_mid * 0.36 + bh_wide * 0.16

    # Attenuate stain-dominated false valleys and exterior rim
    groove_suppressed = groove_raw * (1.0 - 0.55 * stain_weight) * edge_weight
    valley = normalize01(groove_suppressed, low_pct=45.0, high_pct=99.2)
    # Soft S-curve concentrates valley mask on real carved lines/dots
    valley = np.clip((valley - 0.14) / 0.86, 0.0, 1.0)
    valley = (valley * valley * (3.0 - 2.0 * valley)).astype(np.float32)

    # Combine broad natural stone relief with crisp carved grooves into height field H ∈ [0, 1]
    macro_relief = normalize01(cv2.GaussianBlur(L_detrended, (0, 0), 3.2), low_pct=2.0, high_pct=98.0)
    fine_grain = normalize01(L_smooth - cv2.GaussianBlur(L_smooth, (0, 0), 1.4), low_pct=4.0, high_pct=96.0)
    height = (0.72 * (1.0 - valley) + 0.18 * macro_relief + 0.10 * fine_grain) * edge_weight + 0.72 * (1.0 - edge_weight)
    height = np.clip(height, 0.0, 1.0).astype(np.float32)
    # Tiny Gaussian polish reduces 8-bit quantization stair-stepping on normal slopes
    height_for_normal = cv2.GaussianBlur(height, (3, 3), 0.75)

    # Tangent-space normal map (OpenGL +Y up convention matching RakingLightViewer WebGL)
    gx = cv2.Sobel(height_for_normal, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(height_for_normal, cv2.CV_32F, 0, 1, ksize=3)
    strength = 2.65
    nx = -gx * strength * edge_weight
    ny = gy * strength * edge_weight  # flip image-Y down to GL tangent +Y up
    nz = np.ones_like(nx)
    inv_len = 1.0 / np.maximum(np.sqrt(nx * nx + ny * ny + nz * nz), 1e-6)
    nx *= inv_len
    ny *= inv_len
    nz *= inv_len
    normal = np.stack([nx, ny, nz], axis=-1)

    normal_u8 = np.clip(np.round((normal * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    ao = compute_horizon_ao(height_for_normal, edge_weight)
    relief_ao_u8 = np.stack([
        np.clip(np.round(height * 255.0), 0, 255).astype(np.uint8),
        np.clip(np.round(ao * 255.0), 0, 255).astype(np.uint8),
        np.clip(np.round(valley * 255.0), 0, 255).astype(np.uint8),
        alpha_u8,
    ], axis=-1)

    normal_path = OUT_DIR / "river-map-stone-normal.webp"
    relief_path = OUT_DIR / "river-map-stone-relief-ao.webp"
    normal_info = save_best_webp(Image.fromarray(normal_u8, mode="RGB"), normal_path, 360_000)
    relief_info = save_best_webp(Image.fromarray(relief_ao_u8, mode="RGBA"), relief_path, 280_000)

    total_bytes = normal_info["bytes"] + relief_info["bytes"]
    if total_bytes > TOTAL_BUDGET_BYTES:
        raise RuntimeError(f"Stone maps exceed {TOTAL_BUDGET_BYTES} B budget: {total_bytes}")

    # Build manifest.json
    manifest = {
        "schemaVersion": 1,
        "revision": "river-map-stone-relief-v1",
        "sourceImage": "frontend/public/media/editorial/explore-river-map-stone-user-v2.webp",
        "sourceImageSha256": sha256_file(SRC_PATH),
        "dimensions": {"width": w, "height": h},
        "totalBytes": total_bytes,
        "byteBudget": TOTAL_BUDGET_BYTES,
        "normalConvention": "tangent-space-opengl-y-up",
        "channels": {
            "normal": {"R": "Nx*0.5+0.5", "G": "Ny*0.5+0.5", "B": "Nz*0.5+0.5"},
            "reliefAo": {"R": "Height", "G": "HorizonAO", "B": "ValleyMask", "A": "StoneEdgeMask"},
        },
        "files": [
            {
                "id": "normal",
                "file": normal_path.name,
                "url": "/media/exhibits/stone/river-map-stone-normal.webp",
                "width": w,
                "height": h,
                "mode": "RGB",
                "encoding": normal_info["mode"],
                "bytes": normal_info["bytes"],
                "sha256": normal_info["sha256"],
            },
            {
                "id": "relief-ao",
                "file": relief_path.name,
                "url": "/media/exhibits/stone/river-map-stone-relief-ao.webp",
                "width": w,
                "height": h,
                "mode": "RGBA",
                "encoding": relief_info["mode"],
                "bytes": relief_info["bytes"],
                "sha256": relief_info["sha256"],
            },
        ],
        "editorialBoundary": "Derived procedural normal/relief/AO maps from the project's original conceptual river-map stone illustration; not a photogrammetry scan of an excavated archaeological artifact.",
    }
    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Build Gate S-4 comparison panels (legacy naive luminance Sobel vs baked maps)
    albedo_f = rgb.astype(np.float32) / 255.0
    lum = (0.299 * albedo_f[..., 0] + 0.587 * albedo_f[..., 1] + 0.114 * albedo_f[..., 2]).astype(np.float32)
    lgx = cv2.Sobel(lum, cv2.CV_32F, 1, 0, ksize=3)
    lgy = cv2.Sobel(lum, cv2.CV_32F, 0, 1, ksize=3)
    lnx, lny, lnz = -lgx * 3.0, lgy * 3.0, np.ones_like(lum)
    llen = 1.0 / np.maximum(np.sqrt(lnx * lnx + lny * lny + lnz * lnz), 1e-6)
    legacy_normal = np.stack([lnx * llen, lny * llen, lnz * llen], axis=-1)
    legacy_valley = np.clip((cv2.GaussianBlur(lum, (0, 0), 2.5) - lum) * 7.5, 0.0, 1.0)
    legacy_ao = np.clip(1.0 - legacy_valley * 0.55, 0.25, 1.0)

    old_rake = render_raking_preview(albedo_f, legacy_normal, lum, legacy_ao, legacy_valley, alpha, 28.0, 12.0, rubbing=False)
    new_rake = render_raking_preview(albedo_f, normal, height, ao, valley, alpha, 28.0, 12.0, rubbing=False)
    old_rub = render_raking_preview(albedo_f, legacy_normal, lum, legacy_ao, legacy_valley, alpha, 28.0, 12.0, rubbing=True)
    new_rub = render_raking_preview(albedo_f, normal, height, ao, valley, alpha, 28.0, 12.0, rubbing=True)

    # Stacked comparison (top: legacy Sobel, bottom: baked Lab/bilateral normal+AO)
    pad = np.full((12, w, 3), 24, dtype=np.uint8)
    Image.fromarray(np.vstack([old_rake, pad, new_rake])).save(ARTIFACTS_DIR / "compare-raking-12deg.png")
    Image.fromarray(np.vstack([old_rub, pad, new_rub])).save(ARTIFACTS_DIR / "compare-ink-rubbing.png")
    # 2.4x loupe crop centered on stone carving
    cx, cy = w // 2, h // 2
    cw, ch = 220, 160
    x0, y0 = cx - cw // 2, cy - ch // 2
    crop_old = cv2.resize(old_rake[y0:y0 + ch, x0:x0 + cw], (528, 384), interpolation=cv2.INTER_CUBIC)
    crop_new = cv2.resize(new_rake[y0:y0 + ch, x0:x0 + cw], (528, 384), interpolation=cv2.INTER_CUBIC)
    vpad = np.full((384, 12, 3), 24, dtype=np.uint8)
    Image.fromarray(np.hstack([crop_old, vpad, crop_new])).save(ARTIFACTS_DIR / "compare-loupe-2.4x.png")
    Image.fromarray(normal_u8).save(ARTIFACTS_DIR / "debug-normal.png")
    Image.fromarray(np.clip(ao * 255.0, 0, 255).astype(np.uint8)).save(ARTIFACTS_DIR / "debug-ao.png")
    Image.fromarray(np.clip(valley * 255.0, 0, 255).astype(np.uint8)).save(ARTIFACTS_DIR / "debug-valley.png")

    print(json.dumps({
        "dimensions": [w, h],
        "normalBytes": normal_info["bytes"],
        "normalEncoding": normal_info["mode"],
        "reliefAoBytes": relief_info["bytes"],
        "reliefAoEncoding": relief_info["mode"],
        "totalBytes": total_bytes,
        "budgetBytes": TOTAL_BUDGET_BYTES,
        "gateS4Artifacts": str(ARTIFACTS_DIR),
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
