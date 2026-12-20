"""Extract & synthesize physically-based 2K textures for Heluo Bronze Ding v6.0.

Reads the read-only Cleveland Museum of Art 1962.281 CC0 GLB source textures
(diffuse, specularGlossiness, normal) plus optional Cycles-baked geometry AO &
curvature maps, and outputs crisp Lanczos-upsampled 2048x2048 PBR maps into
assets/models/bronze-ding/source/textures/v6.0/.
"""
import argparse
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "source"
THIRD_PARTY = SRC / "third-party" / "cleveland-1962.281" / "1962.281_tripod_ding.glb"
TEX_DIR = SRC / "textures" / "v6.0"
TEX_DIR.mkdir(parents=True, exist_ok=True)


def extract_cc0_source_maps(size: int = 2048) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Extract and Lanczos-upsample the original CC0 scan textures without nearest-neighbor blocks."""
    with open(THIRD_PARTY, "rb") as f:
        f.read(12)
        clen, _ = struct.unpack("<II", f.read(8))
        gltf = json.loads(f.read(clen))
        blen, _ = struct.unpack("<II", f.read(8))
        bin_data = f.read(blen)

    def load_img(index: int, mode: str) -> Image.Image:
        bv = gltf["bufferViews"][gltf["images"][index]["bufferView"]]
        raw = bin_data[bv.get("byteOffset", 0) : bv.get("byteOffset", 0) + bv["byteLength"]]
        im = Image.open(io.BytesIO(raw)).convert(mode)
        if im.size != (size, size):
            im = im.resize((size, size), Image.Resampling.LANCZOS)
        return im

    diff_im = load_img(0, "RGB")
    specgloss_im = load_img(1, "RGBA")
    norm_im = load_img(2, "RGB")

    # Apply subtle edge-preserving anti-block filter to JPEG compression artifacts from the 1K scan
    diff_im = diff_im.filter(ImageFilter.UnsharpMask(radius=1.1, percent=45, threshold=2))

    diff = np.asarray(diff_im, dtype=np.float32) / 255.0
    specgloss = np.asarray(specgloss_im, dtype=np.float32) / 255.0
    spec_rgb = specgloss[:, :, :3]
    gloss = specgloss[:, :, 3]
    norm = np.asarray(norm_im, dtype=np.float32) / 255.0
    return diff, spec_rgb, gloss, norm


def save_rgb(path: Path, arr: np.ndarray) -> None:
    u8 = np.clip(np.round(arr * 255.0), 0, 255).astype(np.uint8)
    Image.fromarray(u8, mode="RGB").save(path, format="PNG")


def build_stage_r1(size: int = 2048) -> None:
    """R1: Eliminate nearest-neighbor block mosaic with clean Lanczos 2K maps while keeping neutral bronze baseline."""
    diff, spec_rgb, gloss, norm = extract_cc0_source_maps(size)

    # Preserve authentic aged bronze palette without v5.4's blocky np.repeat artifacts
    lum = diff @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    olive = lum[..., None] * np.array([0.74, 0.69, 0.56], dtype=np.float32)
    base = np.clip(diff * 0.45 + olive * 0.55, 0.0, 1.0)
    # Mildly lift conductor F0 out of muddy dark levels as R1 baseline step
    base = np.clip(base * np.array([0.92, 0.86, 0.72], dtype=np.float32), 0.0, 1.0)

    # Initial clean roughness/metallic derived smoothly from original scan glossiness
    spec_lum = spec_rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    gloss_signal = np.clip(0.55 * gloss + 0.45 * spec_lum, 0.0, 1.0)
    rough = np.clip(0.56 - 0.16 * gloss_signal, 0.34, 0.66)
    metal = np.clip(0.82 + 0.10 * gloss_signal, 0.74, 0.94)
    ao = np.clip(0.84 + 0.16 * lum, 0.72, 1.0)

    # Renormalize upsampled tangent-space normal cleanly
    nx = norm[:, :, 0] * 2.0 - 1.0
    ny = norm[:, :, 1] * 2.0 - 1.0
    nz = np.maximum(norm[:, :, 2] * 2.0 - 1.0, 0.05)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    norm_clean = np.stack([(nx * inv_len) * 0.5 + 0.5, (ny * inv_len) * 0.5 + 0.5, (nz * inv_len) * 0.5 + 0.5], axis=-1)

    orm = np.stack([ao, rough, metal], axis=-1)
    save_rgb(TEX_DIR / "v6_bronze_basecolor.png", base)
    save_rgb(TEX_DIR / "v6_bronze_normal.png", norm_clean)
    save_rgb(TEX_DIR / "v6_bronze_orm.png", orm)
    print(f"R1 textures written to {TEX_DIR}")
    print(f"  base mean={base.mean(axis=(0,1)).round(3)} rough=[{rough.min():.3f},{rough.mean():.3f},{rough.max():.3f}] metal=[{metal.min():.3f},{metal.mean():.3f},{metal.max():.3f}]")


def load_gray(path: Path, size: int) -> np.ndarray:
    im = Image.open(path).convert("L")
    if im.size != (size, size):
        im = im.resize((size, size), Image.Resampling.LANCZOS)
    return np.asarray(im, dtype=np.float32) / 255.0


def build_stage_r2(size: int = 2048) -> None:
    """R2: Integrate genuine Cycles-baked 3D AO, micro-cavity & pointiness ridge masks."""
    diff, spec_rgb, gloss, norm = extract_cc0_source_maps(size)
    baked_ao = load_gray(TEX_DIR / "v6_baked_ao.png", size)
    baked_cavity = load_gray(TEX_DIR / "v6_baked_cavity.png", size)
    baked_point = load_gray(TEX_DIR / "v6_baked_pointiness.png", size)

    # Combine macro AO + fine micro-cavity into realistic deep crevice occlusion
    ao = np.clip(0.55 * baked_ao + 0.45 * np.power(baked_cavity, 1.25), 0.14, 1.0)
    crevice_mask = np.clip((0.86 - baked_cavity) * 2.4, 0.0, 1.0)
    ridge_mask = np.clip((baked_point - 0.52) * 3.2, 0.0, 1.0)

    lum = diff @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    olive = lum[..., None] * np.array([0.78, 0.72, 0.58], dtype=np.float32)
    base = np.clip(diff * 0.42 + olive * 0.58, 0.0, 1.0)
    base *= np.array([0.96, 0.89, 0.74], dtype=np.float32)
    # Deepen incised taotie grooves with subtle oxidized dark bronze-patina tint
    patina_dark = np.array([0.11, 0.16, 0.13], dtype=np.float32)
    base = base * (1.0 - crevice_mask[..., None] * 0.45) + patina_dark * (crevice_mask[..., None] * 0.45)
    # Subtly warm up geometric convex ridges
    warm_ridge = np.array([0.62, 0.49, 0.30], dtype=np.float32)
    base = np.clip(base * (1.0 - ridge_mask[..., None] * 0.24) + warm_ridge * (ridge_mask[..., None] * 0.24), 0.0, 1.0)

    spec_lum = spec_rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    gloss_signal = np.clip(0.55 * gloss + 0.45 * spec_lum, 0.0, 1.0)
    # Initial curvature-guided roughness separation: ridges smoother, cavities rougher
    rough = np.clip(0.46 - 0.14 * ridge_mask - 0.08 * gloss_signal + 0.28 * crevice_mask, 0.24, 0.82)
    metal = np.clip(0.88 + 0.07 * ridge_mask - 0.42 * crevice_mask, 0.32, 0.96)

    nx = norm[:, :, 0] * 2.0 - 1.0
    ny = norm[:, :, 1] * 2.0 - 1.0
    nz = np.maximum(norm[:, :, 2] * 2.0 - 1.0, 0.05)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    norm_clean = np.stack([(nx * inv_len) * 0.5 + 0.5, (ny * inv_len) * 0.5 + 0.5, (nz * inv_len) * 0.5 + 0.5], axis=-1)

    orm = np.stack([ao, rough, metal], axis=-1)
    save_rgb(TEX_DIR / "v6_bronze_basecolor.png", base)
    save_rgb(TEX_DIR / "v6_bronze_normal.png", norm_clean)
    save_rgb(TEX_DIR / "v6_bronze_orm.png", orm)
    print(f"R2 textures written to {TEX_DIR}")
    print(f"  AO=[{ao.min():.3f},{ao.mean():.3f},{ao.max():.3f}] rough=[{rough.min():.3f},{rough.mean():.3f},{rough.max():.3f}] metal=[{metal.min():.3f},{metal.mean():.3f},{metal.max():.3f}]")


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    """Standard GLSL-compatible smoothstep supporting both ascending and descending edges."""
    if abs(edge1 - edge0) < 1e-6:
        return (x >= edge1).astype(np.float32)
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def build_stage_r3(size: int = 2048) -> None:
    """R3: Physically-based dual-phase Shang/Zhou aged bronze PBR (high-conductor ridges vs matte oxidized crevices)."""
    diff, spec_rgb, gloss, norm = extract_cc0_source_maps(size)
    baked_ao = load_gray(TEX_DIR / "v6_baked_ao.png", size)
    baked_cavity = load_gray(TEX_DIR / "v6_baked_cavity.png", size)
    baked_point = load_gray(TEX_DIR / "v6_baked_pointiness.png", size)

    # Extract authentic scan cues: luminance variation, natural greenish patina pockets, and scanned specular gloss
    lum = diff @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    spec_lum = spec_rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    gloss_cue = np.clip(0.55 * gloss + 0.45 * spec_lum, 0.0, 1.0)
    # Detect natural oxidized green-cyan tint already present in the museum scan
    scan_greenness = np.clip((diff[:, :, 1] - diff[:, :, 0] * 0.96) * 6.5, 0.0, 1.0)

    # Geometric phase masks driven by genuine 3D Cycles bake
    deep_crevice = smoothstep(0.76, 0.30, baked_cavity)
    mid_recess = smoothstep(0.90, 0.52, baked_cavity)
    convex_ridge = smoothstep(0.51, 0.72, baked_point) * smoothstep(0.45, 0.85, baked_cavity)
    broad_highlight_zone = smoothstep(0.49, 0.62, baked_point) * smoothstep(0.60, 0.90, baked_ao)

    # Combine geometric crevices with scanned patina pockets -> dielectric patina mask [0, 1]
    patina_mask = np.clip(deep_crevice * 0.78 + mid_recess * scan_greenness * 0.65 + scan_greenness * 0.22, 0.0, 1.0)
    # Keep exposed convex ridges strictly clean burnished metal
    patina_mask = np.clip(patina_mask * (1.0 - convex_ridge * 0.88), 0.0, 1.0)

    # Fine deterministic micro-variation from scan luminance (prevents synthetic CGI uniformity)
    scan_detail = np.clip(0.72 + (lum - np.median(lum)) * 1.15, 0.46, 1.24)

    # Phase A: True bronze conductor F0 (sRGB) — rich deep dark-bronze body + warm burnished antique-gold ridges
    # High metallic surfaces derive reflection brightness directly from BaseColor; avoid muddy <0.25 body F0!
    dark_antique_bronze = np.array([0.40, 0.33, 0.22], dtype=np.float32)
    satin_bronze_body = np.array([0.55, 0.45, 0.30], dtype=np.float32)
    burnished_ridge_bronze = np.array([0.80, 0.67, 0.45], dtype=np.float32)

    body_mix = np.clip(0.35 + 0.45 * broad_highlight_zone + 0.25 * gloss_cue, 0.0, 1.0)[..., None]
    conductor_f0 = dark_antique_bronze * (1.0 - body_mix) + satin_bronze_body * body_mix
    conductor_f0 = conductor_f0 * scan_detail[..., None]
    # Add natural scan chroma subtly (18%) so organic surface mottling survives
    conductor_f0 = conductor_f0 * 0.84 + (diff * np.array([0.95, 0.84, 0.62], dtype=np.float32)) * 0.16
    # Burnished convex relief ridges, flanges, ear edges & rim
    ridge_w = (convex_ridge * 0.72)[..., None]
    conductor_f0 = conductor_f0 * (1.0 - ridge_w) + (burnished_ridge_bronze * np.clip(0.88 + 0.18 * gloss_cue, 0.8, 1.1)[..., None]) * ridge_w

    # Phase B: Dielectric oxidized patina & deep incised groove sediment
    deep_groove_charcoal = np.array([0.09, 0.11, 0.09], dtype=np.float32)
    muted_malachite = np.array([0.24, 0.36, 0.28], dtype=np.float32)
    patina_tint_mix = np.clip(0.28 + 0.55 * scan_greenness + 0.22 * (1.0 - deep_crevice), 0.0, 1.0)[..., None]
    patina_color = deep_groove_charcoal * (1.0 - patina_tint_mix) + muted_malachite * patina_tint_mix

    base = np.clip(
        conductor_f0 * (1.0 - patina_mask[..., None]) + patina_color * patina_mask[..., None],
        0.02,
        0.96,
    )

    # Dual-phase Metallic: pure metal (0.93-0.99) on body/ridges vs true dielectric (0.08-0.28) in corroded recesses
    metal_clean = np.clip(0.93 + 0.055 * convex_ridge + 0.02 * gloss_cue - 0.04 * (1.0 - baked_ao), 0.86, 0.99)
    metal_patina = np.clip(0.18 - 0.10 * deep_crevice, 0.06, 0.26)
    metal = np.clip(metal_clean * (1.0 - patina_mask) + metal_patina * patina_mask, 0.06, 0.99)

    # Dual-phase Roughness: crisp burnished specular ridges (0.15-0.25), satin aged bronze (0.26-0.38), matte patina (0.72-0.88)
    rough_clean = np.clip(
        0.34 - 0.15 * convex_ridge - 0.06 * gloss_cue + 0.08 * (1.0 - scan_detail),
        0.15,
        0.44,
    )
    rough_patina = np.clip(0.74 + 0.14 * deep_crevice, 0.68, 0.90)
    rough = np.clip(rough_clean * (1.0 - patina_mask) + rough_patina * patina_mask, 0.15, 0.90)

    # Sculpted 3D AO (deepens incised patterns without crushing broad forms)
    ao = np.clip(0.52 * baked_ao + 0.48 * np.power(baked_cavity, 1.35), 0.16, 1.0)

    nx = norm[:, :, 0] * 2.0 - 1.0
    ny = norm[:, :, 1] * 2.0 - 1.0
    nz = np.maximum(norm[:, :, 2] * 2.0 - 1.0, 0.05)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    norm_clean = np.stack([(nx * inv_len) * 0.5 + 0.5, (ny * inv_len) * 0.5 + 0.5, (nz * inv_len) * 0.5 + 0.5], axis=-1)

    orm = np.stack([ao, rough, metal], axis=-1)
    save_rgb(TEX_DIR / "v6_bronze_basecolor.png", base)
    save_rgb(TEX_DIR / "v6_bronze_normal.png", norm_clean)
    save_rgb(TEX_DIR / "v6_bronze_orm.png", orm)
    print(f"R3 textures written to {TEX_DIR}")
    print(
        f"  base mean={base.mean(axis=(0,1)).round(3)} p90={np.percentile(base,90,axis=(0,1)).round(3)}\n"
        f"  AO=[{ao.min():.3f},{ao.mean():.3f},{ao.max():.3f}] "
        f"rough=[p10={np.percentile(rough,10):.3f},mean={rough.mean():.3f},p90={np.percentile(rough,90):.3f}] "
        f"metal=[p10={np.percentile(metal,10):.3f},mean={metal.mean():.3f},p90={np.percentile(metal,90):.3f}]"
    )


from scipy.ndimage import gaussian_filter, sobel


def rnm_blend(n1: np.ndarray, n2: np.ndarray) -> np.ndarray:
    """Reoriented Normal Mapping blend of two unit tangent-space normals in [-1, 1]."""
    t = n1.copy()
    t[:, :, 2] += 1.0
    u = n2.copy()
    u[:, :, 0] *= -1.0
    u[:, :, 1] *= -1.0
    dot = np.sum(t * u, axis=-1, keepdims=True)
    denom = np.maximum(t[:, :, 2:3], 1e-4)
    out = t * (dot / denom) - u
    length = np.maximum(np.linalg.norm(out, axis=-1, keepdims=True), 1e-5)
    return out / length


def height_to_normal(height: np.ndarray, strength: float) -> np.ndarray:
    """Convert scalar height field to unit tangent-space normal in [-1, 1]."""
    dx = sobel(height, axis=1) * strength
    dy = sobel(height, axis=0) * strength
    nx = -dx
    ny = dy  # glTF/OpenGL +Y up normal convention
    nz = np.ones_like(height)
    n = np.stack([nx, ny, nz], axis=-1)
    n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-5)
    return n


def deterministic_fbm(size: int, seed: int) -> np.ndarray:
    """Deterministic multi-octave cast-bronze micro-grain noise in [0, 1]."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((size, size), dtype=np.float32)
    weights = [(0.55, 0.9), (0.30, 2.2), (0.15, 5.0)]
    for w, sigma in weights:
        raw = rng.standard_normal((size, size)).astype(np.float32)
        acc += w * gaussian_filter(raw, sigma=sigma)
    acc = (acc - acc.mean()) / max(acc.std(), 1e-5)
    return np.clip(0.5 + acc * 0.18, 0.0, 1.0)


def build_stage_r4(size: int = 2048) -> None:
    """R4: Calibrated 82% true conductor antique bronze + multi-frequency RNM micro-relief & cast-grain normal map."""
    diff, spec_rgb, gloss, norm = extract_cc0_source_maps(size)
    baked_ao = load_gray(TEX_DIR / "v6_baked_ao.png", size)
    baked_cavity = load_gray(TEX_DIR / "v6_baked_cavity.png", size)
    baked_point = load_gray(TEX_DIR / "v6_baked_pointiness.png", size)

    # Compute exact percentiles on valid UV pixels (where baked_ao > 0.01) so masks never over-flood the body
    valid = baked_ao > 0.01
    cav_p12, cav_p28, cav_p55 = np.percentile(baked_cavity[valid], [12, 28, 55])
    pt_p55, pt_p88 = np.percentile(baked_point[valid], [55, 88])
    print(f"  [R4 percentiles] cav p12={cav_p12:.3f} p28={cav_p28:.3f} p55={cav_p55:.3f} | pt p55={pt_p55:.3f} p88={pt_p88:.3f}")

    lum = diff @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    spec_lum = spec_rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    gloss_cue = np.clip(0.55 * gloss + 0.45 * spec_lum, 0.0, 1.0)
    scan_greenness = np.clip((diff[:, :, 1] - diff[:, :, 0] * 0.99) * 5.0, 0.0, 1.0)

    # Strictly constrain dielectric patina to genuine deep engraved crevices (< p28) + rare scan patina pockets
    deep_crevice = smoothstep(float(cav_p28), float(cav_p12 * 0.75), baked_cavity)
    fine_groove = smoothstep(float(cav_p55), float(cav_p12), baked_cavity)
    convex_ridge = smoothstep(float(pt_p55), float(pt_p88), baked_point) * smoothstep(float(cav_p12), float(cav_p55), baked_cavity)
    broad_crown = smoothstep(float(pt_p55 * 0.96), float(pt_p88 * 0.92), baked_point)

    cast_grain = deterministic_fbm(size, 6041)
    micro_pits = smoothstep(0.66, 0.84, deterministic_fbm(size, 6042))

    # Keep ~80-85% of vessel genuine metallic antique bronze; only deepest grooves & tiny pitted pockets oxidize
    patina_mask = np.clip(deep_crevice * 0.85 + fine_groove * scan_greenness * 0.45 + deep_crevice * micro_pits * 0.25, 0.0, 1.0)
    patina_mask = np.clip(patina_mask * (1.0 - convex_ridge * 0.92), 0.0, 1.0)

    # Organic luminance breakup preserved from scan (prevents flat CGI look)
    lum_med = float(np.median(lum[valid]))
    scan_detail = np.clip(0.76 + (lum - lum_med) * 1.10 + (cast_grain - 0.5) * 0.14, 0.48, 1.24)

    # Phase A: Museum-grade Shang/Zhou "Heiqigu" (dark lacquer-patina bronze) + burnished golden-bronze ridges
    # Balanced high-value conductor F0 so metallic reflections gleam with rich warm bronze luster!
    deep_bronze_f0 = np.array([0.42, 0.34, 0.22], dtype=np.float32)
    aged_bronze_f0 = np.array([0.60, 0.49, 0.31], dtype=np.float32)
    burnished_gold_bronze_f0 = np.array([0.85, 0.71, 0.46], dtype=np.float32)

    body_t = np.clip(0.32 + 0.42 * broad_crown + 0.26 * gloss_cue, 0.0, 1.0)[..., None]
    conductor_f0 = (deep_bronze_f0 * (1.0 - body_t) + aged_bronze_f0 * body_t) * scan_detail[..., None]
    # Keep 16% of authentic scan color variation so surface age mottling reads naturally
    conductor_f0 = conductor_f0 * 0.84 + (diff * np.array([0.92, 0.80, 0.58], dtype=np.float32)) * 0.16
    # Burnished high-relief taotie ridges, flanges, ear rims & vessel lip
    ridge_w = (convex_ridge * 0.76)[..., None]
    conductor_f0 = conductor_f0 * (1.0 - ridge_w) + (
        burnished_gold_bronze_f0 * np.clip(0.88 + 0.20 * gloss_cue + (cast_grain - 0.5) * 0.08, 0.78, 1.08)[..., None]
    ) * ridge_w

    # Phase B: Restrained dark mineral-verdigris inside engraved grooves (low lightness, never pastel mint!)
    groove_charcoal = np.array([0.07, 0.09, 0.08], dtype=np.float32)
    antique_verdigris = np.array([0.16, 0.26, 0.21], dtype=np.float32)
    verd_t = np.clip(0.22 + 0.48 * scan_greenness + 0.25 * (1.0 - deep_crevice), 0.0, 1.0)[..., None]
    patina_col = groove_charcoal * (1.0 - verd_t) + antique_verdigris * verd_t

    base = np.clip(
        conductor_f0 * (1.0 - patina_mask[..., None]) + patina_col * patina_mask[..., None],
        0.02,
        0.96,
    )

    # Metallic: 82%+ surface is pure conductor (0.91 - 0.99), deep crevices drop to matte dielectric (0.08 - 0.26)
    metal_clean = np.clip(0.92 + 0.065 * convex_ridge + 0.02 * gloss_cue - 0.04 * micro_pits, 0.86, 0.99)
    metal_patina = np.clip(0.16 - 0.08 * deep_crevice, 0.06, 0.24)
    metal = np.clip(metal_clean * (1.0 - patina_mask) + metal_patina * patina_mask, 0.06, 0.99)

    # Roughness: crisp metal sheen across main body (0.24-0.34), burnished specular ridges (0.14-0.22), matte grooves (0.72-0.88)
    rough_clean = np.clip(
        0.31 - 0.14 * convex_ridge - 0.05 * gloss_cue + 0.09 * micro_pits + (cast_grain - 0.5) * 0.07,
        0.14,
        0.42,
    )
    rough_patina = np.clip(0.74 + 0.14 * deep_crevice, 0.68, 0.90)
    rough = np.clip(rough_clean * (1.0 - patina_mask) + rough_patina * patina_mask, 0.14, 0.90)

    # Deep sculpted AO for crisp taotie groove separation
    ao = np.clip(0.50 * baked_ao + 0.50 * np.power(baked_cavity, 1.45), 0.15, 1.0)

    # === Multi-Frequency Reoriented Normal Mapping (RNM) ===
    # Layer 1: Clean Lanczos-upsampled CC0 scan tangent normal (boosted XY crispness)
    s_nx = (norm[:, :, 0] * 2.0 - 1.0) * 1.38
    s_ny = (norm[:, :, 1] * 2.0 - 1.0) * 1.38
    s_nz = np.maximum(norm[:, :, 2] * 2.0 - 1.0, 0.08)
    n_scan = np.stack([s_nx, s_ny, s_nz], axis=-1)
    n_scan /= np.maximum(np.linalg.norm(n_scan, axis=-1, keepdims=True), 1e-5)

    # Layer 2: Crisp relief-wall edge normal derived from Cycles micro-cavity + scan high-pass luminance
    lum_hp = lum - gaussian_filter(lum, sigma=6.0)
    relief_height = 0.62 * baked_cavity + 0.24 * baked_point + 0.14 * np.clip(0.5 + lum_hp * 2.2, 0.0, 1.0)
    n_relief = height_to_normal(gaussian_filter(relief_height, sigma=0.75), strength=0.42)

    # Layer 3: Sub-millimeter Shang clay-mold cast-bronze micro-grain & tiny pits
    grain_height = cast_grain * 0.72 - micro_pits * 0.42
    n_grain = height_to_normal(grain_height, strength=0.14)

    n_final = rnm_blend(rnm_blend(n_scan, n_relief), n_grain)
    norm_out = np.clip(n_final * 0.5 + 0.5, 0.0, 1.0)

    orm = np.stack([ao, rough, metal], axis=-1)
    save_rgb(TEX_DIR / "v6_bronze_basecolor.png", base)
    save_rgb(TEX_DIR / "v6_bronze_normal.png", norm_out)
    save_rgb(TEX_DIR / "v6_bronze_orm.png", orm)
    print(f"R4 textures written to {TEX_DIR}")
    print(
        f"  base mean={base[valid].mean(axis=0).round(3)} p90={np.percentile(base[valid],90,axis=0).round(3)}\n"
        f"  AO mean={ao[valid].mean():.3f} "
        f"rough=[p10={np.percentile(rough[valid],10):.3f},p50={np.percentile(rough[valid],50):.3f},p90={np.percentile(rough[valid],90):.3f}] "
        f"metal=[p10={np.percentile(metal[valid],10):.3f},p50={np.percentile(metal[valid],50):.3f},p90={np.percentile(metal[valid],90):.3f}]"
    )


def build_stage_r5(size: int = 2048) -> None:
    """R5: True 84%+ noble aged bronze conductor across belly & legs + silky micro-grain for <=4.5MB Meshopt budget."""
    diff, spec_rgb, gloss, norm = extract_cc0_source_maps(size)
    baked_ao = load_gray(TEX_DIR / "v6_baked_ao.png", size)
    baked_cavity = load_gray(TEX_DIR / "v6_baked_cavity.png", size)
    baked_point = load_gray(TEX_DIR / "v6_baked_pointiness.png", size)

    valid = baked_ao > 0.01
    pt_p52, pt_p86 = np.percentile(baked_point[valid], [52, 86])

    lum = diff @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    spec_lum = spec_rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    gloss_cue = np.clip(0.55 * gloss + 0.45 * spec_lum, 0.0, 1.0)
    scan_greenness = np.clip((diff[:, :, 1] - diff[:, :, 0] * 1.01) * 4.5, 0.0, 1.0)

    # Strictly limit matte oxidized crevices to real recessed geometric grooves (baked_cavity < 0.90)
    # so the smooth belly dome, tripod legs, ears and rim remain luminous dark antique bronze metal!
    deep_crevice = smoothstep(0.90, 0.46, baked_cavity)
    subtle_groove = smoothstep(0.96, 0.72, baked_cavity)
    convex_ridge = smoothstep(float(pt_p52), float(pt_p86), baked_point) * smoothstep(0.55, 0.92, baked_cavity)
    broad_crown = smoothstep(float(pt_p52 * 0.95), float(pt_p86 * 0.92), baked_point)

    # Silky, realistic cast-bronze micro-grain (smoother sigma -> zero sandpaper look & much better WebP compression)
    rng = np.random.default_rng(6051)
    grain_a = gaussian_filter(rng.standard_normal((size, size)).astype(np.float32), sigma=1.6)
    grain_b = gaussian_filter(rng.standard_normal((size, size)).astype(np.float32), sigma=3.8)
    cast_grain = 0.60 * grain_a + 0.40 * grain_b
    cast_grain = np.clip(0.5 + (cast_grain - cast_grain.mean()) / max(cast_grain.std(), 1e-5) * 0.16, 0.0, 1.0)
    micro_pits = smoothstep(0.70, 0.86, cast_grain)

    # True patina strictly locked to deep grooves + tiny natural scan patina pockets (~16% of total area)
    patina_mask = np.clip(deep_crevice * 0.82 + subtle_groove * scan_greenness * 0.42, 0.0, 1.0)
    patina_mask = np.clip(patina_mask * (1.0 - convex_ridge * 0.94), 0.0, 1.0)

    lum_med = float(np.median(lum[valid]))
    scan_detail = np.clip(0.80 + (lum - lum_med) * 0.95 + (cast_grain - 0.5) * 0.10, 0.54, 1.20)

    # Noble Shang/Zhou bronze conductor F0 (sRGB):
    # - Belly/legs: deep warm bronze-brown ("Heiqigu / Shukeng") that gleams silkily under HDR IBL strips
    # - Relief ridges, flanges, ear edges & rim: burnished antique-gold bronze
    deep_heiqigu = np.array([0.36, 0.30, 0.21], dtype=np.float32)
    warm_aged_bronze = np.array([0.56, 0.45, 0.29], dtype=np.float32)
    burnished_ridge = np.array([0.84, 0.70, 0.44], dtype=np.float32)

    body_t = np.clip(0.30 + 0.44 * broad_crown + 0.26 * gloss_cue, 0.0, 1.0)[..., None]
    conductor_f0 = (deep_heiqigu * (1.0 - body_t) + warm_aged_bronze * body_t) * scan_detail[..., None]
    conductor_f0 = conductor_f0 * 0.86 + (diff * np.array([0.90, 0.78, 0.56], dtype=np.float32)) * 0.14
    ridge_w = (convex_ridge * 0.78)[..., None]
    conductor_f0 = conductor_f0 * (1.0 - ridge_w) + (
        burnished_ridge * np.clip(0.90 + 0.16 * gloss_cue, 0.82, 1.06)[..., None]
    ) * ridge_w

    # Deep mineral groove patina (rich dark jade-slate, never washed-out pastel green)
    groove_ink = np.array([0.07, 0.09, 0.08], dtype=np.float32)
    deep_malachite = np.array([0.15, 0.25, 0.20], dtype=np.float32)
    verd_t = np.clip(0.24 + 0.50 * scan_greenness + 0.20 * (1.0 - deep_crevice), 0.0, 1.0)[..., None]
    patina_col = groove_ink * (1.0 - verd_t) + deep_malachite * verd_t

    base = np.clip(
        conductor_f0 * (1.0 - patina_mask[..., None]) + patina_col * patina_mask[..., None],
        0.02,
        0.96,
    )

    # Metallic: 84%+ pure metal conductor (0.91 - 0.99), recessed oxidized grooves drop to matte mineral (0.10 - 0.28)
    metal_clean = np.clip(0.92 + 0.065 * convex_ridge + 0.02 * gloss_cue - 0.05 * micro_pits, 0.86, 0.99)
    metal_patina = np.clip(0.18 - 0.08 * deep_crevice, 0.08, 0.26)
    metal = np.clip(metal_clean * (1.0 - patina_mask) + metal_patina * patina_mask, 0.08, 0.99)

    # Roughness: gleaming burnished ridges (0.14-0.21), silky metallic body (0.24-0.34), matte grooves (0.72-0.88)
    rough_clean = np.clip(
        0.30 - 0.14 * convex_ridge - 0.05 * gloss_cue + 0.08 * micro_pits + (cast_grain - 0.5) * 0.06,
        0.14,
        0.40,
    )
    rough_patina = np.clip(0.74 + 0.14 * deep_crevice, 0.68, 0.90)
    rough = np.clip(rough_clean * (1.0 - patina_mask) + rough_patina * patina_mask, 0.14, 0.90)

    # Rich sculpted AO combining Cycles macro AO and sharpened micro-cavity
    ao = np.clip(0.46 * baked_ao + 0.54 * np.power(baked_cavity, 2.2), 0.14, 1.0)

    # Multi-Frequency RNM Normal Map (clean relief edges + silky cast bronze micro-grain)
    s_nx = (norm[:, :, 0] * 2.0 - 1.0) * 1.42
    s_ny = (norm[:, :, 1] * 2.0 - 1.0) * 1.42
    s_nz = np.maximum(norm[:, :, 2] * 2.0 - 1.0, 0.08)
    n_scan = np.stack([s_nx, s_ny, s_nz], axis=-1)
    n_scan /= np.maximum(np.linalg.norm(n_scan, axis=-1, keepdims=True), 1e-5)

    lum_hp = lum - gaussian_filter(lum, sigma=5.5)
    relief_height = 0.64 * baked_cavity + 0.24 * baked_point + 0.12 * np.clip(0.5 + lum_hp * 2.0, 0.0, 1.0)
    n_relief = height_to_normal(gaussian_filter(relief_height, sigma=0.85), strength=0.45)

    grain_height = cast_grain * 0.68 - micro_pits * 0.35
    n_grain = height_to_normal(grain_height, strength=0.085)

    n_final = rnm_blend(rnm_blend(n_scan, n_relief), n_grain)
    norm_out = np.clip(n_final * 0.5 + 0.5, 0.0, 1.0)

    orm = np.stack([ao, rough, metal], axis=-1)
    save_rgb(TEX_DIR / "v6_bronze_basecolor.png", base)
    save_rgb(TEX_DIR / "v6_bronze_normal.png", norm_out)
    save_rgb(TEX_DIR / "v6_bronze_orm.png", orm)
    print(f"R5 textures written to {TEX_DIR}")
    print(
        f"  base mean={base[valid].mean(axis=0).round(3)} p90={np.percentile(base[valid],90,axis=0).round(3)}\n"
        f"  patina_area={(patina_mask[valid] > 0.35).mean()*100:.1f}% "
        f"AO mean={ao[valid].mean():.3f} "
        f"rough=[p10={np.percentile(rough[valid],10):.3f},p50={np.percentile(rough[valid],50):.3f},p90={np.percentile(rough[valid],90):.3f}] "
        f"metal=[p10={np.percentile(metal[valid],10):.3f},p50={np.percentile(metal[valid],50):.3f},p90={np.percentile(metal[valid],90):.3f}]"
    )


def build_stage_r6(size: int = 2048) -> None:
    """R6: True unified noble antique bronze (80%+ seamless metallic body + deep engraved patina + zero speckle)."""
    diff, spec_rgb, gloss, norm = extract_cc0_source_maps(size)
    baked_ao = load_gray(TEX_DIR / "v6_baked_ao.png", size)
    baked_cavity = load_gray(TEX_DIR / "v6_baked_cavity.png", size)
    baked_point = load_gray(TEX_DIR / "v6_baked_pointiness.png", size)

    valid = baked_ao > 0.01
    cav_p08, cav_p24, cav_p45 = np.percentile(baked_cavity[valid], [8, 24, 45])
    pt_p56, pt_p90 = np.percentile(baked_point[valid], [56, 90])
    ao_p15, ao_p65 = np.percentile(baked_ao[valid], [15, 65])
    print(
        f"  [R6 stats] cav p08={cav_p08:.3f} p24={cav_p24:.3f} p45={cav_p45:.3f} | "
        f"ao p15={ao_p15:.3f} p65={ao_p65:.3f} | pt p56={pt_p56:.3f} p90={pt_p90:.3f}"
    )

    lum = diff @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    spec_lum = spec_rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    gloss_cue = np.clip(0.55 * gloss + 0.45 * spec_lum, 0.0, 1.0)
    # Genuine scan green patina signal
    scan_greenness = np.clip((diff[:, :, 1] - diff[:, :, 0] * 1.00) * 5.2, 0.0, 1.0)

    # Smooth macro/meso cast bronze patina breakup (no speckled pinpoints on interior bowl!)
    rng = np.random.default_rng(6061)
    macro_mottle = gaussian_filter(rng.standard_normal((size, size)).astype(np.float32), sigma=18.0)
    macro_mottle = np.clip(0.5 + (macro_mottle - macro_mottle.mean()) / max(macro_mottle.std(), 1e-5) * 0.22, 0.0, 1.0)
    fine_grain = gaussian_filter(rng.standard_normal((size, size)).astype(np.float32), sigma=1.9)
    fine_grain = np.clip(0.5 + (fine_grain - fine_grain.mean()) / max(fine_grain.std(), 1e-5) * 0.14, 0.0, 1.0)

    # TRUE crevice mask: only deep geometric grooves (descending smoothstep now works properly!)
    # Combine micro-cavity (< p24) + macro shadow pockets (baked_ao < p15) + real green scan pockets
    deep_groove = smoothstep(float(cav_p24), float(cav_p08 * 0.72), baked_cavity)
    macro_recess = smoothstep(float(ao_p65), float(ao_p15 * 0.85), baked_ao) * 0.42
    # Convex ridges: high pointiness AND not buried inside the dark bowl (baked_ao > ao_p15)
    exposed = smoothstep(float(ao_p15 * 0.80), float(ao_p65), baked_ao)
    convex_ridge = smoothstep(float(pt_p56), float(pt_p90), baked_point) * exposed * smoothstep(float(cav_p08), float(cav_p45), baked_cavity)
    # Softened ridge halo for seamless transition between dark bronze body and burnished relief crowns
    ridge_halo = gaussian_filter(convex_ridge, sigma=2.2)
    burnish_mask = np.clip(0.68 * convex_ridge + 0.44 * ridge_halo, 0.0, 1.0)

    # Restrained oxidized mineral patina (~18-24% area, strictly inside engraved grooves & shadowed recesses)
    patina_mask = np.clip(deep_groove * 0.82 + macro_recess * scan_greenness * 0.55 + scan_greenness * 0.22, 0.0, 1.0)
    patina_mask = np.clip(patina_mask * (1.0 - burnish_mask * 0.90), 0.0, 1.0)

    lum_med = float(np.median(lum[valid]))
    scan_variation = np.clip(0.84 + (lum - lum_med) * 0.72 + (macro_mottle - 0.5) * 0.22 + (fine_grain - 0.5) * 0.08, 0.58, 1.18)

    # === Noble Museum Bronze Conductor F0 (sRGB) ===
    # Unified metallic family so belly, legs, interior & reliefs read as ONE solid cast bronze masterpiece:
    # - Deep "Heiqigu" dark olive-bronze body (rich, lustrous dark metallic sheen, NOT painted green!)
    # - Warm satin bronze midtone across exposed shoulders & broad reliefs
    # - Burnished warm antique-gold bronze on rubbed taotie ridges, flanges, ear edges & vessel rim
    heiqigu_dark = np.array([0.33, 0.30, 0.23], dtype=np.float32)
    satin_antique = np.array([0.52, 0.44, 0.30], dtype=np.float32)
    burnished_crown = np.array([0.82, 0.68, 0.43], dtype=np.float32)

    body_t = np.clip(0.28 + 0.34 * exposed + 0.24 * gloss_cue + 0.14 * macro_mottle, 0.0, 1.0)[..., None]
    conductor_f0 = (heiqigu_dark * (1.0 - body_t) + satin_antique * body_t) * scan_variation[..., None]
    # Blend subtle authentic scan patina nuance (18%)
    conductor_f0 = conductor_f0 * 0.82 + (diff * np.array([0.82, 0.78, 0.60], dtype=np.float32)) * 0.18
    # Seamless burnished gold-bronze highlight along convex relief crowns
    crown_w = (burnish_mask * 0.74)[..., None]
    conductor_f0 = conductor_f0 * (1.0 - crown_w) + (
        burnished_crown * np.clip(0.90 + 0.16 * gloss_cue, 0.84, 1.06)[..., None]
    ) * crown_w

    # Deep engraved mineral patina (dark antique jade-bronze sediment inside grooves)
    groove_ink = np.array([0.07, 0.10, 0.085], dtype=np.float32)
    antique_jade_patina = np.array([0.16, 0.28, 0.22], dtype=np.float32)
    verd_t = np.clip(0.32 + 0.46 * scan_greenness + 0.20 * macro_mottle, 0.0, 1.0)[..., None]
    patina_col = groove_ink * (1.0 - verd_t) + antique_jade_patina * verd_t

    base = np.clip(
        conductor_f0 * (1.0 - patina_mask[..., None]) + patina_col * patina_mask[..., None],
        0.02,
        0.95,
    )

    # Metallic: 80%+ genuine metallic bronze (0.88 - 0.99); deep engraved grooves drop to matte mineral (0.10 - 0.28)
    metal_clean = np.clip(0.90 + 0.08 * burnish_mask + 0.02 * gloss_cue - 0.05 * macro_recess, 0.84, 0.99)
    metal_patina = np.clip(0.20 - 0.10 * deep_groove, 0.08, 0.26)
    metal = np.clip(metal_clean * (1.0 - patina_mask) + metal_patina * patina_mask, 0.08, 0.99)

    # Roughness:
    # - Burnished taotie crowns, flanges & ear rims: crisp specular metal 0.15 - 0.22
    # - Smooth belly, tripod legs & interior bowl: lustrous satin aged bronze 0.24 - 0.35 (gliding metallic sheen!)
    # - Engraved grooves & mineral pockets: dry matte 0.68 - 0.86
    rough_clean = np.clip(
        0.31 - 0.14 * burnish_mask - 0.04 * gloss_cue + 0.06 * (1.0 - macro_mottle) + (fine_grain - 0.5) * 0.05,
        0.14,
        0.39,
    )
    rough_patina = np.clip(0.72 + 0.14 * deep_groove, 0.66, 0.88)
    rough = np.clip(rough_clean * (1.0 - patina_mask) + rough_patina * patina_mask, 0.14, 0.88)

    # Genuine sculpted 3D AO (deepens taotie crevices & interior without dirty blotches)
    ao = np.clip(0.54 * baked_ao + 0.46 * np.power(baked_cavity, 1.8), 0.16, 1.0)

    # === Clean Multi-Frequency RNM Normal Map (crisp relief walls + refined smooth cast bronze surface) ===
    s_nx = (norm[:, :, 0] * 2.0 - 1.0) * 1.44
    s_ny = (norm[:, :, 1] * 2.0 - 1.0) * 1.44
    s_nz = np.maximum(norm[:, :, 2] * 2.0 - 1.0, 0.08)
    n_scan = np.stack([s_nx, s_ny, s_nz], axis=-1)
    n_scan /= np.maximum(np.linalg.norm(n_scan, axis=-1, keepdims=True), 1e-5)

    # Crisp carved relief wall bevels from Cycles cavity + pointiness + scan high-pass
    lum_hp = lum - gaussian_filter(lum, sigma=5.0)
    relief_height = 0.62 * baked_cavity + 0.26 * baked_point + 0.12 * np.clip(0.5 + lum_hp * 1.9, 0.0, 1.0)
    n_relief = height_to_normal(gaussian_filter(relief_height, sigma=0.80), strength=0.46)

    # Subtle authentic cast-bronze texture (refined and clean, never coarse sandpaper)
    n_grain = height_to_normal(fine_grain, strength=0.065)

    n_final = rnm_blend(rnm_blend(n_scan, n_relief), n_grain)
    norm_out = np.clip(n_final * 0.5 + 0.5, 0.0, 1.0)

    orm = np.stack([ao, rough, metal], axis=-1)
    save_rgb(TEX_DIR / "v6_bronze_basecolor.png", base)
    save_rgb(TEX_DIR / "v6_bronze_normal.png", norm_out)
    save_rgb(TEX_DIR / "v6_bronze_orm.png", orm)
    print(f"R6 textures written to {TEX_DIR}")
    print(
        f"  base mean={base[valid].mean(axis=0).round(3)} p90={np.percentile(base[valid],90,axis=0).round(3)}\n"
        f"  patina_area={(patina_mask[valid] > 0.35).mean()*100:.1f}% "
        f"AO mean={ao[valid].mean():.3f} "
        f"rough=[p10={np.percentile(rough[valid],10):.3f},p50={np.percentile(rough[valid],50):.3f},p90={np.percentile(rough[valid],90):.3f}] "
        f"metal=[p10={np.percentile(metal[valid],10):.3f},p50={np.percentile(metal[valid],50):.3f},p90={np.percentile(metal[valid],90):.3f}]"
    )


def build_stage_r8(size: int = 2048) -> None:
    """R8: Museum-grade cool-dark bronze body vs warm burnished gold-bronze relief contrast + razor-crisp RNM."""
    diff, spec_rgb, gloss, norm = extract_cc0_source_maps(size)
    baked_ao = load_gray(TEX_DIR / "v6_baked_ao.png", size)
    baked_cavity = load_gray(TEX_DIR / "v6_baked_cavity.png", size)
    baked_point = load_gray(TEX_DIR / "v6_baked_pointiness.png", size)

    valid = baked_ao > 0.01
    cav_p08, cav_p24, cav_p45 = np.percentile(baked_cavity[valid], [8, 24, 45])
    pt_p56, pt_p90 = np.percentile(baked_point[valid], [56, 90])
    ao_p15, ao_p65 = np.percentile(baked_ao[valid], [15, 65])

    lum = diff @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    spec_lum = spec_rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    gloss_cue = np.clip(0.55 * gloss + 0.45 * spec_lum, 0.0, 1.0)
    scan_greenness = np.clip((diff[:, :, 1] - diff[:, :, 0] * 0.995) * 5.6, 0.0, 1.0)

    rng = np.random.default_rng(6081)
    macro_mottle = gaussian_filter(rng.standard_normal((size, size)).astype(np.float32), sigma=18.0)
    macro_mottle = np.clip(0.5 + (macro_mottle - macro_mottle.mean()) / max(macro_mottle.std(), 1e-5) * 0.22, 0.0, 1.0)
    fine_grain = gaussian_filter(rng.standard_normal((size, size)).astype(np.float32), sigma=1.85)
    fine_grain = np.clip(0.5 + (fine_grain - fine_grain.mean()) / max(fine_grain.std(), 1e-5) * 0.14, 0.0, 1.0)

    deep_groove = smoothstep(float(cav_p24), float(cav_p08 * 0.72), baked_cavity)
    macro_recess = smoothstep(float(ao_p65), float(ao_p15 * 0.85), baked_ao) * 0.42
    exposed = smoothstep(float(ao_p15 * 0.80), float(ao_p65), baked_ao)
    convex_ridge = smoothstep(float(pt_p56), float(pt_p90), baked_point) * exposed * smoothstep(float(cav_p08), float(cav_p45), baked_cavity)
    ridge_halo = gaussian_filter(convex_ridge, sigma=2.0)
    burnish_mask = np.clip(0.72 * convex_ridge + 0.42 * ridge_halo, 0.0, 1.0)

    # Restrained oxidized mineral patina (~7-10% area inside engraved grooves & shadowed corners)
    patina_mask = np.clip(deep_groove * 0.86 + macro_recess * scan_greenness * 0.58 + scan_greenness * 0.24, 0.0, 1.0)
    patina_mask = np.clip(patina_mask * (1.0 - burnish_mask * 0.92), 0.0, 1.0)

    lum_med = float(np.median(lum[valid]))
    scan_variation = np.clip(0.84 + (lum - lum_med) * 0.74 + (macro_mottle - 0.5) * 0.22 + (fine_grain - 0.5) * 0.08, 0.58, 1.18)

    # Refined Cool-vs-Warm noble bronze palette:
    # - Deep "Heiqigu" cool antique olive-charcoal bronze body (authentic Shang/Zhou metal gravity)
    # - Warm satin bronze midtone across sculpted planes
    # - Luminous warm burnished gold-bronze on rubbed taotie ridges, flanges, ear edges & rim
    heiqigu_cool = np.array([0.29, 0.30, 0.24], dtype=np.float32)
    satin_antique = np.array([0.50, 0.44, 0.30], dtype=np.float32)
    burnished_crown = np.array([0.85, 0.71, 0.44], dtype=np.float32)

    body_t = np.clip(0.24 + 0.34 * exposed + 0.26 * gloss_cue + 0.16 * macro_mottle, 0.0, 1.0)[..., None]
    conductor_f0 = (heiqigu_cool * (1.0 - body_t) + satin_antique * body_t) * scan_variation[..., None]
    conductor_f0 = conductor_f0 * 0.82 + (diff * np.array([0.80, 0.79, 0.62], dtype=np.float32)) * 0.18
    crown_w = (burnish_mask * 0.78)[..., None]
    conductor_f0 = conductor_f0 * (1.0 - crown_w) + (
        burnished_crown * np.clip(0.90 + 0.16 * gloss_cue, 0.84, 1.06)[..., None]
    ) * crown_w

    # Deep engraved mineral patina (refined dark malachite-slate sediment inside crevices)
    groove_ink = np.array([0.065, 0.095, 0.085], dtype=np.float32)
    antique_jade_patina = np.array([0.16, 0.29, 0.23], dtype=np.float32)
    verd_t = np.clip(0.36 + 0.46 * scan_greenness + 0.18 * macro_mottle, 0.0, 1.0)[..., None]
    patina_col = groove_ink * (1.0 - verd_t) + antique_jade_patina * verd_t

    base = np.clip(
        conductor_f0 * (1.0 - patina_mask[..., None]) + patina_col * patina_mask[..., None],
        0.02,
        0.96,
    )

    metal_clean = np.clip(0.91 + 0.075 * burnish_mask + 0.02 * gloss_cue - 0.04 * macro_recess, 0.85, 0.99)
    metal_patina = np.clip(0.18 - 0.09 * deep_groove, 0.08, 0.25)
    metal = np.clip(metal_clean * (1.0 - patina_mask) + metal_patina * patina_mask, 0.08, 0.99)

    # Crisp specular metal ridges (0.14-0.21), silky metallic body (0.24-0.34), dry matte grooves (0.68-0.88)
    rough_clean = np.clip(
        0.30 - 0.15 * burnish_mask - 0.045 * gloss_cue + 0.055 * (1.0 - macro_mottle) + (fine_grain - 0.5) * 0.05,
        0.14,
        0.38,
    )
    rough_patina = np.clip(0.72 + 0.14 * deep_groove, 0.66, 0.88)
    rough = np.clip(rough_clean * (1.0 - patina_mask) + rough_patina * patina_mask, 0.14, 0.88)

    ao = np.clip(0.52 * baked_ao + 0.48 * np.power(baked_cavity, 1.9), 0.15, 1.0)

    # Razor-crisp Multi-Frequency RNM Normal Map paired with R8 Laplacian-sharpened 250k geometry
    s_nx = (norm[:, :, 0] * 2.0 - 1.0) * 1.48
    s_ny = (norm[:, :, 1] * 2.0 - 1.0) * 1.48
    s_nz = np.maximum(norm[:, :, 2] * 2.0 - 1.0, 0.08)
    n_scan = np.stack([s_nx, s_ny, s_nz], axis=-1)
    n_scan /= np.maximum(np.linalg.norm(n_scan, axis=-1, keepdims=True), 1e-5)

    lum_hp = lum - gaussian_filter(lum, sigma=4.8)
    relief_height = 0.60 * baked_cavity + 0.28 * baked_point + 0.12 * np.clip(0.5 + lum_hp * 2.0, 0.0, 1.0)
    n_relief = height_to_normal(gaussian_filter(relief_height, sigma=0.72), strength=0.50)

    n_grain = height_to_normal(fine_grain, strength=0.068)

    n_final = rnm_blend(rnm_blend(n_scan, n_relief), n_grain)
    norm_out = np.clip(n_final * 0.5 + 0.5, 0.0, 1.0)

    orm = np.stack([ao, rough, metal], axis=-1)
    save_rgb(TEX_DIR / "v6_bronze_basecolor.png", base)
    save_rgb(TEX_DIR / "v6_bronze_normal.png", norm_out)
    save_rgb(TEX_DIR / "v6_bronze_orm.png", orm)
    print(f"R8 textures written to {TEX_DIR}")
    print(
        f"  base mean={base[valid].mean(axis=0).round(3)} p90={np.percentile(base[valid],90,axis=0).round(3)}\n"
        f"  patina_area={(patina_mask[valid] > 0.35).mean()*100:.1f}% "
        f"AO mean={ao[valid].mean():.3f} "
        f"rough=[p10={np.percentile(rough[valid],10):.3f},p50={np.percentile(rough[valid],50):.3f},p90={np.percentile(rough[valid],90):.3f}] "
        f"metal=[p10={np.percentile(metal[valid],10):.3f},p50={np.percentile(metal[valid],50):.3f},p90={np.percentile(metal[valid],90):.3f}]"
    )


def build_stage_curatorial(size: int = 2048) -> None:
    """Restrained museum-authentic Shang/Zhou aged bronze PBR:
    - Faithful to the Cleveland CC0 scan color & organic surface patina (no painted gold/mint contrast);
    - Satin-matte oxidized bronze metalness (0.68-0.86) and dry velvet roughness (0.36-0.54) — zero wet/oily lacquer;
    - Clean Lanczos 2K scan normal + subtle Cycles geometric AO/cavity depth — zero noisy bumps or blisters.
    """
    with open(THIRD_PARTY, "rb") as f:
        f.read(12)
        clen, _ = struct.unpack("<II", f.read(8))
        gltf = json.loads(f.read(clen))
        blen, _ = struct.unpack("<II", f.read(8))
        bin_data = f.read(blen)

    def load_clean_img(index: int, mode: str) -> Image.Image:
        bv = gltf["bufferViews"][gltf["images"][index]["bufferView"]]
        raw = bin_data[bv.get("byteOffset", 0) : bv.get("byteOffset", 0) + bv["byteLength"]]
        im = Image.open(io.BytesIO(raw)).convert(mode)
        if im.size != (size, size):
            im = im.resize((size, size), Image.Resampling.LANCZOS)
        return im

    # Gentle anti-JPEG de-blocking without aggressive unsharp noise
    diff_im = load_clean_img(0, "RGB").filter(ImageFilter.UnsharpMask(radius=1.0, percent=22, threshold=4))
    specgloss_im = load_clean_img(1, "RGBA")
    norm_im = load_clean_img(2, "RGB")

    diff = np.asarray(diff_im, dtype=np.float32) / 255.0
    specgloss = np.asarray(specgloss_im, dtype=np.float32) / 255.0
    spec_rgb = specgloss[:, :, :3]
    gloss = specgloss[:, :, 3]
    norm = np.asarray(norm_im, dtype=np.float32) / 255.0

    baked_ao = load_gray(TEX_DIR / "v6_baked_ao.png", size)
    baked_cavity = load_gray(TEX_DIR / "v6_baked_cavity.png", size)
    baked_point = load_gray(TEX_DIR / "v6_baked_pointiness.png", size)

    valid = baked_ao > 0.01
    cav_p08, cav_p26, cav_p50 = np.percentile(baked_cavity[valid], [8, 26, 50])
    ao_p18, ao_p70 = np.percentile(baked_ao[valid], [18, 70])
    pt_p55, pt_p90 = np.percentile(baked_point[valid], [55, 90])

    lum = diff @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    spec_lum = spec_rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    gloss_cue = np.clip(0.50 * gloss + 0.50 * spec_lum, 0.0, 1.0)
    scan_green = np.clip((diff[:, :, 1] - diff[:, :, 0] * 1.005) * 4.2, 0.0, 1.0)

    # Smooth geometric phase masks (wide, gentle transitions — never harsh edges)
    deep_groove = smoothstep(float(cav_p26), float(cav_p08 * 0.72), baked_cavity)
    interior_recess = smoothstep(float(ao_p70), float(ao_p18 * 0.80), baked_ao)
    exposed = 1.0 - interior_recess * 0.85
    convex_ridge = smoothstep(float(pt_p55), float(pt_p90), baked_point) * exposed * smoothstep(float(cav_p08), float(cav_p50), baked_cavity)
    # Soften ridge wear broadly so it reads as centuries of gentle handling, never painted gold outlines
    ridge_wear = gaussian_filter(convex_ridge, sigma=3.0)

    # Subtle matte oxide deposit restricted to deepest incised grooves & genuine scan patina pockets
    oxide_mask = np.clip(deep_groove * 0.78 + scan_green * 0.32 * (1.0 - ridge_wear), 0.0, 0.92)
    oxide_mask = np.clip(oxide_mask * (1.0 - ridge_wear * 0.80), 0.0, 1.0)

    # === 1. Deep Noble Antique Bronze BaseColor (gravity of Shang/Zhou bronze, zero chalky stone look) ===
    # Preserve authentic scan organic mottling while grounding luminance into rich dark aged bronze.
    neutral_bronze = lum[..., None] * np.array([0.62, 0.58, 0.45], dtype=np.float32)
    faithful_bronze = diff * np.array([0.66, 0.61, 0.48], dtype=np.float32)
    base = np.clip(faithful_bronze * 0.64 + neutral_bronze * 0.36, 0.03, 0.72)

    # Subtle satin warm-bronze sheen on naturally rubbed relief crowns (refined, never flashy yellow gold)
    rubbed_bronze = np.array([0.54, 0.46, 0.32], dtype=np.float32)
    wear_w = (ridge_wear * 0.38)[..., None]
    base = base * (1.0 - wear_w) + rubbed_bronze * wear_w

    # Quiet dark patina sediment inside deepest incised crevices
    groove_sediment = np.array([0.09, 0.13, 0.11], dtype=np.float32)
    sed_w = (oxide_mask * 0.54)[..., None]
    base = np.clip(base * (1.0 - sed_w) + groove_sediment * sed_w, 0.02, 0.76)

    # === 2. Authentic Ancient Bronze Conductor Metallic (0.80 - 0.91 body, matte 0.18-0.32 crevices) ===
    metal_body = np.clip(0.83 + 0.08 * ridge_wear + 0.03 * gloss_cue - 0.12 * interior_recess, 0.68, 0.92)
    metal_oxide = np.clip(0.24 - 0.10 * deep_groove, 0.12, 0.30)
    metal = np.clip(metal_body * (1.0 - oxide_mask) + metal_oxide * oxide_mask, 0.12, 0.92)

    # === 3. Silky Satin-Metallic Roughness (genuine metal sheen, strictly ZERO oily clearcoat look) ===
    # - Rubbed relief crowns & flanges: 0.28 - 0.34 (crisp, dignified satin bronze glint)
    # - Main vessel belly, legs & ears: 0.36 - 0.44 (smooth velvety metallic light roll-off)
    # - Interior bowl / deep undersides: 0.48 - 0.58 (dry cast bronze interior)
    # - Deep incised crevices / oxide pockets: 0.72 - 0.86 (dry mineral matte)
    rough_body = np.clip(
        0.40 - 0.11 * ridge_wear - 0.03 * gloss_cue + 0.12 * interior_recess,
        0.28,
        0.56,
    )
    rough_oxide = np.clip(0.74 + 0.12 * deep_groove, 0.70, 0.88)
    rough = np.clip(rough_body * (1.0 - oxide_mask) + rough_oxide * oxide_mask, 0.28, 0.88)

    # === 4. Genuine 3D Sculpted AO ===
    ao = np.clip(0.52 * baked_ao + 0.48 * np.power(baked_cavity, 1.70), 0.20, 1.0)

    # === 5. Clean Authentic Scan Normal + Subtle Relief Wall Definition (ZERO artificial bumpy grain) ===
    s_nx = gaussian_filter(norm[:, :, 0] * 2.0 - 1.0, sigma=0.45) * 1.16
    s_ny = gaussian_filter(norm[:, :, 1] * 2.0 - 1.0, sigma=0.45) * 1.16
    s_nz = np.maximum(norm[:, :, 2] * 2.0 - 1.0, 0.10)
    n_scan = np.stack([s_nx, s_ny, s_nz], axis=-1)
    n_scan /= np.maximum(np.linalg.norm(n_scan, axis=-1, keepdims=True), 1e-5)

    n_cavity = height_to_normal(gaussian_filter(baked_cavity, sigma=0.90), strength=0.22)
    n_final = rnm_blend(n_scan, n_cavity)
    norm_out = np.clip(n_final * 0.5 + 0.5, 0.0, 1.0)

    orm = np.stack([ao, rough, metal], axis=-1)
    save_rgb(TEX_DIR / "v6_bronze_basecolor.png", base)
    save_rgb(TEX_DIR / "v6_bronze_normal.png", norm_out)
    save_rgb(TEX_DIR / "v6_bronze_orm.png", orm)
    print(f"Curatorial restrained textures written to {TEX_DIR}")
    print(
        f"  base mean={base[valid].mean(axis=0).round(3)} p90={np.percentile(base[valid],90,axis=0).round(3)}\n"
        f"  oxide_area={(oxide_mask[valid] > 0.35).mean()*100:.1f}% "
        f"AO mean={ao[valid].mean():.3f} "
        f"rough=[p10={np.percentile(rough[valid],10):.3f},p50={np.percentile(rough[valid],50):.3f},p90={np.percentile(rough[valid],90):.3f}] "
        f"metal=[p10={np.percentile(metal[valid],10):.3f},p50={np.percentile(metal[valid],50):.3f},p90={np.percentile(metal[valid],90):.3f}]"
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--stage", default="curatorial")
    parser.add_argument("--size", type=int, default=2048)
    args = parser.parse_args()
    if args.stage == "r1":
        build_stage_r1(args.size)
    elif args.stage == "r2":
        build_stage_r2(args.size)
    elif args.stage == "r3":
        build_stage_r3(args.size)
    elif args.stage == "r4":
        build_stage_r4(args.size)
    elif args.stage == "r5":
        build_stage_r5(args.size)
    elif args.stage == "r6":
        build_stage_r6(args.size)
    elif args.stage == "r8":
        build_stage_r8(args.size)
    elif args.stage == "curatorial":
        build_stage_curatorial(args.size)
    else:
        raise ValueError(f"Unsupported stage: {args.stage}")


if __name__ == "__main__":
    main()
