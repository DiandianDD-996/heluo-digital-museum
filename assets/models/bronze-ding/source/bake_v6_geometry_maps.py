"""Bake genuine 3D geometric AO and multi-scale curvature/cavity maps in Blender 5.2 Cycles.

Reads heluo-bronze-ding-v5.6.blend read-only (250,000 full-resolution triangles),
joins a temporary in-memory copy of the 3 reference meshes so all UVs bake cleanly
in one pass without cross-mesh overwrite, and saves deterministic 2048x2048 PNG maps:
  - textures/v6.0/v6_baked_ao.png          (macro + medium 3D ambient occlusion)
  - textures/v6.0/v6_baked_cavity.png      (fine micro-crevice occlusion, dist=0.028)
  - textures/v6.0/v6_baked_pointiness.png  (vertex-level geometric convexity/ridge mask)
"""
from pathlib import Path
import bpy

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "source"
TEX_DIR = SRC / "textures" / "v6.0"
TEX_DIR.mkdir(parents=True, exist_ok=True)
V56_BLEND = SRC / "heluo-bronze-ding-v5.6.blend"
BAKE_SIZE = 2048


def configure_cycles(samples: int = 32):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    # Try GPU if CUDA/OPTIX is already enabled in Blender prefs, otherwise fast CPU with OpenMP
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for device_type in ("OPTIX", "CUDA"):
            try:
                prefs.compute_device_type = device_type
                prefs.get_devices()
                gpu_devs = [d for d in prefs.devices if d.type == device_type]
                if gpu_devs:
                    for d in prefs.devices:
                        d.use = d.type == device_type
                    scene.cycles.device = "GPU"
                    print(f"CYCLES_DEVICE: GPU ({device_type}, {gpu_devs[0].name})")
                    break
            except Exception:
                continue
    except Exception:
        pass
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = False
    scene.render.bake.use_selected_to_active = False
    scene.render.bake.margin = 10
    scene.render.bake.margin_type = "EXTEND"
    scene.render.bake.use_clear = True
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0


def build_merged_bake_mesh():
    meshes = sorted(
        [o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith("CMA_CC0_Reference_Mesh_")],
        key=lambda o: o.name,
    )
    if not meshes:
        raise RuntimeError("No CMA_CC0_Reference_Mesh_* objects found")

    # Hide all non-artifact objects (plinth/floor) so they do not cast false occlusion
    for o in bpy.data.objects:
        if o not in meshes:
            o.hide_render = True
            o.hide_viewport = True

    clones = []
    for o in meshes:
        # Remove decimate so bake runs on all 250,000 triangles
        for mod in list(o.modifiers):
            if mod.type == "DECIMATE":
                o.modifiers.remove(mod)
        dup = o.copy()
        dup.data = o.data.copy()
        bpy.context.scene.collection.objects.link(dup)
        clones.append(dup)
        o.hide_render = True
        o.hide_viewport = True

    bpy.ops.object.select_all(action="DESELECT")
    for c in clones:
        c.select_set(True)
    bpy.context.view_layer.objects.active = clones[0]
    bpy.ops.object.join()
    merged = bpy.context.view_layer.objects.active
    merged.name = "V6_Temp_Bake_Target"
    for poly in merged.data.polygons:
        poly.use_smooth = True
    print(f"BAKE_TARGET: verts={len(merged.data.vertices)} polys={len(merged.data.polygons)}")
    return merged


def bake_emit_shader(obj, out_name: str, build_graph_fn, samples: int = 32):
    bpy.context.scene.cycles.samples = samples
    img = bpy.data.images.new(out_name, width=BAKE_SIZE, height=BAKE_SIZE, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "Non-Color"

    mat = bpy.data.materials.new(f"BakeMat_{out_name}")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    emit = nodes.new("ShaderNodeEmission")
    links.new(emit.outputs["Emission"], out.inputs["Surface"])

    # Active image texture node receives the Cycles bake
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = img
    nodes.active = tex

    build_graph_fn(nodes, links, emit)

    obj.data.materials.clear()
    obj.data.materials.append(mat)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    bpy.ops.object.bake(type="EMIT")
    out_path = TEX_DIR / f"{out_name}.png"
    img.filepath_raw = str(out_path)
    img.file_format = "PNG"
    img.save()
    print(f"BAKED_OK: {out_path} ({out_path.stat().st_size:,} bytes)")


def main():
    bpy.ops.wm.open_mainfile(filepath=str(V56_BLEND))
    configure_cycles(samples=32)
    target = build_merged_bake_mesh()

    # 1. Macro + Medium 3D Ambient Occlusion (sculpted vessel depth & deep recesses)
    def graph_ao(nodes, links, emit):
        ao = nodes.new("ShaderNodeAmbientOcclusion")
        ao.samples = 16
        ao.inputs["Distance"].default_value = 0.22
        links.new(ao.outputs["AO"], emit.inputs["Color"])

    bake_emit_shader(target, "v6_baked_ao", graph_ao, samples=24)

    # 2. Fine Micro-Cavity Occlusion (taotie grooves, cloud-thunder spiral lines, flange roots)
    def graph_cavity(nodes, links, emit):
        ao = nodes.new("ShaderNodeAmbientOcclusion")
        ao.samples = 16
        ao.inputs["Distance"].default_value = 0.032
        links.new(ao.outputs["AO"], emit.inputs["Color"])

    bake_emit_shader(target, "v6_baked_cavity", graph_cavity, samples=24)

    # 3. Geometric Pointiness (convex relief ridges, ears, lip rims vs recessed valleys)
    def graph_pointiness(nodes, links, emit):
        geom = nodes.new("ShaderNodeNewGeometry")
        # Map subtle Blender pointiness [0.44, 0.56] -> [0.0, 1.0] for full 8-bit dynamic range
        mr = nodes.new("ShaderNodeMapRange")
        mr.clamp = True
        mr.inputs["From Min"].default_value = 0.44
        mr.inputs["From Max"].default_value = 0.56
        mr.inputs["To Min"].default_value = 0.0
        mr.inputs["To Max"].default_value = 1.0
        links.new(geom.outputs["Pointiness"], mr.inputs["Value"])
        links.new(mr.outputs["Result"], emit.inputs["Color"])

    bake_emit_shader(target, "v6_baked_pointiness", graph_pointiness, samples=8)


if __name__ == "__main__":
    main()
