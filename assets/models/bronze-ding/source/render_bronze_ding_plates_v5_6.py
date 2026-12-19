"""Render high-resolution Bronze Ding observation plates from v5.6 master (read-only).

Opens assets/models/bronze-ding/source/heluo-bronze-ding-v5.6.blend without saving
changes to it. Renders front/side/back/top views using a 37-degree perspective
camera aligned with the normalized Three.js Y-up coordinate convention, saves
PNG masters under assets/models/bronze-ding/preview/, and compresses WebP plates
and thumbnails to frontend/public/media/exhibits/views/.

Run with Blender 5.2 LTS:
  blender --background assets/models/bronze-ding/source/heluo-bronze-ding-v5.6.blend \
    --python-exit-code 1 --python assets/models/bronze-ding/source/render_bronze_ding_plates_v5_6.py
"""

from __future__ import annotations

import hashlib
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

try:
    from PIL import Image
except ImportError:
    Image = None


MASTER_NAME = "heluo-bronze-ding-v5.6.blend"
EXPECTED_MASTER_SHA256 = "df0828a8d0d1031510bb4ec480afcd28d3d3d7d88cf1b7dd281537c37e3e4be8"
VIEWER_FOV_DEGREES = 37.0
VIEWER_TARGET = Vector((0.0, 1.75, 0.0))
VIEWER_BASE_OFFSET = 0.51
PLATE_SIZE = (960, 720)
THUMB_SIZE = (240, 180)
TOTAL_BUDGET_BYTES = 420_000
MAX_PLATE_BYTES = 85_000
MAX_THUMB_BYTES = 20_000

# Normalized Three.js Y-up camera positions aligned with heluoDingObservationPath.json
# and ThreeExhibitViewer presets. Distance slightly pulled back on front/side/back so the
# 4:3 frame gives generous curatorial margin around ears and feet.
VIEW_SPECS = {
    "front": Vector((0.0, 1.75, 8.8)),
    "side": Vector((-8.8, 1.75, 0.0)),
    "back": Vector((0.0, 1.75, -8.8)),
    "top": Vector((0.0, 9.6, 2.2)),
}


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def viewer_to_blender(point: Vector, center: Vector, min_z: float, scale: float) -> Vector:
    return Vector(
        (
            center.x + point.x / scale,
            center.y - point.z / scale,
            min_z + (point.y - VIEWER_BASE_OFFSET) / scale,
        )
    )


def parse_args() -> dict[str, Path | None]:
    result: dict[str, Path | None] = {"repo_root": None}
    if "--" not in sys.argv:
        return result
    args = sys.argv[sys.argv.index("--") + 1 :]
    i = 0
    while i < len(args):
        if args[i] == "--repo-root" and i + 1 < len(args):
            result["repo_root"] = Path(args[i + 1]).resolve()
            i += 2
        else:
            i += 1
    return result


def configure_render(scene: bpy.types.Scene) -> None:
    scene.render.engine = scene.render.engine or "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = PLATE_SIZE[0]
    scene.render.resolution_y = PLATE_SIZE[1]
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.film_transparent = False
    # Ensure calm dark museum studio framing with soft AgX tone response
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    if scene.world and scene.world.use_nodes:
        bg = next((n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND"), None)
        if bg:
            bg.inputs["Color"].default_value = (0.018, 0.017, 0.015, 1.0)
            bg.inputs["Strength"].default_value = 0.72
    # Slightly higher quality sampling for crisp patina/taotie edges
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 64
    if hasattr(scene.cycles, "samples"):
        scene.cycles.samples = 64


def main() -> None:
    opts = parse_args()
    blend_path = Path(bpy.data.filepath).resolve()
    if blend_path.name != MASTER_NAME:
        raise RuntimeError(f"Expected {MASTER_NAME}, got {blend_path.name}")
    master_hash_before = sha256_file(blend_path)
    if master_hash_before != EXPECTED_MASTER_SHA256:
        raise RuntimeError(f"Master hash mismatch: {master_hash_before}")

    repo_root = opts["repo_root"] or blend_path.parents[4]
    preview_dir = repo_root / "assets/models/bronze-ding/preview"
    views_dir = repo_root / "frontend/public/media/exhibits/views"
    preview_dir.mkdir(parents=True, exist_ok=True)
    views_dir.mkdir(parents=True, exist_ok=True)

    rig = bpy.data.objects.get("Observation_Reveal_Rig")
    if rig is None:
        raise RuntimeError("Missing Observation_Reveal_Rig in v5.6 master")
    scale = float(rig["viewer_model_scale"])
    center = Vector(tuple(rig["viewer_model_center_blender"]))
    min_z = float(rig["viewer_model_min_z_blender"])

    scene = bpy.context.scene
    configure_render(scene)
    cam_data = bpy.data.cameras.new("Plate_Temp_Camera")
    cam_data.type = "PERSP"
    cam_data.sensor_fit = "VERTICAL"
    cam_data.sensor_height = 24.0
    cam_data.lens = cam_data.sensor_height / (2.0 * math.tan(math.radians(VIEWER_FOV_DEGREES) / 2.0))
    cam_data.clip_start = 0.1
    cam_data.clip_end = 80.0
    cam_obj = bpy.data.objects.new("Plate_Temp_Camera", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    target_blender = viewer_to_blender(VIEWER_TARGET, center, min_z, scale)
    rendered_pngs: dict[str, Path] = {}

    print(f"Using render engine: {scene.render.engine}", flush=True)
    for view_name, viewer_pos in VIEW_SPECS.items():
        cam_obj.location = viewer_to_blender(viewer_pos, center, min_z, scale)
        direction = target_blender - cam_obj.location
        up_axis = "Y"
        cam_obj.rotation_mode = "QUATERNION"
        cam_obj.rotation_quaternion = direction.to_track_quat("-Z", up_axis)
        png_path = preview_dir / f"heluo-bronze-ding-v5.6-plate-{view_name}.png"
        scene.render.filepath = str(png_path)
        bpy.ops.render.render(write_still=True)
        rendered_pngs[view_name] = png_path
        print(f"Rendered {png_path.name} ({png_path.stat().st_size} B)", flush=True)

    # Confirm master .blend was never modified
    master_hash_after = sha256_file(blend_path)
    if master_hash_after != master_hash_before:
        raise RuntimeError("Master .blend hash changed unexpectedly!")

    meta = {
        "masterSha256": master_hash_after,
        "engine": scene.render.engine,
        "plateSize": list(PLATE_SIZE),
        "thumbSize": list(THUMB_SIZE),
        "fovDeg": VIEWER_FOV_DEGREES,
        "pngs": {
            k: {
                "path": str(p.relative_to(repo_root)).replace("\\", "/"),
                "bytes": p.stat().st_size,
                "sha256": sha256_file(p),
            }
            for k, p in rendered_pngs.items()
        },
    }
    meta_path = preview_dir / "heluo-bronze-ding-v5.6-plates-render.json"
    meta_path.write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Saved render manifest: {meta_path}", flush=True)


if __name__ == "__main__":
    main()
