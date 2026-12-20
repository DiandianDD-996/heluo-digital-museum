"""Render a seamless 6.0s darkroom spotlight micro-loop from v5.6 master (read-only).

Renders 144 frames (24 fps, 960x540) with the vessel completely stationary and a
gentle sinusoidal spotlight sway returning cleanly to its starting state so the
H.264 MP4 loops seamlessly. Outputs frames to an ignored artifacts directory,
never modifying heluo-bronze-ding-v5.6.blend.
"""

from __future__ import annotations

import hashlib
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


MASTER_NAME = "heluo-bronze-ding-v5.6.blend"
EXPECTED_MASTER_SHA256 = "df0828a8d0d1031510bb4ec480afcd28d3d3d7d88cf1b7dd281537c37e3e4be8"
FPS = 24
DURATION_SECONDS = 6.0
FRAME_COUNT = int(FPS * DURATION_SECONDS)  # 144 frames
WIDTH = 960
HEIGHT = 540
VIEWER_FOV_DEGREES = 37.0
VIEWER_TARGET = Vector((0.0, 1.75, 0.0))
VIEWER_BASE_OFFSET = 0.51
# Subtle heroic three-quarter front angle for poster loop
CAMERA_VIEWER_POS = Vector((-2.6, 2.05, 8.2))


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
    result: dict[str, Path | None] = {"frames_dir": None}
    if "--" not in sys.argv:
        return result
    args = sys.argv[sys.argv.index("--") + 1 :]
    i = 0
    while i < len(args):
        if args[i] == "--frames-dir" and i + 1 < len(args):
            result["frames_dir"] = Path(args[i + 1]).resolve()
            i += 2
        else:
            i += 1
    return result


def main() -> None:
    opts = parse_args()
    blend_path = Path(bpy.data.filepath).resolve()
    if blend_path.name != MASTER_NAME:
        raise RuntimeError(f"Expected {MASTER_NAME}, got {blend_path.name}")
    master_hash_before = sha256_file(blend_path)
    if master_hash_before != EXPECTED_MASTER_SHA256:
        raise RuntimeError(f"Master hash mismatch: {master_hash_before}")

    repo_root = blend_path.parents[4]
    frames_dir = opts["frames_dir"] or (repo_root / "artifacts/bronze-ding-loop-frames")
    frames_dir.mkdir(parents=True, exist_ok=True)
    for old_frame in frames_dir.glob("frame_*.png"):
        old_frame.unlink()

    rig = bpy.data.objects.get("Observation_Reveal_Rig")
    if rig is None:
        raise RuntimeError("Missing Observation_Reveal_Rig in v5.6 master")
    scale = float(rig["viewer_model_scale"])
    center = Vector(tuple(rig["viewer_model_center_blender"]))
    min_z = float(rig["viewer_model_min_z_blender"])

    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.resolution_x = WIDTH
    scene.render.resolution_y = HEIGHT
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.film_transparent = False
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    if scene.world and scene.world.use_nodes:
        bg = next((n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND"), None)
        if bg:
            bg.inputs["Color"].default_value = (0.015, 0.014, 0.012, 1.0)
            bg.inputs["Strength"].default_value = 0.65
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 32

    cam_data = bpy.data.cameras.new("Loop_Temp_Camera")
    cam_data.type = "PERSP"
    cam_data.sensor_fit = "VERTICAL"
    cam_data.sensor_height = 24.0
    cam_data.lens = cam_data.sensor_height / (2.0 * math.tan(math.radians(VIEWER_FOV_DEGREES) / 2.0))
    cam_data.clip_start = 0.1
    cam_data.clip_end = 80.0
    cam_obj = bpy.data.objects.new("Loop_Temp_Camera", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    target_blender = viewer_to_blender(VIEWER_TARGET, center, min_z, scale)
    cam_obj.location = viewer_to_blender(CAMERA_VIEWER_POS, center, min_z, scale)
    cam_obj.rotation_mode = "QUATERNION"
    cam_obj.rotation_quaternion = (target_blender - cam_obj.location).to_track_quat("-Z", "Y")

    # Collect existing studio lights to apply gentle periodic raking sway
    lights = [obj for obj in bpy.data.objects if obj.type == "LIGHT"]
    base_states = [
        (obj, obj.location.copy(), float(obj.data.energy), obj.rotation_euler.copy())
        for obj in lights
    ]
    key_light = next((o for o in lights if "Key" in o.name or "Warm" in o.name), lights[0] if lights else None)
    rim_light = next((o for o in lights if "Rim" in o.name), None)

    print(f"Rendering {FRAME_COUNT} frames ({WIDTH}x{HEIGHT} @ {FPS}fps) with engine={scene.render.engine}", flush=True)
    for i in range(FRAME_COUNT):
        phase = 2.0 * math.pi * (i / FRAME_COUNT)
        s = math.sin(phase)
        c = math.cos(phase) - 1.0  # starts & ends at 0

        for obj, base_loc, base_energy, base_rot in base_states:
            if obj is key_light:
                # Subtle horizontal arc around vessel center + soft breathing intensity
                rel = base_loc - target_blender
                angle = math.radians(14.0) * s
                rx = rel.x * math.cos(angle) - rel.y * math.sin(angle)
                ry = rel.x * math.sin(angle) + rel.y * math.cos(angle)
                obj.location = Vector((target_blender.x + rx, target_blender.y + ry, base_loc.z + 0.08 * c))
                obj.data.energy = base_energy * (1.0 + 0.08 * s)
                obj.rotation_mode = "QUATERNION"
                obj.rotation_quaternion = (target_blender - obj.location).to_track_quat("-Z", "Y")
            elif obj is rim_light:
                obj.data.energy = base_energy * (1.0 - 0.10 * s)
            else:
                obj.location = base_loc
                obj.data.energy = base_energy * (1.0 + 0.03 * math.sin(phase + math.pi * 0.5))

        scene.render.filepath = str(frames_dir / f"frame_{i:04d}.png")
        bpy.ops.render.render(write_still=True)
        if (i + 1) % 24 == 0 or i == 0:
            print(f"  rendered frame {i + 1}/{FRAME_COUNT}", flush=True)

    master_hash_after = sha256_file(blend_path)
    if master_hash_after != master_hash_before:
        raise RuntimeError("Master .blend hash changed unexpectedly!")
    print(f"Loop frames complete in {frames_dir}; master SHA-256 unchanged: {master_hash_after}", flush=True)


if __name__ == "__main__":
    main()
