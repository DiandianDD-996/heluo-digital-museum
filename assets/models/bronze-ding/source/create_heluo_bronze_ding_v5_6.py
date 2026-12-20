"""Derive the v5.6 observation-camera master from the immutable v5.5 source.

Run with Blender 5.2 LTS:
  blender --background heluo-bronze-ding-v5.5.blend --python create_heluo_bronze_ding_v5_6.py

The model meshes and packed textures are retained byte-for-byte inside the new
blend. The optional --render-preview flag renders the three named camera poses.
"""

from __future__ import annotations

import hashlib
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


SOURCE_NAME = "heluo-bronze-ding-v5.5.blend"
TARGET_NAME = "heluo-bronze-ding-v5.6.blend"
CAMERA_NAME = "Observation_Reveal_Camera"
TARGET_OBJECT_NAME = "Observation_Reveal_Target"
RIG_NAME = "Observation_Reveal_Rig"
FPS = 24
FRAMES = {"OBSERVATION_SIDE": 1, "OBSERVATION_REVEAL": 73, "OBSERVATION_BACK": 145}
VIEWER_TARGET = Vector((0.0, 1.75, 0.0))
VIEWER_SIDE_CAMERA = Vector((-10.5, 1.75, 0.0))
VIEWER_BACK_CAMERA = Vector((0.0, 1.75, -10.5))
VIEWER_MODEL_HEIGHT = 3.35
VIEWER_BASE_OFFSET = 0.51
VIEWER_FOV_DEGREES = 37.0


def blender_arguments() -> set[str]:
    if "--" not in sys.argv:
        return set()
    return set(sys.argv[sys.argv.index("--") + 1 :])


def checksum(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def create_collection(name: str, parent: bpy.types.Collection) -> bpy.types.Collection:
    collection = bpy.data.collections.get(name)
    if collection is None:
        collection = bpy.data.collections.new(name)
    if collection.name not in {child.name for child in parent.children}:
        parent.children.link(collection)
    return collection


def move_object(obj: bpy.types.Object, collection: bpy.types.Collection) -> None:
    for current in tuple(obj.users_collection):
        current.objects.unlink(obj)
    collection.objects.link(obj)


def viewer_to_blender(point: Vector, center: Vector, min_z: float, scale: float) -> Vector:
    # The glTF Y-up coordinates correspond to (Blender X, Z, -Y).
    return Vector(
        (
            center.x + point.x / scale,
            center.y - point.z / scale,
            min_z + (point.y - VIEWER_BASE_OFFSET) / scale,
        )
    )


def set_linear_interpolation(obj: bpy.types.Object) -> None:
    animation = obj.animation_data
    action = animation.action if animation else None
    if action is None:
        raise RuntimeError(f"{obj.name} has no named camera-path action.")

    fcurves = []
    legacy_curves = getattr(action, "fcurves", None)
    if legacy_curves is not None:
        fcurves.extend(legacy_curves)
    else:
        slot = getattr(animation, "action_slot", None)
        for layer in getattr(action, "layers", ()):
            for strip in getattr(layer, "strips", ()):
                if slot is None:
                    continue
                try:
                    channelbag = strip.channelbag(slot)
                except (AttributeError, TypeError):
                    channelbag = None
                if channelbag is not None:
                    fcurves.extend(channelbag.fcurves)

    if not fcurves:
        raise RuntimeError(f"Could not inspect Blender 5.2 action curves for {obj.name}.")
    for curve in fcurves:
        for key in curve.keyframe_points:
            key.interpolation = "LINEAR"
        curve.update()


def smoothstep(value: float) -> float:
    t = min(max(value, 0.0), 1.0)
    return t * t * (3.0 - 2.0 * t)


def main() -> None:
    arguments = blender_arguments()
    source = Path(bpy.data.filepath).resolve()
    if source.name != SOURCE_NAME:
        raise RuntimeError(f"Open {SOURCE_NAME} first; the v5.5 source is never changed.")
    if bpy.app.version[:2] != (5, 2):
        raise RuntimeError(f"This derivative is authored for Blender 5.2 LTS, got {bpy.app.version_string}.")

    target_file = source.with_name(TARGET_NAME)
    if target_file.exists():
        raise FileExistsError(f"{target_file} exists; regenerate in an isolated copy of the source folder.")
    if "--render-preview" in arguments and any((source.parents[1] / "preview").glob("heluo-bronze-ding-v5.6-*.png")):
        raise FileExistsError("Preview images exist; use an isolated copy of the source folder.")
    source_hash = checksum(source)
    if source_hash != "808580e139d7396108a6360e2f2479a50d2a8caddbdd0d79a28dd00dcbef320f":
        raise RuntimeError("The input is not the verified v5.5 master.")

    mesh_objects = sorted(
        (obj for obj in bpy.data.objects if obj.type == "MESH" and "CMA_CC0" in obj.name),
        key=lambda obj: obj.name,
    )
    if len(mesh_objects) != 3:
        raise RuntimeError(f"Expected three source reconstruction meshes; found {len(mesh_objects)}.")
    original_geometry = {
        obj.name: (len(obj.data.vertices), len(obj.data.polygons), tuple(obj.dimensions))
        for obj in mesh_objects
    }

    root = create_collection("DING_V56_MASTER", bpy.context.scene.collection)
    object_collection = create_collection("01_CMA_CC0_DIGITAL_RECONSTRUCTION", root)
    stage_collection = create_collection("02_STUDIO_STAGE_RENDER_ONLY", root)
    lighting_collection = create_collection("03_STUDIO_LIGHTS_RENDER_ONLY", root)
    rig_collection = create_collection("04_OBSERVATION_REVEAL_CAMERA_RIG", root)
    other_collection = create_collection("05_OTHER_SOURCE_OBJECTS", root)

    for obj in tuple(bpy.context.scene.objects):
        if obj in mesh_objects:
            mesh_id = obj.name.rsplit("_", 1)[-1]
            obj.name = f"CMA_CC0_Reference_Mesh_{mesh_id}"
            obj.data.name = f"CMA_CC0_Reference_Geometry_{mesh_id}"
            obj["historical_component"] = "Unspecified source mesh; no component attribution added."
            obj["source_note"] = "Cleveland Museum of Art 1962.281 CC0 reference; project digital reconstruction."
            move_object(obj, object_collection)
        elif obj.type == "LIGHT":
            # Lift the feet on the two shadow-facing views without changing the PBR maps.
            if obj.name.endswith("Cool_Fill"):
                obj.data.energy = 475.0
            elif obj.name.endswith("Rim_Light"):
                obj.data.energy = 565.0
            obj.name = obj.name.replace("V5_4_", "Studio_")
            move_object(obj, lighting_collection)
        elif obj.type == "CAMERA":
            obj.name = "Studio_Render_Camera"
            move_object(obj, stage_collection)
        elif obj.type == "MESH" and any(word in obj.name.lower() for word in ("floor", "plinth", "inlay", "base")):
            obj.name = obj.name.replace("V5_4_Render_", "Studio_Render_")
            move_object(obj, stage_collection)
        else:
            move_object(obj, other_collection)

    for material in bpy.data.materials:
        if "Authentic_Aged_Bronze" in material.name:
            material.name = "Project_Digital_Aged_Bronze_PBR"
            material["appearance_note"] = (
                "Project PBR appearance derived from the digital reconstruction; "
                "not a measurement of the original object's color or condition."
            )

    for image in bpy.data.images:
        if image.source == "FILE" and image.packed_file is None:
            image.pack()
    if any(image.source == "FILE" and image.packed_file is None for image in bpy.data.images):
        raise RuntimeError("The derived master contains an external, unpacked image.")

    minimum = Vector((math.inf, math.inf, math.inf))
    maximum = Vector((-math.inf, -math.inf, -math.inf))
    for obj in mesh_objects:
        for vertex in obj.data.vertices:
            world = obj.matrix_world @ vertex.co
            minimum.x = min(minimum.x, world.x)
            minimum.y = min(minimum.y, world.y)
            minimum.z = min(minimum.z, world.z)
            maximum.x = max(maximum.x, world.x)
            maximum.y = max(maximum.y, world.y)
            maximum.z = max(maximum.z, world.z)
    size = maximum - minimum
    scale = VIEWER_MODEL_HEIGHT / max(size.x, size.y, size.z)
    center = (minimum + maximum) * 0.5
    side_angle = math.atan2(VIEWER_SIDE_CAMERA.x - VIEWER_TARGET.x, VIEWER_SIDE_CAMERA.z - VIEWER_TARGET.z)
    back_angle = -math.pi
    reveal_angle = (side_angle + back_angle) * 0.5
    reveal_radius = (
        math.hypot(VIEWER_SIDE_CAMERA.x - VIEWER_TARGET.x, VIEWER_SIDE_CAMERA.z - VIEWER_TARGET.z)
        + math.hypot(VIEWER_BACK_CAMERA.x - VIEWER_TARGET.x, VIEWER_BACK_CAMERA.z - VIEWER_TARGET.z)
    ) * 0.5
    viewer_reveal_camera = Vector(
        (
            VIEWER_TARGET.x + math.sin(reveal_angle) * reveal_radius,
            VIEWER_TARGET.y,
            VIEWER_TARGET.z + math.cos(reveal_angle) * reveal_radius,
        )
    )
    viewer_keyframes = {
        "OBSERVATION_SIDE": VIEWER_SIDE_CAMERA,
        "OBSERVATION_REVEAL": viewer_reveal_camera,
        "OBSERVATION_BACK": VIEWER_BACK_CAMERA,
    }

    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.fps_base = 1.0
    scene.frame_start = FRAMES["OBSERVATION_SIDE"]
    scene.frame_end = FRAMES["OBSERVATION_BACK"]
    scene["observation_path_schema"] = 1
    scene["observation_path_coordinate_system"] = "glTF Y-up; normalized Three.js exhibit world units"
    scene["observation_path_model_scale"] = scale

    rig = bpy.data.objects.get(RIG_NAME)
    if rig is None:
        rig = bpy.data.objects.new(RIG_NAME, None)
        rig.empty_display_type = "PLAIN_AXES"
        rig.empty_display_size = 0.32
        rig_collection.objects.link(rig)
    rig["source_master"] = SOURCE_NAME
    rig["source_sha256"] = source_hash
    rig["source_mesh_count"] = len(mesh_objects)
    rig["source_vertex_count"] = sum(len(obj.data.vertices) for obj in mesh_objects)
    rig["source_polygon_count"] = sum(len(obj.data.polygons) for obj in mesh_objects)
    rig["viewer_model_scale"] = scale
    rig["viewer_model_center_blender"] = list(center)
    rig["viewer_model_min_z_blender"] = minimum.z
    rig["viewer_base_offset"] = VIEWER_BASE_OFFSET

    observation_target = bpy.data.objects.get(TARGET_OBJECT_NAME)
    if observation_target is None:
        observation_target = bpy.data.objects.new(TARGET_OBJECT_NAME, None)
        observation_target.empty_display_type = "SPHERE"
        observation_target.empty_display_size = 0.12
        rig_collection.objects.link(observation_target)
    observation_target.hide_render = True
    observation_target["purpose"] = "Animated look-at target for the project observation camera."

    camera = bpy.data.objects.get(CAMERA_NAME)
    if camera is None:
        camera_data = bpy.data.cameras.new(CAMERA_NAME)
        camera = bpy.data.objects.new(CAMERA_NAME, camera_data)
        rig_collection.objects.link(camera)
    camera.data.type = "PERSP"
    camera.data.sensor_fit = "VERTICAL"
    camera.data.sensor_height = 24.0
    camera.data.lens = camera.data.sensor_height / (2.0 * math.tan(math.radians(VIEWER_FOV_DEGREES) / 2.0))
    camera.data.clip_start = 0.1
    camera.data.clip_end = 80.0
    camera.data["fov_source"] = "ThreeExhibitViewer PerspectiveCamera(37, 1, 0.1, 80)"
    camera.rotation_mode = "QUATERNION"
    camera["aim_target"] = TARGET_OBJECT_NAME
    camera["animation_role"] = "Camera movement only; rotations are baked to face the animated target."

    camera.animation_data_clear()
    observation_target.animation_data_clear()
    target_position = viewer_to_blender(VIEWER_TARGET, center, minimum.z, scale)
    camera_action_name = "Observation_Reveal_Camera_v01"
    target_action_name = "Observation_Reveal_Target_v01"
    for marker_name, frame in FRAMES.items():
        if marker_name in scene.timeline_markers:
            scene.timeline_markers.remove(scene.timeline_markers[marker_name])
        scene.timeline_markers.new(marker_name, frame=frame)
        observation_target.location = target_position
        observation_target.keyframe_insert(data_path="location", frame=frame, group="Look-at target")

    frames = sorted(FRAMES.values())
    for frame in range(frames[0], frames[-1] + 1):
        if frame <= frames[1]:
            start, end = VIEWER_SIDE_CAMERA, viewer_reveal_camera
            start_frame, end_frame = frames[0], frames[1]
        else:
            start, end = viewer_reveal_camera, VIEWER_BACK_CAMERA
            start_frame, end_frame = frames[1], frames[2]
        progress = smoothstep((frame - start_frame) / (end_frame - start_frame))
        viewer_camera = start.lerp(end, progress)
        camera.location = viewer_to_blender(viewer_camera, center, minimum.z, scale)
        camera.rotation_quaternion = (target_position - camera.location).to_track_quat("-Z", "Y")
        camera.keyframe_insert(data_path="location", frame=frame, group="Camera path")
        camera.keyframe_insert(data_path="rotation_quaternion", frame=frame, group="Camera path")
    camera.animation_data.action.name = camera_action_name
    observation_target.animation_data.action.name = target_action_name
    set_linear_interpolation(camera)
    set_linear_interpolation(observation_target)

    scene.camera = camera
    scene.frame_set(FRAMES["OBSERVATION_SIDE"])
    bpy.context.view_layer.update()

    for obj in mesh_objects:
        source_key = next(key for key in original_geometry if key.endswith(obj.name.rsplit("_", 1)[-1]))
        expected_vertices, expected_polygons, _ = original_geometry[source_key]
        if len(obj.data.vertices) != expected_vertices or len(obj.data.polygons) != expected_polygons:
            raise RuntimeError(f"Mesh topology changed unexpectedly for {obj.name}.")
    if len(mesh_objects) != int(rig["source_mesh_count"]):
        raise RuntimeError("The number of reference meshes changed during organization.")

    scene.render.filepath = "//../preview/heluo-bronze-ding-v5.6-"
    bpy.ops.wm.save_as_mainfile(filepath=str(target_file), check_existing=False)
    print(f"Created Blender {bpy.app.version_string} source master: {target_file}")
    print(
        "Source SHA-256: "
        f"{source_hash}; meshes={rig['source_mesh_count']}; "
        f"vertices={rig['source_vertex_count']}; polygons={rig['source_polygon_count']}; "
        f"scale={scale:.8f}; camera actions={camera.animation_data.action.name}, "
        f"{observation_target.animation_data.action.name}"
    )
    if "--render-preview" in arguments:
        preview_dir = source.parents[1] / "preview"
        preview_dir.mkdir(parents=True, exist_ok=True)
        for marker_name, frame in FRAMES.items():
            scene.frame_set(frame)
            scene.render.resolution_x = 640
            scene.render.resolution_y = 760
            scene.render.resolution_percentage = 100
            scene.render.image_settings.file_format = "PNG"
            scene.render.filepath = str(preview_dir / f"heluo-bronze-ding-v5.6-{marker_name.lower().replace('observation_', '')}.png")
            bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
