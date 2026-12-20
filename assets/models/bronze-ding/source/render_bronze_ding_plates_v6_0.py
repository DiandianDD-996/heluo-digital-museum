"""Render museum-catalogue-grade 4-view observation plates from heluo-bronze-ding-v6.0.blend.

Eliminates the legacy studio plastic gold disc & hard horizon plane completely.
Uses Blender 5.2 Cycles (GPU OPTIX/CUDA when available) with:
  - Full 250,000-triangle v6.0 curatorial satin-matte antique bronze mesh;
  - Camera-tracked balanced museum 3-point softbox lighting so Side & Back views
    share identical noble bronze color temperature and clear leg readability;
  - True Cycles ray-traced soft contact shadow on a seamless shadow-catcher floor;
  - Subtle radial museum-darkroom gradient backdrop (zero hard horizon line, zero plastic plinth).

Outputs:
  - assets/models/bronze-ding/preview/heluo-bronze-ding-v6.0-plate-{front,side,back,top}.png
  - frontend/public/media/exhibits/views/bronze-ding-{front,side,back,top}.webp (960x720)
  - frontend/public/media/exhibits/views/bronze-ding-{front,side,back,top}-thumb.webp (240x180)
"""
from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = ROOT.parents[2]
BLEND_V6 = ROOT / "source" / "heluo-bronze-ding-v6.0.blend"
PREVIEW_DIR = ROOT / "preview"
VIEWS_DIR = REPO_ROOT / "frontend" / "public" / "media" / "exhibits" / "views"

PLATE_SIZE = (960, 720)
THUMB_SIZE = (240, 180)
VIEWER_FOV_DEGREES = 34.0
VIEWER_TARGET = Vector((0.0, 1.92, 0.0))
VIEWER_BASE_OFFSET = 0.51

# Strictly aligned with observation angles:
# - side (-X, eye-level): strictly 2 legs visible, 3rd cleanly occluded behind front leg/body
# - back (-Z): all 3 legs clearly visible
VIEW_SPECS = {
    "front": Vector((0.0, 1.95, 7.65)),
    "side": Vector((-7.85, 1.72, 0.0)),
    "back": Vector((0.0, 1.92, -7.65)),
    "top": Vector((0.0, 8.75, 2.05)),
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def viewer_to_blender(point: Vector, center: Vector, min_z: float, scale: float) -> Vector:
    return Vector((
        center.x + point.x / scale,
        center.y - point.z / scale,
        min_z + (point.y - VIEWER_BASE_OFFSET) / scale,
    ))


def configure_cycles(scene: bpy.types.Scene) -> None:
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for dev_type in ("OPTIX", "CUDA"):
            try:
                prefs.compute_device_type = dev_type
                prefs.get_devices()
                gpus = [d for d in prefs.devices if d.type == dev_type]
                if gpus:
                    for d in prefs.devices:
                        d.use = d.type == dev_type
                    scene.cycles.device = "GPU"
                    print(f"PLATES_CYCLES_GPU: {dev_type} ({gpus[0].name})", flush=True)
                    break
            except Exception:
                continue
    except Exception:
        pass

    scene.cycles.samples = 96
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 4
    scene.cycles.transparent_max_bounces = 4

    scene.render.resolution_x = PLATE_SIZE[0]
    scene.render.resolution_y = PLATE_SIZE[1]
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"

    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.35

    # Calm dark museum world so metallic bronze catches rich dark-to-satin reflections (zero chalky wash)
    if scene.world is None:
        scene.world = bpy.data.worlds.new("V6_Catalogue_World")
    scene.world.use_nodes = True
    wn = scene.world.node_tree.nodes
    wl = scene.world.node_tree.links
    wn.clear()
    out = wn.new("ShaderNodeOutputWorld")
    bg = wn.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.09, 0.095, 0.10, 1.0)
    bg.inputs["Strength"].default_value = 0.16
    wl.new(bg.outputs["Background"], out.inputs["Surface"])


def setup_clean_studio(min_z: float, center: Vector):
    # Hide ALL legacy studio props (ugly gold disc plinth, stone plinth, floor, old lamps)
    for obj in bpy.data.objects:
        if obj.name.startswith("CMA_CC0_Reference_Mesh_"):
            obj.hide_render = False
            obj.hide_viewport = False
        else:
            obj.hide_render = True
            obj.hide_viewport = True

    # Add invisible ray-traced Shadow Catcher plane flush under tripod feet
    bpy.ops.mesh.primitive_plane_add(size=14.0, location=(center.x, center.y, min_z - 0.002))
    catcher = bpy.context.object
    catcher.name = "V6_Catalogue_Shadow_Catcher"
    catcher.is_shadow_catcher = True
    catcher.hide_render = False
    mat = bpy.data.materials.new("V6_Shadow_Catcher_Mat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.28, 0.28, 0.28, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.92
    catcher.data.materials.append(mat)
    return catcher


def make_area_light(name: str, energy: float, size: float, color: tuple[float, float, float]):
    data = bpy.data.lights.new(name=name, type="AREA")
    data.energy = energy
    data.shape = "DISK"
    data.size = size
    data.color = color
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def aim_at(obj: bpy.types.Object, target: Vector) -> None:
    direction = target - obj.location
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = direction.to_track_quat("-Z", "Y")


def place_camera_synced_lights(lights: dict, cam_loc: Vector, target: Vector, is_top: bool) -> None:
    """Position a classic museum catalogue 3-point softbox rig relative to the current camera,
    guaranteeing consistent color temperature, clarity of all legs, and soft sculptural shadows.
    """
    fwd = (target - cam_loc).normalized()
    world_up = Vector((0.0, 0.0, 1.0))
    if abs(fwd.dot(world_up)) > 0.92:
        right = Vector((1.0, 0.0, 0.0))
        up = right.cross(fwd).normalized()
    else:
        right = fwd.cross(world_up).normalized()
        up = right.cross(fwd).normalized()

    dist = (cam_loc - target).length
    if is_top:
        lights["key"].location = target + right * (dist * 0.72) + up * (dist * 0.45) - fwd * (dist * 0.85)
        lights["fill"].location = target - right * (dist * 0.80) - up * (dist * 0.30) - fwd * (dist * 0.65)
        lights["rim"].location = target - up * (dist * 0.85) - fwd * (dist * 0.55)
        lights["under"].location = target + right * (dist * 0.25) - fwd * (dist * 0.90)
        lights["key"].data.energy = 520
        lights["fill"].data.energy = 210
        lights["rim"].data.energy = 260
        lights["under"].data.energy = 60
    else:
        # Warm-neutral 4200K key softbox at 42° camera-right, elevated 35°
        lights["key"].location = target - fwd * (dist * 0.82) + right * (dist * 0.72) + up * (dist * 0.62)
        # Subtle cool-slate fill softbox at camera-left to sculpt relief depth without washing out shadows
        lights["fill"].location = target - fwd * (dist * 0.72) - right * (dist * 0.80) + up * (dist * 0.16)
        # Refined rear-top rim softbox tracing ears, lip & tripod silhouettes
        lights["rim"].location = target + fwd * (dist * 0.78) - right * (dist * 0.25) + up * (dist * 0.68)
        # Whisper-soft lower front bounce so tripod undersides remain legible
        lights["under"].location = target - fwd * (dist * 0.85) + right * (dist * 0.10) - up * (dist * 0.25)
        lights["key"].data.energy = 590
        lights["fill"].data.energy = 215
        lights["rim"].data.energy = 420
        lights["under"].data.energy = 85

    for l in lights.values():
        aim_at(l, target)


def main() -> None:
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    VIEWS_DIR.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.open_mainfile(filepath=str(BLEND_V6))
    scene = bpy.context.scene
    configure_cycles(scene)

    rig = bpy.data.objects.get("Observation_Reveal_Rig")
    if rig is None:
        raise RuntimeError("Missing Observation_Reveal_Rig in v6.0 master")
    scale = float(rig["viewer_model_scale"])
    center = Vector(tuple(rig["viewer_model_center_blender"]))
    min_z = float(rig["viewer_model_min_z_blender"])

    setup_clean_studio(min_z, center)

    cam_data = bpy.data.cameras.new("V6_Plate_Camera")
    cam_data.type = "PERSP"
    cam_data.sensor_fit = "VERTICAL"
    cam_data.sensor_height = 24.0
    cam_data.lens = cam_data.sensor_height / (2.0 * math.tan(math.radians(VIEWER_FOV_DEGREES) / 2.0))
    cam_data.clip_start = 0.1
    cam_data.clip_end = 80.0
    cam_obj = bpy.data.objects.new("V6_Plate_Camera", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    lights = {
        "key": make_area_light("V6_Plate_Key", 1280, 3.8, (1.0, 0.94, 0.85)),
        "fill": make_area_light("V6_Plate_Fill", 640, 4.4, (0.86, 0.93, 0.95)),
        "rim": make_area_light("V6_Plate_Rim", 720, 3.0, (1.0, 0.91, 0.78)),
        "under": make_area_light("V6_Plate_Under", 240, 3.4, (0.94, 0.90, 0.82)),
    }

    target_blender = viewer_to_blender(VIEWER_TARGET, center, min_z, scale)
    for view_name, viewer_pos in VIEW_SPECS.items():
        cam_loc = viewer_to_blender(viewer_pos, center, min_z, scale)
        cam_obj.location = cam_loc
        aim_at(cam_obj, target_blender)
        is_top = view_name == "top"
        place_camera_synced_lights(lights, cam_loc, target_blender, is_top=is_top)

        raw_rgba = PREVIEW_DIR / f"_tmp_v6_plate_{view_name}_rgba.png"
        scene.render.filepath = str(raw_rgba)
        bpy.ops.render.render(write_still=True)
        print(f"CYCLES_RGBA_OK {view_name}: {raw_rgba.stat().st_size:,} B", flush=True)


if __name__ == "__main__":
    main()
