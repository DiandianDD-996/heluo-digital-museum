"""Export the named Blender camera path as the browser's versioned JSON source.

Run in Blender 5.2 LTS after opening heluo-bronze-ding-v5.6.blend:
  blender --background heluo-bronze-ding-v5.6.blend --python export_heluo_ding_observation_path.py
"""

from __future__ import annotations

import json
import math
import os
import sys
import tempfile
from pathlib import Path

import bpy
from mathutils import Vector


RIG_NAME = "Observation_Reveal_Rig"
CAMERA_NAME = "Observation_Reveal_Camera"
TARGET_NAME = "Observation_Reveal_Target"
MARKER_NAMES = ("OBSERVATION_SIDE", "OBSERVATION_REVEAL", "OBSERVATION_BACK")


def project_root() -> Path:
    return Path(__file__).resolve().parents[4]


def viewer_position(point: Vector, center: Vector, min_z: float, scale: float, base_offset: float) -> list[float]:
    # Invert Blender Z-up -> glTF/Three.js Y-up coordinates and the viewer's
    # existing 3.35-unit model normalization.
    return [
        (point.x - center.x) * scale,
        (point.z - min_z) * scale + base_offset,
        -(point.y - center.y) * scale,
    ]


def blender_arguments() -> list[str]:
    if "--" not in sys.argv:
        return []
    return sys.argv[sys.argv.index("--") + 1 :]


def output_path() -> Path:
    arguments = blender_arguments()
    if arguments:
        if len(arguments) != 2 or arguments[0] != "--output":
            raise ValueError("Expected --output <new JSON file>.")
        destination = Path(arguments[1]).resolve()
        if destination.suffix.lower() != ".json":
            raise ValueError("Only JSON output is supported.")
        return destination
    return project_root() / "frontend" / "src" / "lib" / "exhibit-data" / "heluoDingObservationPath.json"


def main() -> None:
    if bpy.app.version[:2] != (5, 2):
        raise RuntimeError(f"This export was validated for Blender 5.2 LTS, got {bpy.app.version_string}.")
    if Path(bpy.data.filepath).name != "heluo-bronze-ding-v5.6.blend":
        raise RuntimeError("Open the versioned v5.6 Blender master before exporting.")

    scene = bpy.context.scene
    rig = bpy.data.objects.get(RIG_NAME)
    camera = bpy.data.objects.get(CAMERA_NAME)
    target = bpy.data.objects.get(TARGET_NAME)
    if rig is None or camera is None or target is None:
        raise RuntimeError("The named Observation_Reveal rig, camera, and target are required.")
    if scene.camera != camera:
        raise RuntimeError("Scene camera does not reference Observation_Reveal_Camera.")
    if int(scene.get("observation_path_schema", -1)) != 1:
        raise RuntimeError("The observation camera master does not declare schema version 1.")
    if not camera.animation_data or not camera.animation_data.action or camera.animation_data.action.name != "Observation_Reveal_Camera_v01":
        raise RuntimeError("The camera's named Blender action is missing.")
    if not target.animation_data or not target.animation_data.action or target.animation_data.action.name != "Observation_Reveal_Target_v01":
        raise RuntimeError("The target's named Blender action is missing.")

    markers = {marker.name: marker for marker in scene.timeline_markers}
    if any(name not in markers for name in MARKER_NAMES):
        raise RuntimeError(f"Expected timeline markers {MARKER_NAMES}.")
    fps = scene.render.fps / scene.render.fps_base
    if not math.isfinite(fps) or fps <= 0:
        raise RuntimeError("The master frame rate is invalid.")
    center = Vector(rig["viewer_model_center_blender"])
    min_z = float(rig["viewer_model_min_z_blender"])
    scale = float(rig["viewer_model_scale"])
    base_offset = float(rig["viewer_base_offset"])
    if not all(math.isfinite(value) for value in (*center, min_z, scale, base_offset)) or scale <= 0:
        raise RuntimeError("The stored model-to-viewer coordinate mapping is invalid.")

    prior_frame = scene.frame_current
    frames = []
    id_by_marker = {
        "OBSERVATION_SIDE": "side",
        "OBSERVATION_REVEAL": "reveal",
        "OBSERVATION_BACK": "back",
    }
    first_frame = markers[MARKER_NAMES[0]].frame
    for marker_name in MARKER_NAMES:
        frame = markers[marker_name].frame
        if frame < scene.frame_start or frame > scene.frame_end:
            raise RuntimeError(f"{marker_name} lies outside the Blender scene range.")
        scene.frame_set(frame)
        bpy.context.view_layer.update()
        depsgraph = bpy.context.evaluated_depsgraph_get()
        evaluated_camera = camera.evaluated_get(depsgraph)
        evaluated_target = target.evaluated_get(depsgraph)
        camera_position = viewer_position(evaluated_camera.matrix_world.translation, center, min_z, scale, base_offset)
        look_at = viewer_position(evaluated_target.matrix_world.translation, center, min_z, scale, base_offset)
        fov = math.degrees(float(camera.data.angle_y))
        time_ms = round((frame - first_frame) / fps * 1000)
        if not all(math.isfinite(value) for value in (*camera_position, *look_at, fov, time_ms)):
            raise RuntimeError(f"{marker_name} contains a non-finite camera value.")
        if not 3.2 <= math.dist(camera_position, look_at) <= 13.5 or math.hypot(*look_at) > 4 or not 1 <= fov <= 89:
            raise RuntimeError(f"{marker_name} contains an invalid camera-target distance or FOV.")
        frames.append(
            {
                "id": id_by_marker[marker_name],
                "frame": frame,
                "timeMs": time_ms,
                "camera": [round(value, 6) for value in camera_position],
                "target": [round(value, 6) for value in look_at],
                "fov": round(fov, 4),
            }
        )
    scene.frame_set(prior_frame)

    if not 0 < frames[1]["timeMs"] < frames[2]["timeMs"] <= 60000:
        raise RuntimeError("The exported path must contain side, reveal, and back poses in order.")
    path = {
        "schemaVersion": 1,
        "coordinateSystem": "three-y-up",
        "units": "normalized-viewer-world",
        "sourceMaster": "heluo-bronze-ding-v5.6.blend",
        "sourceActions": [camera.animation_data.action.name, target.animation_data.action.name],
        "fps": round(fps, 4),
        "durationMs": frames[-1]["timeMs"],
        "frames": frames,
    }
    destination = output_path()
    destination.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary_name = tempfile.mkstemp(prefix=f".{destination.stem}.", suffix=".tmp", dir=destination.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as stream:
            json.dump(path, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
        if destination.is_file() and destination.read_bytes() == Path(temporary_name).read_bytes():
            print("Existing JSON verified identical; no rewrite needed.")
        else:
            # Both names are local to one directory. Linking fails atomically if the output exists.
            os.link(temporary_name, destination)
        os.unlink(temporary_name)
    except Exception:
        try:
            os.unlink(temporary_name)
        except FileNotFoundError:
            pass
        raise
    print(f"Exported {len(frames)} Blender camera poses to {destination}")
    for item in frames:
        print(f"{item['id']}: frame={item['frame']} timeMs={item['timeMs']} fov={item['fov']} camera={item['camera']} target={item['target']}")


if __name__ == "__main__":
    main()
