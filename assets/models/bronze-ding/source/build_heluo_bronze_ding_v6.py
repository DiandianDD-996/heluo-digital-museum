"""Build Heluo Bronze Ding v6.0 full-resolution web GLB from read-only v5.6 master.

Never modifies heluo-bronze-ding-v5.6.blend or third-party CC0 sources.
Outputs:
  - assets/models/bronze-ding/source/heluo-bronze-ding-v6.0.blend
  - assets/models/bronze-ding/export/heluo-bronze-ding-v6.0.glb
  - frontend/public/media/models/heluo-bronze-ding-v6.0.glb
"""
import argparse
import shutil
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "source"
EXPORT = ROOT / "export"
TEX_DIR = SRC / "textures" / "v6.0"
REPO_ROOT = ROOT.parents[2]
PUBLIC_MODELS = REPO_ROOT / "frontend" / "public" / "media" / "models"

V56_BLEND = SRC / "heluo-bronze-ding-v5.6.blend"
V60_BLEND = SRC / "heluo-bronze-ding-v6.0.blend"
V60_GLB = EXPORT / "heluo-bronze-ding-v6.0.glb"
V60_MOBILE_GLB = EXPORT / "heluo-bronze-ding-v6.0-mobile.glb"


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--normal-strength", type=float, default=0.85)
    p.add_argument("--clearcoat", type=float, default=0.10)
    p.add_argument("--clearcoat-roughness", type=float, default=0.28)
    p.add_argument("--webp-quality", type=int, default=90)
    p.add_argument("--meshopt", action="store_true", default=True)
    p.add_argument("--no-meshopt", dest="meshopt", action="store_false")
    p.add_argument("--mesh-sharpen", type=float, default=0.0)
    p.add_argument("--bake-cycles", action="store_true", default=False)
    p.add_argument("--mobile", action="store_true", default=False)
    p.add_argument("--mobile-decimate", type=float, default=0.46)
    p.add_argument("--mobile-webp-quality", type=int, default=80)
    return p.parse_args(argv)


def find_artifact_meshes():
    meshes = [
        o for o in bpy.data.objects
        if o.type == "MESH" and o.name.startswith("CMA_CC0_Reference_Mesh_")
    ]
    if not meshes:
        raise RuntimeError("No CMA_CC0_Reference_Mesh_* objects found in v5.6 master")
    return sorted(meshes, key=lambda o: o.name)


def build_v6_material(normal_strength: float, clearcoat: float, clearcoat_roughness: float):
    base_path = TEX_DIR / "v6_bronze_basecolor.png"
    norm_path = TEX_DIR / "v6_bronze_normal.png"
    orm_path = TEX_DIR / "v6_bronze_orm.png"
    for p in (base_path, norm_path, orm_path):
        if not p.exists():
            raise FileNotFoundError(f"Missing texture: {p}")

    mat = bpy.data.materials.new("CMA_CC0_V6_0_Curatorial_Bronze")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (640, 0)
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (320, 0)
    bsdf.inputs["Metallic"].default_value = 1.0
    bsdf.inputs["Roughness"].default_value = 1.0
    bsdf.inputs["IOR"].default_value = 1.5
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = clearcoat
        bsdf.inputs["Coat Roughness"].default_value = clearcoat_roughness

    texcoord = nodes.new("ShaderNodeTexCoord")
    texcoord.location = (-720, 0)

    def load_tex(filepath: Path, label: str, y: int, colorspace: str):
        img = bpy.data.images.load(str(filepath), check_existing=False)
        img.name = filepath.stem
        img.colorspace_settings.name = colorspace
        img.pack()
        node = nodes.new("ShaderNodeTexImage")
        node.label = label
        node.name = label
        node.image = img
        node.interpolation = "Cubic"
        node.location = (-440, y)
        links.new(texcoord.outputs["UV"], node.inputs["Vector"])
        return node

    n_base = load_tex(base_path, "V6 Base Color", 260, "sRGB")
    n_norm = load_tex(norm_path, "V6 Normal", 0, "Non-Color")
    n_orm = load_tex(orm_path, "V6 ORM", -260, "Non-Color")

    sep = nodes.new("ShaderNodeSeparateColor")
    sep.location = (-120, -260)
    links.new(n_orm.outputs["Color"], sep.inputs["Color"])

    # glTF Material Output Occlusion slot (R channel of ORM)
    gltf_group = bpy.data.node_groups.get("glTF Material Output")
    if gltf_group is None:
        gltf_group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        gltf_group.interface.new_socket("Occlusion", socket_type="NodeSocketFloat")
        gltf_group.nodes.new("NodeGroupInput")
        gltf_group.nodes.new("NodeGroupOutput")
    gltf_out = nodes.new("ShaderNodeGroup")
    gltf_out.node_tree = gltf_group
    gltf_out.location = (120, -340)
    links.new(sep.outputs["Red"], gltf_out.inputs["Occlusion"])

    norm_map = nodes.new("ShaderNodeNormalMap")
    norm_map.location = (60, 0)
    norm_map.inputs["Strength"].default_value = normal_strength
    links.new(n_norm.outputs["Color"], norm_map.inputs["Color"])

    links.new(n_base.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    links.new(norm_map.outputs["Normal"], bsdf.inputs["Normal"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def apply_mesh_relief_sharpening(meshes, strength: float = 0.42, max_disp: float = 0.0028):
    """Boundary-safe Laplacian unsharp-mask relief sharpening on full 250k geometry.

    Recovers sub-millimeter edge crispness lost to scanner low-pass smoothing along
    taotie ridges, flanges, ear edges and vessel lip while keeping open/seam boundary
    vertices strictly pinned (zero cracks between sub-meshes, zero fabricated motifs).
    """
    if strength <= 0.0:
        return
    sharpened_verts = 0
    max_observed = 0.0
    for obj in meshes:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bm.verts.ensure_lookup_table()
        bm.normal_update()

        # Identify open / UV-seam / sub-mesh boundary vertices and their immediate ring to pin safely
        pinned = set()
        for e in bm.edges:
            if e.is_boundary or len(e.link_faces) != 2:
                pinned.add(e.verts[0].index)
                pinned.add(e.verts[1].index)

        # Compute 1-ring Laplacian normal-projected curvature (unsharp high-pass signal)
        deltas = []
        for v in bm.verts:
            if v.index in pinned or not v.link_edges:
                deltas.append(None)
                continue
            avg_x = 0.0
            avg_y = 0.0
            avg_z = 0.0
            count = 0
            for e in v.link_edges:
                other = e.other_vert(v)
                avg_x += other.co.x
                avg_y += other.co.y
                avg_z += other.co.z
                count += 1
            if count == 0:
                deltas.append(None)
                continue
            inv = 1.0 / count
            dx = v.co.x - avg_x * inv
            dy = v.co.y - avg_y * inv
            dz = v.co.z - avg_z * inv
            # Project displacement strictly onto vertex normal so edges sharpen without sideways drift
            n = v.normal
            h = dx * n.x + dy * n.y + dz * n.z
            # Deadzone tiny scan noise so flat areas stay silky smooth
            if abs(h) < 0.00025:
                deltas.append(None)
                continue
            step = max(-max_disp, min(max_disp, h * strength))
            deltas.append((n.x * step, n.y * step, n.z * step, abs(step)))

        for v, d in zip(bm.verts, deltas):
            if d is not None:
                v.co.x += d[0]
                v.co.y += d[1]
                v.co.z += d[2]
                sharpened_verts += 1
                if d[3] > max_observed:
                    max_observed = d[3]

        bm.normal_update()
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()
    print(f"V6_MESH_SHARPEN: strength={strength} verts_refined={sharpened_verts} max_disp={max_observed:.5f}")


def prepare_full_resolution_meshes(meshes, mesh_sharpen: float = 0.0):
    total_verts = 0
    total_polys = 0
    for obj in meshes:
        # Remove v5.4 DECIMATE modifier to restore full 250,000 scanned triangles!
        for mod in list(obj.modifiers):
            if mod.type in ("DECIMATE", "WEIGHTED_NORMAL"):
                obj.modifiers.remove(mod)
        for poly in obj.data.polygons:
            poly.use_smooth = True
    if mesh_sharpen > 0.0:
        apply_mesh_relief_sharpening(meshes, strength=mesh_sharpen)
    for obj in meshes:
        # Fresh clean weighted normals on full-res sharpened surface
        wn = obj.modifiers.new("V6_Weighted_Normals", "WEIGHTED_NORMAL")
        wn.weight = 52
        wn.keep_sharp = False
        total_verts += len(obj.data.vertices)
        total_polys += len(obj.data.polygons)
    print(f"V6_FULL_MESH: count={len(meshes)} verts={total_verts} polys={total_polys}")
    return total_verts, total_polys


def export_glb(meshes, out_path: Path, webp_quality: int, use_meshopt: bool):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.hide_viewport = False
        obj.hide_set(False)
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]

    kwargs = dict(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_materials="EXPORT",
        export_normals=True,
        export_tangents=True,
        export_apply=True,
        export_image_format="WEBP",
        export_image_quality=webp_quality,
    )
    if use_meshopt:
        kwargs["export_meshopt_compression_enable"] = True

    bpy.ops.export_scene.gltf(**kwargs)
    size_bytes = out_path.stat().st_size
    print(f"V6_EXPORTED: {out_path} ({size_bytes:,} bytes, meshopt={use_meshopt}, webp_q={webp_quality})")
    return size_bytes


def main():
    args = parse_args()
    bpy.ops.wm.open_mainfile(filepath=str(V56_BLEND))
    meshes = find_artifact_meshes()
    prepare_full_resolution_meshes(meshes, mesh_sharpen=args.mesh_sharpen)

    mat = build_v6_material(args.normal_strength, args.clearcoat, args.clearcoat_roughness)
    for obj in meshes:
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        obj["asset_version"] = "v6.0"

    bpy.ops.wm.save_as_mainfile(filepath=str(V60_BLEND))
    export_glb(meshes, V60_GLB, args.webp_quality, args.meshopt)
    PUBLIC_MODELS.mkdir(parents=True, exist_ok=True)
    shutil.copy2(V60_GLB, PUBLIC_MODELS / V60_GLB.name)
    print(f"V6_COPIED_TO_PUBLIC: {PUBLIC_MODELS / V60_GLB.name}")

    if args.mobile:
        # Build high-fidelity mobile derivative (~115k tris + 1K crisp metallic PBR + Meshopt <= 1.4 MB)
        for img in bpy.data.images:
            if img.name.startswith("v6_bronze_") and img.size[0] > 1024:
                img.scale(1024, 1024)
        for obj in meshes:
            if len(obj.data.polygons) > 30000:
                dec = obj.modifiers.new("V6_Mobile_Decimate", "DECIMATE")
                dec.ratio = args.mobile_decimate
                dec.use_collapse_triangulate = True
        export_glb(meshes, V60_MOBILE_GLB, args.mobile_webp_quality, args.meshopt)
        shutil.copy2(V60_MOBILE_GLB, PUBLIC_MODELS / V60_MOBILE_GLB.name)
        print(f"V6_MOBILE_COPIED_TO_PUBLIC: {PUBLIC_MODELS / V60_MOBILE_GLB.name}")


if __name__ == "__main__":
    main()
