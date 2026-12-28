"""
Reproducible Blender 5.3+ builder for Hakoniwa's public Sample Diorama.

Creates a unified, cozy stylized miniature studio (Catmull-Clark subdivided
rounded cushions, splayed tapered maple furniture, individually sculpted
botanical leaves, sunlit mullioned window with soft draped curtains, and
optional CC0 Poly Haven wood/plaster/wool PBR base textures).

Usage:
  blender --background --python scripts/build-sample-diorama.py -- \
    [--assets-dir /path/to/polyhaven-textures]

Outputs:
  public/sample/studio.glb  (fictional 5.4m x 4.4m cozy studio, zero personal data)
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

import bmesh
import bpy
import mathutils


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--assets-dir",
        type=Path,
        default=None,
        help="Optional directory containing CC0 Poly Haven textures/<id>/{Diffuse,Rough,nor_gl}.jpg",
    )
    parser.add_argument("--max-tex-size", type=int, default=512)
    return parser.parse_args(argv)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_rgba(hex_color: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    h = hex_color.lstrip("#")
    r = srgb_to_linear(int(h[0:2], 16) / 255.0)
    g = srgb_to_linear(int(h[2:4], 16) / 255.0)
    b = srgb_to_linear(int(h[4:6], 16) / 255.0)
    return (r, g, b, alpha)


def shade_smooth(obj: bpy.types.Object) -> None:
    if obj.type != "MESH" or not obj.data:
        return
    for poly in obj.data.polygons:
        poly.use_smooth = True


def apply_world_box_uv(obj: bpy.types.Object, tiles_per_meter: float) -> None:
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active.data
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop_idx in poly.loop_indices:
            v = mesh.vertices[mesh.loops[loop_idx].vertex_index].co
            if az >= ax and az >= ay:
                u, w = v.x * tiles_per_meter, v.y * tiles_per_meter
            elif ax >= ay:
                u, w = v.y * tiles_per_meter, v.z * tiles_per_meter
            else:
                u, w = v.x * tiles_per_meter, v.z * tiles_per_meter
            uv_layer[loop_idx].uv = (u, w)


def make_mat(
    name: str,
    hex_color: str,
    roughness: float = 0.72,
    metallic: float = 0.0,
    emission_hex: str | None = None,
    emission_strength: float = 0.0,
    alpha: float = 1.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_to_rgba(hex_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission_hex and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = hex_to_rgba(emission_hex, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    return mat


def tint_image_copy(img_path: Path, name: str, tint_hex: str, mix_factor: float, max_size: int = 512) -> bpy.types.Image:
    """Loads an image, downscales it, and bakes a warm color tint into pixels so glTF 2.0 preserves it."""
    src = bpy.data.images.load(str(img_path), check_existing=False)
    src.name = f"{name}_tex"
    w, h = src.size[0], src.size[1]
    if max(w, h) > max_size:
        s = max_size / max(w, h)
        src.scale(max(16, int(w * s)), max(16, int(h * s)))
    if mix_factor <= 0.0:
        return src
    h = tint_hex.lstrip("#")
    tr = int(h[0:2], 16) / 255.0
    tg = int(h[2:4], 16) / 255.0
    tb = int(h[4:6], 16) / 255.0
    pixels = list(src.pixels[:])
    inv = 1.0 - mix_factor
    for i in range(0, len(pixels), 4):
        pixels[i] = pixels[i] * inv + tr * mix_factor
        pixels[i + 1] = pixels[i + 1] * inv + tg * mix_factor
        pixels[i + 2] = pixels[i + 2] * inv + tb * mix_factor
    src.pixels.foreach_set(pixels)
    src.pack()
    return src


def make_pbr_mat(
    name: str,
    tex_dir: Path | None,
    uv_scale: tuple[float, float] = (1.0, 1.0),
    tint_hex: str | None = None,
    tint_mix: float = 0.0,
    roughness_override: float | None = None,
    normal_strength: float = 0.35,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    bsdf = nodes.get("Principled BSDF")

    tex_coord = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
    links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])

    def find_map(prefix: str) -> Path | None:
        if tex_dir is None:
            return None
        for ext in ("jpg", "png"):
            p = tex_dir / f"{prefix}.{ext}"
            if p.exists():
                return p
        return None

    diff_path = find_map("Diffuse")
    if diff_path:
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = (
            tint_image_copy(diff_path, name, tint_hex, tint_mix)
            if tint_hex and tint_mix > 0.0
            else bpy.data.images.load(str(diff_path), check_existing=True)
        )
        links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
        links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    elif tint_hex:
        bsdf.inputs["Base Color"].default_value = hex_to_rgba(tint_hex, 1.0)

    if roughness_override is not None:
        bsdf.inputs["Roughness"].default_value = roughness_override
    else:
        rough_path = find_map("Rough")
        if rough_path:
            tex_r = nodes.new("ShaderNodeTexImage")
            tex_r.image = bpy.data.images.load(str(rough_path), check_existing=True)
            tex_r.image.colorspace_settings.name = "Non-Color"
            links.new(mapping.outputs["Vector"], tex_r.inputs["Vector"])
            links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

    nor_path = find_map("nor_gl")
    if nor_path and normal_strength > 0:
        tex_n = nodes.new("ShaderNodeTexImage")
        tex_n.image = bpy.data.images.load(str(nor_path), check_existing=True)
        tex_n.image.colorspace_settings.name = "Non-Color"
        nor_map = nodes.new("ShaderNodeNormalMap")
        nor_map.inputs["Strength"].default_value = normal_strength
        links.new(mapping.outputs["Vector"], tex_n.inputs["Vector"])
        links.new(tex_n.outputs["Color"], nor_map.inputs["Color"])
        links.new(nor_map.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def attach_parent(obj: bpy.types.Object, parent: bpy.types.Object | None) -> None:
    if parent is not None:
        obj.parent = parent
        obj.matrix_parent_inverse = parent.matrix_world.inverted()


def add_empty(name: str, location: tuple[float, float, float] = (0.0, 0.0, 0.0)) -> bpy.types.Object:
    empty = bpy.data.objects.new(name, None)
    empty.location = location
    bpy.context.collection.objects.link(empty)
    return empty


def add_box(
    name: str,
    size: tuple[float, float, float],
    center: tuple[float, float, float],
    mat: bpy.types.Material,
    parent: bpy.types.Object | None = None,
    bevel: float = 0.0,
    bevel_segments: int = 2,
    rotation_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
    box_uv_scale: float = 0.0,
    smooth: bool = False,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if any(rotation_deg):
        obj.rotation_euler = tuple(math.radians(a) for a in rotation_deg)
    if bevel > 0.0:
        mod = obj.modifiers.new(name="Bevel", type="BEVEL")
        mod.width = bevel
        mod.segments = bevel_segments
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if smooth:
        shade_smooth(obj)
    if box_uv_scale > 0.0:
        apply_world_box_uv(obj, box_uv_scale)
    obj.data.materials.append(mat)
    attach_parent(obj, parent)
    return obj


def add_pillow_cushion(
    name: str,
    size: tuple[float, float, float],
    center: tuple[float, float, float],
    mat: bpy.types.Material,
    parent: bpy.types.Object | None = None,
    rotation_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
    puffiness: float = 0.16,
    subsurf_level: int = 2,
    box_uv_scale: float = 0.0,
) -> bpy.types.Object:
    """Sculpts a plump, organic Catmull-Clark subdivided cushion/pillow with soft pinched seams."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)

    sx, sy, sz = size
    for v in bm.verts:
        nx, ny, nz = v.co.x * 2.0, v.co.y * 2.0, v.co.z * 2.0
        # Soft radial pillow bulge in center, gentle pinch along perimeter
        edge_dist = max(abs(nx), abs(ny))
        bulge_z = 1.0 + puffiness * max(0.0, 1.0 - (nx * nx + ny * ny) * 0.55)
        round_xy = 1.0 - 0.08 * (nz * nz) - 0.05 * max(0.0, edge_dist - 0.7)
        v.co.x = v.co.x * sx * round_xy
        v.co.y = v.co.y * sy * round_xy
        v.co.z = v.co.z * sz * bulge_z

    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = center
    if any(rotation_deg):
        obj.rotation_euler = tuple(math.radians(a) for a in rotation_deg)
    bpy.context.collection.objects.link(obj)

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new(name="Subsurf", type="SUBSURF")
    mod.levels = subsurf_level
    mod.render_levels = subsurf_level
    bpy.ops.object.modifier_apply(modifier=mod.name)
    shade_smooth(obj)
    if box_uv_scale > 0.0:
        apply_world_box_uv(obj, box_uv_scale)
    obj.data.materials.append(mat)
    attach_parent(obj, parent)
    return obj


def add_rounded_slab(
    name: str,
    width: float,
    depth: float,
    height: float,
    corner_radius: float,
    center: tuple[float, float, float],
    mat: bpy.types.Material,
    parent: bpy.types.Object | None = None,
    bevel: float = 0.008,
    box_uv_scale: float = 0.0,
    rotation_z_deg: float = 0.0,
) -> bpy.types.Object:
    """Builds a smooth stadium/rounded-corner tabletop, rug, or headboard."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()

    r = min(corner_radius, width * 0.45, depth * 0.45)
    hx = width / 2.0 - r
    hy = depth / 2.0 - r
    segs = 6
    pts: list[tuple[float, float]] = []
    corners = [(hx, hy, 0.0), (-hx, hy, math.pi / 2), (-hx, -hy, math.pi), (hx, -hy, 3 * math.pi / 2)]
    for cx, cy, start_a in corners:
        for s in range(segs + 1):
            a = start_a + (math.pi / 2) * (s / segs)
            pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))

    bottom_verts = [bm.verts.new((x, y, -height / 2.0)) for x, y in pts]
    top_verts = [bm.verts.new((x, y, height / 2.0)) for x, y in pts]
    bm.faces.new(list(reversed(bottom_verts)))
    bm.faces.new(top_verts)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bottom_verts[i], bottom_verts[j], top_verts[j], top_verts[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = center
    if rotation_z_deg:
        obj.rotation_euler = (0.0, 0.0, math.radians(rotation_z_deg))
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if bevel > 0.0:
        mod = obj.modifiers.new(name="Bevel", type="BEVEL")
        mod.width = min(bevel, height * 0.4)
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    shade_smooth(obj)
    if box_uv_scale > 0.0:
        apply_world_box_uv(obj, box_uv_scale)
    obj.data.materials.append(mat)
    attach_parent(obj, parent)
    return obj


def add_tapered_leg(
    name: str,
    top_pos: tuple[float, float, float],
    bot_pos: tuple[float, float, float],
    r_top: float,
    r_bot: float,
    mat: bpy.types.Material,
    parent: bpy.types.Object | None = None,
    vertices: int = 14,
) -> bpy.types.Object:
    """Creates a tapered Scandinavian splayed wooden leg from top_pos to bot_pos."""
    v0 = mathutils.Vector(bot_pos)
    v1 = mathutils.Vector(top_pos)
    delta = v1 - v0
    length = delta.length
    mid = (v0 + v1) * 0.5
    bpy.ops.mesh.primitive_cone_add(
        vertices=vertices, radius1=r_bot, radius2=r_top, depth=length, location=mid
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = mathutils.Vector((0, 0, 1)).rotation_difference(delta.normalized())
    shade_smooth(obj)
    obj.data.materials.append(mat)
    attach_parent(obj, parent)
    return obj


def add_cylinder(
    name: str,
    r1: float,
    r2: float,
    depth: float,
    center: tuple[float, float, float],
    mat: bpy.types.Material,
    parent: bpy.types.Object | None = None,
    vertices: int = 24,
    rotation_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=r1, radius2=r2, depth=depth, location=center)
    obj = bpy.context.active_object
    obj.name = name
    if any(rotation_deg):
        obj.rotation_euler = tuple(math.radians(a) for a in rotation_deg)
    shade_smooth(obj)
    obj.data.materials.append(mat)
    attach_parent(obj, parent)
    return obj


def add_botanical_leaf(
    name: str,
    base_pos: tuple[float, float, float],
    yaw_deg: float,
    pitch_deg: float,
    length: float,
    width: float,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    """Sculpts a curved, tapered, naturally cupped botanical leaf (NOT a sphere)."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()

    # 6 longitudinal ribs along the leaf blade with natural arch and midrib cup
    profile = [
        (0.00, 0.08, 0.000, 0.00),
        (0.18, 0.45, 0.025, 0.022),
        (0.42, 0.92, 0.055, 0.032),
        (0.68, 1.00, 0.045, 0.025),
        (0.88, 0.56, 0.005, 0.012),
        (1.00, 0.04, -0.040, 0.00),
    ]
    rows: list[list[bmesh.types.BMVert]] = []
    for t, w_mul, arch_z, cup_z in profile:
        y = t * length
        hw = (width * 0.5) * w_mul
        v_l = bm.verts.new((-hw, y, arch_z + cup_z))
        v_m = bm.verts.new((0.0, y, arch_z))
        v_r = bm.verts.new((hw, y, arch_z + cup_z))
        rows.append([v_l, v_m, v_r])

    for i in range(len(rows) - 1):
        a, b = rows[i], rows[i + 1]
        bm.faces.new((a[0], a[1], b[1], b[0]))
        bm.faces.new((a[1], a[2], b[2], b[1]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = base_pos
    obj.rotation_euler = (math.radians(pitch_deg), 0.0, math.radians(yaw_deg))
    bpy.context.collection.objects.link(obj)

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    sol = obj.modifiers.new(name="Solidify", type="SOLIDIFY")
    sol.thickness = 0.007
    bpy.ops.object.modifier_apply(modifier=sol.name)
    shade_smooth(obj)
    obj.data.materials.append(mat)
    attach_parent(obj, parent)
    return obj


def add_draped_curtain(
    name: str,
    x_pos: float,
    y_center: float,
    width_y: float,
    z_bot: float,
    z_top: float,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    """Sculpts a soft wavy pleated linen curtain panel hanging beside the sunlit window."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    cols = 14
    rows = 8
    grid: list[list[bmesh.types.BMVert]] = []
    for r in range(rows + 1):
        v_frac = r / rows
        z = z_bot + (z_top - z_bot) * v_frac
        # Slight soft billow near bottom
        flare = 1.0 + 0.14 * (1.0 - v_frac)
        row_verts: list[bmesh.types.BMVert] = []
        for c in range(cols + 1):
            u_frac = c / cols
            y = y_center + (u_frac - 0.5) * width_y * flare
            pleat = math.sin(u_frac * math.pi * 5.0) * 0.032 * (0.7 + 0.3 * (1.0 - v_frac))
            x = x_pos + pleat
            row_verts.append(bm.verts.new((x, y, z)))
        grid.append(row_verts)

    for r in range(rows):
        for c in range(cols):
            bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    sol = obj.modifiers.new(name="Solidify", type="SOLIDIFY")
    sol.thickness = 0.01
    bpy.ops.object.modifier_apply(modifier=sol.name)
    shade_smooth(obj)
    obj.data.materials.append(mat)
    attach_parent(obj, parent)
    return obj


def add_point_light(
    name: str,
    location: tuple[float, float, float],
    energy: float,
    hex_color: str,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    light_data = bpy.data.lights.new(name=name, type="POINT")
    light_data.energy = energy
    r, g, b, _ = hex_to_rgba(hex_color)
    light_data.color = (r, g, b)
    light_data.shadow_soft_size = 0.16
    light_obj = bpy.data.objects.new(name=name, object_data=light_data)
    light_obj.location = location
    bpy.context.collection.objects.link(light_obj)
    attach_parent(light_obj, parent)
    return light_obj


def join_objects(name: str, objects: list[bpy.types.Object], parent: bpy.types.Object | None = None) -> bpy.types.Object:
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    attach_parent(joined, parent)
    return joined


def downscale_images(max_size: int) -> None:
    for img in bpy.data.images:
        w, h = img.size[0], img.size[1]
        if w <= 0 or h <= 0:
            continue
        longest = max(w, h)
        if longest > max_size:
            scale = max_size / longest
            img.scale(max(16, int(w * scale)), max(16, int(h * scale)))


def build_studio(assets_dir: Path | None, max_tex_size: int) -> None:
    clear_scene()
    tex_root = (assets_dir / "textures") if assets_dir is not None else None

    # --- Unified Animal-Crossing Cozy Palette ---
    m_plinth = make_mat("PlinthWalnut", "#4B3C30", roughness=0.8)
    m_floor = make_pbr_mat(
        "HoneyOakFloor",
        (tex_root / "laminate_floor_02") if tex_root else None,
        uv_scale=(0.55, 0.55),
        tint_hex="#E2B276",
        tint_mix=0.45,
        roughness_override=0.58,
        normal_strength=0.32,
    )
    m_wall = make_pbr_mat(
        "ButterCreamWall",
        (tex_root / "beige_wall_001") if tex_root else None,
        uv_scale=(0.5, 0.5),
        tint_hex="#FAF2E3",
        tint_mix=0.78,
        roughness_override=0.88,
        normal_strength=0.10,
    )
    m_rug = make_pbr_mat(
        "OatmealWoolRug",
        (tex_root / "curly_teddy_natural") if tex_root else None,
        uv_scale=(1.5, 1.5),
        tint_hex="#F7EFE1",
        tint_mix=0.55,
        roughness_override=0.92,
        normal_strength=0.38,
    )
    m_rug_border = make_mat("RugSageBorder", "#A9BEA8", roughness=0.92)
    m_maple = make_mat("HoneyMapleWood", "#C8955E", roughness=0.52)
    m_oak = make_mat("CaramelOakWood", "#9B6A3F", roughness=0.55)
    m_walnut = make_mat("WarmWalnutDoor", "#7E5637", roughness=0.50)
    m_boucle = make_mat("CreamBoucle", "#F4ECE0", roughness=0.92)
    m_curtain = make_mat("LinenCurtain", "#FAF4E8", roughness=0.90)
    m_sage = make_mat("SageFabric", "#8DAE91", roughness=0.88)
    m_sage_dark = make_mat("SageLampShade", "#6F9477", roughness=0.52)
    m_terracotta = make_mat("Terracotta", "#D88260", roughness=0.78)
    m_mustard = make_mat("ButterMustard", "#E6BC68", roughness=0.82)
    m_sky_accent = make_mat("SoftSkyBlue", "#8EB4CE", roughness=0.75)
    m_cream_ceramic = make_mat("CreamCeramic", "#F8F3EA", roughness=0.34)
    m_glass = make_mat("WindowGlass", "#D5EBF8", roughness=0.08, alpha=0.22)
    m_brass = make_mat("WarmBrass", "#DBB25E", roughness=0.28, metallic=0.82)
    m_charcoal = make_mat("SoftCharcoal", "#3A3E46", roughness=0.45, metallic=0.22)
    m_screen = make_mat("MonitorWallpaper", "#4F6B88", roughness=0.24, emission_hex="#6387AB", emission_strength=0.32)
    m_leaf_dark = make_mat("LeafDeepGreen", "#497A50", roughness=0.62)
    m_leaf_light = make_mat("LeafFreshGreen", "#689966", roughness=0.60)
    m_soil = make_mat("PotSoil", "#523F31", roughness=0.95)
    m_bulb_warm = make_mat("WarmBulb", "#FFF3D2", roughness=0.2, emission_hex="#FFCA78", emission_strength=2.8)
    m_shade_glow = make_mat("FloorLampShade", "#FCF1DB", roughness=0.72, emission_hex="#FFD28A", emission_strength=1.7)
    m_sconce_glow = make_mat("SconceGlow", "#FFF2D2", roughness=0.25, emission_hex="#FFCA78", emission_strength=2.3)
    m_ac_led = make_mat("ACIndicator", "#5CCCE8", roughness=0.2, emission_hex="#5CCCE8", emission_strength=1.6)
    m_purifier_ring = make_mat("PurifierRing", "#69CC9F", roughness=0.22, emission_hex="#69CC9F", emission_strength=1.4)

    # Studio footprint: interior 5.4m x 4.4m, wall height 2.52m, thickness 0.16m
    half_x = 2.7
    half_y = 2.2
    wall_t = 0.16
    wall_h = 2.52

    # Base plinth & honey-oak floor
    add_rounded_slab("Floor_Plinth", 6.04, 5.04, 0.16, 0.12, (0.0, 0.0, -0.11), m_plinth, bevel=0.015)
    add_box("Floor_Slab", (5.72, 4.72, 0.06), (0.0, 0.0, -0.03), m_floor, box_uv_scale=0.55)

    # 1. Wall_West (X = -2.78, FULL HEIGHT in hero view): sunlit 2x2 mullioned window Y in [-1.15, +0.55], sill 0.72..2.10
    ww_parts = [
        add_box("WW_South", (wall_t, 1.05, wall_h), (-half_x - wall_t / 2, -1.675, wall_h / 2), m_wall, box_uv_scale=0.45),
        add_box("WW_North", (wall_t, 1.65, wall_h), (-half_x - wall_t / 2, 1.375, wall_h / 2), m_wall, box_uv_scale=0.45),
        add_box("WW_Sill", (wall_t, 1.70, 0.72), (-half_x - wall_t / 2, -0.30, 0.36), m_wall, box_uv_scale=0.45),
        add_box("WW_Header", (wall_t, 1.70, wall_h - 2.10), (-half_x - wall_t / 2, -0.30, 2.10 + (wall_h - 2.10) / 2), m_wall, box_uv_scale=0.45),
    ]
    wall_west = join_objects("Wall_West", ww_parts)
    wall_west["hakoniwa_cutaway"] = True

    add_box("Baseboard_West", (0.028, 4.40, 0.10), (-half_x + 0.014, 0.0, 0.05), m_maple, parent=wall_west)
    wx = -half_x - wall_t / 2
    # Deep cozy wooden window sill + 2x2 muntin bars + wooden curtain rod + draped linen curtains!
    add_box("WinW_Sill", (0.26, 1.84, 0.048), (-half_x - 0.03, -0.30, 0.72), m_maple, parent=wall_west, bevel=0.008)
    add_box("WinW_Top", (0.11, 1.78, 0.06), (wx, -0.30, 2.08), m_maple, parent=wall_west, bevel=0.005)
    add_box("WinW_L", (0.11, 0.06, 1.40), (wx, -1.13, 1.41), m_maple, parent=wall_west, bevel=0.005)
    add_box("WinW_R", (0.11, 0.06, 1.40), (wx, 0.53, 1.41), m_maple, parent=wall_west, bevel=0.005)
    add_box("WinW_MuntinV", (0.055, 0.045, 1.34), (wx, -0.30, 1.41), m_maple, parent=wall_west)
    add_box("WinW_MuntinH", (0.055, 1.64, 0.042), (wx, -0.30, 1.41), m_maple, parent=wall_west)
    glass_w = add_box("WinW_Glass", (0.012, 1.62, 1.30), (wx, -0.30, 1.41), m_glass, parent=wall_west)
    glass_w["hakoniwa_no_cap"] = True

    # Curtain rod + finials + softly pleated side curtains framing the sunlit window
    add_cylinder("CurtainRod_W", 0.016, 0.016, 2.26, (-half_x + 0.065, -0.30, 2.22), m_oak, parent=wall_west, rotation_deg=(90, 0, 0))
    add_cylinder("CurtainFinial_S", 0.028, 0.028, 0.04, (-half_x + 0.065, -1.44, 2.22), m_brass, parent=wall_west, rotation_deg=(90, 0, 0))
    add_cylinder("CurtainFinial_N", 0.028, 0.028, 0.04, (-half_x + 0.065, 0.84, 2.22), m_brass, parent=wall_west, rotation_deg=(90, 0, 0))
    add_draped_curtain("Curtain_W_Left", -half_x + 0.075, -1.16, 0.36, 0.68, 2.20, m_curtain, parent=wall_west)
    add_draped_curtain("Curtain_W_Right", -half_x + 0.075, 0.56, 0.36, 0.68, 2.20, m_curtain, parent=wall_west)

    # Cozy framed sunset wall art + round wooden clock on Wall_West north pier
    art = add_empty("Wall_Art_West", (-half_x + 0.015, 1.40, 1.64))
    attach_parent(art, wall_west)
    add_box("Art_Frame", (0.032, 0.58, 0.44), (-half_x + 0.016, 1.40, 1.64), m_oak, parent=art, bevel=0.005)
    add_box("Art_Mat", (0.036, 0.50, 0.36), (-half_x + 0.018, 1.40, 1.64), m_cream_ceramic, parent=art)
    add_box("Art_Sky", (0.040, 0.40, 0.26), (-half_x + 0.020, 1.40, 1.64), m_sky_accent, parent=art)
    add_box("Art_Hill", (0.043, 0.40, 0.10), (-half_x + 0.021, 1.40, 1.56), m_sage, parent=art)
    add_cylinder("Art_Sun", 0.052, 0.052, 0.008, (-half_x + 0.042, 1.48, 1.69), m_mustard, parent=art, rotation_deg=(0, 90, 0))

    # Cute round wooden wall clock above bedside
    clock = add_empty("Wall_Clock", (-half_x + 0.02, -1.68, 1.88))
    attach_parent(clock, wall_west)
    add_cylinder("Clock_Bezel", 0.16, 0.16, 0.04, (-half_x + 0.02, -1.68, 1.88), m_oak, parent=clock, rotation_deg=(0, 90, 0))
    add_cylinder("Clock_Face", 0.135, 0.135, 0.044, (-half_x + 0.022, -1.68, 1.88), m_cream_ceramic, parent=clock, rotation_deg=(0, 90, 0))
    add_box("Clock_HandH", (0.01, 0.016, 0.068), (-half_x + 0.046, -1.68, 1.905), m_charcoal, parent=clock)
    add_box("Clock_HandM", (0.01, 0.082, 0.014), (-half_x + 0.048, -1.65, 1.88), m_brass, parent=clock)

    # 2. Wall_North (Y = +2.28, FULL HEIGHT in hero view): full-height oak Door_Entry on right X in [+1.48, +2.36]
    wn_parts = [
        add_box("WN_Left", (4.34, wall_t, wall_h), (-0.69, half_y + wall_t / 2, wall_h / 2), m_wall, box_uv_scale=0.45),
        add_box("WN_Right", (0.50, wall_t, wall_h), (2.61, half_y + wall_t / 2, wall_h / 2), m_wall, box_uv_scale=0.45),
        add_box("WN_Header", (0.88, wall_t, wall_h - 2.08), (1.92, half_y + wall_t / 2, 2.08 + (wall_h - 2.08) / 2), m_wall, box_uv_scale=0.45),
    ]
    wall_north = join_objects("Wall_North", wn_parts)
    wall_north["hakoniwa_cutaway"] = True

    add_box("Baseboard_North_L", (4.18, 0.028, 0.10), (-0.61, half_y - 0.014, 0.05), m_maple, parent=wall_north)
    add_box("Baseboard_North_R", (0.34, 0.028, 0.10), (2.53, half_y - 0.014, 0.05), m_maple, parent=wall_north)

    ny = half_y + wall_t / 2
    add_box("DoorFrame_Top", (0.98, 0.20, 0.06), (1.92, ny, 2.09), m_maple, parent=wall_north, bevel=0.005)
    add_box("DoorFrame_L", (0.05, 0.20, 2.08), (1.455, ny, 1.04), m_maple, parent=wall_north, bevel=0.005)
    add_box("DoorFrame_R", (0.05, 0.20, 2.08), (2.385, ny, 1.04), m_maple, parent=wall_north, bevel=0.005)

    # Bound Device #6: Door_Entry (origin at left hinge X = +1.48, Y = +2.22, swings smoothly inward!)
    door_pivot = add_empty("Door_Entry", (1.48, half_y + 0.02, 0.0))
    door_pivot["hakoniwa_open_angle"] = -76.0
    attach_parent(door_pivot, wall_north)
    add_box("Door_Leaf", (0.86, 0.05, 2.05), (1.92, half_y + 0.02, 1.025), m_walnut, parent=door_pivot, bevel=0.008)
    add_box("Door_Trim_Top", (0.56, 0.064, 0.72), (1.92, half_y + 0.02, 1.48), m_maple, parent=door_pivot, bevel=0.006)
    add_box("Door_Trim_Bot", (0.56, 0.064, 0.62), (1.92, half_y + 0.02, 0.56), m_maple, parent=door_pivot, bevel=0.006)
    add_cylinder("Door_Knob_In", 0.032, 0.032, 0.05, (2.24, half_y - 0.03, 0.98), m_brass, parent=door_pivot, rotation_deg=(90, 0, 0))
    add_cylinder("Door_Knob_Out", 0.032, 0.032, 0.05, (2.24, half_y + 0.07, 0.98), m_brass, parent=door_pivot, rotation_deg=(90, 0, 0))

    # 3. Wall_South (Y = -2.28, cuts down cleanly in hero view)
    ws_parts = [
        add_box("WS_Left", (1.56, wall_t, wall_h), (-2.08, -half_y - wall_t / 2, wall_h / 2), m_wall, box_uv_scale=0.45),
        add_box("WS_Right", (2.86, wall_t, wall_h), (1.43, -half_y - wall_t / 2, wall_h / 2), m_wall, box_uv_scale=0.45),
        add_box("WS_Sill", (1.30, wall_t, 0.86), (-0.65, -half_y - wall_t / 2, 0.43), m_wall, box_uv_scale=0.45),
        add_box("WS_Header", (1.30, wall_t, wall_h - 2.02), (-0.65, -half_y - wall_t / 2, 2.02 + (wall_h - 2.02) / 2), m_wall, box_uv_scale=0.45),
    ]
    wall_south = join_objects("Wall_South", ws_parts)
    wall_south["hakoniwa_cutaway"] = True
    add_box("Baseboard_South", (5.40, 0.028, 0.10), (0.0, -half_y + 0.014, 0.05), m_maple, parent=wall_south)
    sy = -half_y - wall_t / 2
    add_box("WinS_Bot", (1.34, 0.16, 0.048), (-0.65, sy, 0.86), m_maple, parent=wall_south)
    add_box("WinS_Top", (1.34, 0.10, 0.05), (-0.65, sy, 2.00), m_maple, parent=wall_south)
    add_box("WinS_L", (0.05, 0.10, 1.18), (-1.28, sy, 1.43), m_maple, parent=wall_south)
    add_box("WinS_R", (0.05, 0.10, 1.18), (-0.02, sy, 1.43), m_maple, parent=wall_south)
    glass_s = add_box("WinS_Glass", (1.22, 0.012, 1.08), (-0.65, sy, 1.43), m_glass, parent=wall_south)
    glass_s["hakoniwa_no_cap"] = True

    # 4. Wall_East (X = +2.78, cuts down cleanly in hero view)
    wall_east = add_box("Wall_East", (wall_t, 4.40, wall_h), (half_x + wall_t / 2, 0.0, wall_h / 2), m_wall, box_uv_scale=0.45)
    wall_east["hakoniwa_cutaway"] = True
    add_box("Baseboard_East", (0.028, 4.40, 0.10), (half_x - 0.014, 0.0, 0.05), m_maple, parent=wall_east)
    # Floating oak wall shelf + framed art on Wall_East so back-cutaway view feels equally cozy!
    add_rounded_slab("EastShelf_Board", 0.22, 1.05, 0.036, 0.03, (half_x - 0.11, -0.45, 1.48), m_maple, parent=wall_east, bevel=0.006)
    add_box("EastShelf_Book1", (0.14, 0.04, 0.19), (half_x - 0.11, -0.78, 1.595), m_terracotta, parent=wall_east, bevel=0.004)
    add_box("EastShelf_Book2", (0.14, 0.04, 0.17), (half_x - 0.11, -0.73, 1.585), m_mustard, parent=wall_east, bevel=0.004)
    add_cylinder("EastShelf_Pot", 0.048, 0.06, 0.095, (half_x - 0.11, -0.15, 1.545), m_cream_ceramic, parent=wall_east)
    for ek, eyaw in enumerate((15, 95, 185, 270)):
        add_botanical_leaf(
            f"EastShelf_Leaf_{ek}",
            (half_x - 0.11, -0.15, 1.59),
            eyaw,
            26,
            0.12,
            0.075,
            m_leaf_light if ek % 2 == 0 else m_leaf_dark,
            parent=wall_east,
        )

    # --- Soft Rounded-Corner Woven Area Rug with Sage Border ---
    rug_border = add_rounded_slab("Rug_Border", 2.74, 2.26, 0.014, 0.28, (-0.30, -0.34, 0.007), m_rug_border, bevel=0.005)
    rug_main = add_rounded_slab("Rug_Main", 2.52, 2.04, 0.018, 0.22, (-0.30, -0.34, 0.010), m_rug, bevel=0.006, box_uv_scale=1.2)

    # --- Sleeping Nook (North-West Corner: Warm Maple Cozy Bed) ---
    bed = add_empty("Bed_Main", (-1.52, 1.32, 0.0))
    # Rounded maple platform frame + tapered legs
    add_rounded_slab("Bed_Frame", 2.04, 1.50, 0.16, 0.08, (-1.52, 1.32, 0.22), m_maple, parent=bed, bevel=0.015)
    for lx, ly in [(-2.42, 0.68), (-2.42, 1.96), (-0.62, 0.68), (-0.62, 1.96)]:
        add_tapered_leg(f"Bed_Leg_{lx}_{ly}", (lx, ly, 0.16), (lx * 1.01, ly, 0.0), 0.036, 0.024, m_oak, parent=bed)
    # Soft arched headboard with vertical slatted detail
    add_rounded_slab("Bed_Headboard", 0.10, 1.54, 0.92, 0.04, (-2.54, 1.32, 0.64), m_maple, parent=bed, bevel=0.018)
    # Plump subdivided mattress + folded sage duvet + puffy pillows!
    add_pillow_cushion("Bed_Mattress", (1.94, 1.40, 0.22), (-1.50, 1.32, 0.39), m_boucle, parent=bed, puffiness=0.06, subsurf_level=2)
    add_pillow_cushion("Bed_Duvet", (1.34, 1.46, 0.20), (-1.16, 1.32, 0.48), m_sage, parent=bed, puffiness=0.14, subsurf_level=2)
    add_pillow_cushion("Bed_DuvetFold", (0.28, 1.46, 0.12), (-1.78, 1.32, 0.53), m_cream_ceramic, parent=bed, puffiness=0.14, subsurf_level=2)
    add_pillow_cushion("Bed_Pillow_L", (0.38, 0.54, 0.17), (-2.18, 1.61, 0.56), m_cream_ceramic, parent=bed, rotation_deg=(0, 12, 0), puffiness=0.22)
    add_pillow_cushion("Bed_Pillow_R", (0.38, 0.54, 0.17), (-2.18, 1.03, 0.56), m_cream_ceramic, parent=bed, rotation_deg=(0, 12, 0), puffiness=0.22)
    add_pillow_cushion("Bed_AccentPillow", (0.28, 0.34, 0.14), (-1.86, 1.32, 0.58), m_terracotta, parent=bed, rotation_deg=(8, 18, 14), puffiness=0.26)

    # --- Plump Animal-Crossing 2-Seater Sofa (Under the Sunlit West Window!) ---
    sofa = add_empty("Sofa_Lounge", (-1.94, -0.58, 0.0))
    # Exposed warm maple base rail & splayed legs
    add_rounded_slab("Sofa_BaseRail", 0.78, 1.66, 0.08, 0.06, (-1.94, -0.58, 0.20), m_maple, parent=sofa, bevel=0.01)
    for sx, sy, ox, oy in [
        (-2.22, -1.28, -2.28, -1.34),
        (-2.22, 0.12, -2.28, 0.18),
        (-1.66, -1.28, -1.60, -1.34),
        (-1.66, 0.12, -1.60, 0.18),
    ]:
        add_tapered_leg(f"Sofa_Leg_{sx}_{sy}", (sx, sy, 0.18), (ox, oy, 0.0), 0.032, 0.020, m_oak, parent=sofa)
    # Puffy subdivided cream bouclé seat cushions, plush backrest cushions, and thick rounded arms
    add_pillow_cushion("Sofa_Seat_L", (0.72, 0.72, 0.22), (-1.90, -0.93, 0.33), m_boucle, parent=sofa, puffiness=0.18)
    add_pillow_cushion("Sofa_Seat_R", (0.72, 0.72, 0.22), (-1.90, -0.23, 0.33), m_boucle, parent=sofa, puffiness=0.18)
    add_pillow_cushion("Sofa_Back_L", (0.26, 0.70, 0.46), (-2.24, -0.93, 0.61), m_boucle, parent=sofa, rotation_deg=(0, -10, 0), puffiness=0.22)
    add_pillow_cushion("Sofa_Back_R", (0.26, 0.70, 0.46), (-2.24, -0.23, 0.61), m_boucle, parent=sofa, rotation_deg=(0, -10, 0), puffiness=0.22)
    add_pillow_cushion("Sofa_Arm_S", (0.78, 0.19, 0.36), (-1.94, -1.36, 0.43), m_boucle, parent=sofa, puffiness=0.16)
    add_pillow_cushion("Sofa_Arm_N", (0.78, 0.19, 0.36), (-1.94, 0.20, 0.43), m_boucle, parent=sofa, puffiness=0.16)
    # Cozy tilted throw pillows nestled comfortably into the sofa corners
    add_pillow_cushion("Sofa_Throw_A", (0.16, 0.34, 0.30), (-2.04, -1.04, 0.54), m_terracotta, parent=sofa, rotation_deg=(12, -20, -16), puffiness=0.28)
    add_pillow_cushion("Sofa_Throw_B", (0.15, 0.32, 0.28), (-2.05, -0.06, 0.53), m_mustard, parent=sofa, rotation_deg=(-12, -22, 18), puffiness=0.28)

    # --- Organic Rounded Pebble Oak Coffee Table + Tea Set ---
    table = add_empty("Coffee_Table", (-0.52, -0.45, 0.0))
    add_rounded_slab("CoffeeTable_Top", 0.86, 0.68, 0.048, 0.24, (-0.52, -0.45, 0.36), m_maple, parent=table, bevel=0.012)
    for tx, ty, ox, oy in [
        (-0.78, -0.66, -0.84, -0.71),
        (-0.78, -0.24, -0.84, -0.19),
        (-0.26, -0.66, -0.20, -0.71),
        (-0.26, -0.24, -0.20, -0.19),
    ]:
        add_tapered_leg(f"CT_Leg_{tx}_{ty}", (tx, ty, 0.34), (ox, oy, 0.0), 0.024, 0.015, m_oak, parent=table)
    # Cute ceramic mug, book, and coaster on coffee table
    add_box("CT_Book", (0.22, 0.16, 0.028), (-0.64, -0.52, 0.40), m_sky_accent, parent=table, bevel=0.005, rotation_deg=(0, 0, 14))
    add_cylinder("CT_Pot", 0.068, 0.048, 0.11, (-0.36, -0.36, 0.44), m_cream_ceramic, parent=table)
    add_cylinder("CT_PotLid", 0.044, 0.016, 0.025, (-0.36, -0.36, 0.505), m_oak, parent=table)
    add_cylinder("CT_Mug", 0.036, 0.038, 0.072, (-0.42, -0.54, 0.42), m_terracotta, parent=table)

    # --- Cozy Knitted Pouf / Reading Ottoman ---
    pouf = add_pillow_cushion("Reading_Pouf", (0.64, 0.64, 0.36), (0.48, -0.96, 0.19), m_sage, puffiness=0.22, subsurf_level=2)

    # --- Real Sculpted Botanical Potted Plants (ZERO ball trees!) ---
    plant = add_empty("Plant_Corner", (-2.26, -1.82, 0.0))
    add_cylinder("Plant_Pot", 0.145, 0.195, 0.34, (-2.26, -1.82, 0.17), m_terracotta, parent=plant)
    add_cylinder("Plant_Rim", 0.21, 0.21, 0.055, (-2.26, -1.82, 0.33), m_terracotta, parent=plant)
    add_cylinder("Plant_Soil", 0.18, 0.18, 0.03, (-2.26, -1.82, 0.335), m_soil, parent=plant)
    # Branching woody stems
    add_tapered_leg("Plant_Stem_Main", (-2.24, -1.80, 0.88), (-2.26, -1.82, 0.33), 0.014, 0.024, m_oak, parent=plant)
    add_tapered_leg("Plant_Stem_A", (-2.06, -1.68, 0.76), (-2.25, -1.81, 0.54), 0.010, 0.016, m_oak, parent=plant)
    add_tapered_leg("Plant_Stem_B", (-2.38, -1.64, 0.72), (-2.26, -1.82, 0.50), 0.010, 0.016, m_oak, parent=plant)
    add_tapered_leg("Plant_Stem_C", (-2.12, -1.94, 0.68), (-2.26, -1.82, 0.46), 0.009, 0.015, m_oak, parent=plant)
    # 13 sculpted curved leaves fanning gracefully!
    leaf_specs = [
        ((-2.24, -1.80, 0.86), 20, 26, 0.34, 0.21, m_leaf_light),
        ((-2.24, -1.80, 0.85), 115, 22, 0.36, 0.22, m_leaf_dark),
        ((-2.24, -1.80, 0.84), 210, 28, 0.32, 0.20, m_leaf_light),
        ((-2.24, -1.80, 0.85), 305, 24, 0.34, 0.21, m_leaf_dark),
        ((-2.07, -1.69, 0.75), -35, 16, 0.32, 0.20, m_leaf_light),
        ((-2.07, -1.69, 0.74), 45, 20, 0.30, 0.19, m_leaf_dark),
        ((-2.07, -1.69, 0.73), 130, 12, 0.28, 0.18, m_leaf_light),
        ((-2.37, -1.65, 0.71), -15, 18, 0.30, 0.19, m_leaf_dark),
        ((-2.37, -1.65, 0.70), 80, 15, 0.29, 0.18, m_leaf_light),
        ((-2.37, -1.65, 0.70), 175, 22, 0.27, 0.17, m_leaf_dark),
        ((-2.13, -1.93, 0.67), -95, 18, 0.28, 0.18, m_leaf_dark),
        ((-2.13, -1.93, 0.66), -170, 16, 0.27, 0.17, m_leaf_light),
        ((-2.24, -1.80, 0.90), 65, 48, 0.25, 0.16, m_leaf_light),
    ]
    for idx, (pos, yaw, pitch, llen, lwid, lmat) in enumerate(leaf_specs):
        add_botanical_leaf(f"Plant_Leaf_{idx}", pos, yaw, pitch, llen, lwid, lmat, parent=plant)

    # Charming mini potted plant sitting right on the sunlit window sill!
    sill_plant = add_empty("Plant_Sill", (-half_x + 0.01, -0.82, 0.745))
    attach_parent(sill_plant, wall_west)
    add_cylinder("SillPot", 0.055, 0.072, 0.11, (-half_x + 0.01, -0.82, 0.80), m_cream_ceramic, parent=sill_plant)
    for k, yaw in enumerate((10, 75, 145, 215, 290)):
        add_botanical_leaf(
            f"SillLeaf_{k}",
            (-half_x + 0.01, -0.82, 0.85),
            yaw,
            24,
            0.14,
            0.09,
            m_leaf_light if k % 2 == 0 else m_leaf_dark,
            parent=sill_plant,
        )

    # --- Study Desk & Curved Bentwood Chair (North-Center) ---
    desk = add_empty("Study_Desk", (0.32, 1.72, 0.0))
    desk_h = 0.75
    add_rounded_slab("Desk_Top", 1.54, 0.74, 0.048, 0.07, (0.32, 1.72, desk_h), m_maple, parent=desk, bevel=0.01)
    add_box("Desk_Drawer", (0.58, 0.56, 0.11), (0.68, 1.72, desk_h - 0.08), m_oak, parent=desk, bevel=0.006)
    add_cylinder("Desk_DrawerPull", 0.014, 0.014, 0.025, (0.68, 1.43, desk_h - 0.08), m_brass, parent=desk, rotation_deg=(90, 0, 0))
    for dx, dy, ox, oy in [
        (-0.36, 1.42, -0.42, 1.38),
        (-0.36, 2.02, -0.42, 2.06),
        (1.00, 1.42, 1.06, 1.38),
        (1.00, 2.02, 1.06, 2.06),
    ]:
        add_tapered_leg(f"Desk_Leg_{dx}_{dy}", (dx, dy, desk_h - 0.02), (ox, oy, 0.0), 0.026, 0.016, m_oak, parent=desk)

    # Rounded monitor, pastel keyboard & pebble mouse on desk
    dt = desk_h + 0.024
    add_rounded_slab("Mon_Base", 0.24, 0.15, 0.018, 0.04, (0.18, 1.92, dt + 0.009), m_cream_ceramic, parent=desk, bevel=0.004)
    add_cylinder("Mon_Neck", 0.022, 0.020, 0.22, (0.18, 1.95, dt + 0.12), m_cream_ceramic, parent=desk)
    add_rounded_slab("Mon_Shell", 0.72, 0.036, 0.39, 0.012, (0.18, 1.92, dt + 0.29), m_cream_ceramic, parent=desk, bevel=0.008)
    add_box("Mon_Screen", (0.66, 0.010, 0.33), (0.18, 1.90, dt + 0.29), m_screen, parent=desk)
    add_rounded_slab("Key_Board", 0.34, 0.12, 0.020, 0.025, (0.18, 1.62, dt + 0.010), m_cream_ceramic, parent=desk, bevel=0.005)
    add_box("Key_Accent", (0.05, 0.025, 0.008), (0.31, 1.61, dt + 0.022), m_terracotta, parent=desk)
    add_pillow_cushion("Desk_Mouse", (0.068, 0.105, 0.036), (0.44, 1.62, dt + 0.016), m_cream_ceramic, parent=desk, puffiness=0.22, subsurf_level=1)

    # Cozy bentwood wooden study chair with cream cushion
    chair = add_empty("Study_Chair", (0.18, 1.12, 0.0))
    for cx, cy, ox, oy in [
        (0.01, 0.96, -0.04, 0.91),
        (0.35, 0.96, 0.40, 0.91),
        (0.01, 1.28, -0.04, 1.33),
        (0.35, 1.28, 0.40, 1.33),
    ]:
        add_tapered_leg(f"Chair_Leg_{cx}_{cy}", (cx, cy, 0.43), (ox, oy, 0.0), 0.020, 0.013, m_oak, parent=chair)
    add_rounded_slab("Chair_WoodSeat", 0.46, 0.44, 0.035, 0.11, (0.18, 1.12, 0.44), m_maple, parent=chair, bevel=0.008)
    add_pillow_cushion("Chair_Cushion", (0.40, 0.38, 0.075), (0.18, 1.12, 0.48), m_boucle, parent=chair, puffiness=0.18, subsurf_level=2)
    add_tapered_leg("Chair_PostL", (0.00, 0.89, 0.78), (0.01, 0.94, 0.44), 0.016, 0.018, m_oak, parent=chair)
    add_tapered_leg("Chair_PostR", (0.36, 0.89, 0.78), (0.35, 0.94, 0.44), 0.016, 0.018, m_oak, parent=chair)
    add_rounded_slab("Chair_Back", 0.46, 0.045, 0.24, 0.02, (0.18, 0.89, 0.76), m_maple, parent=chair, bevel=0.01)

    # Low maple sideboard / bookshelf against East side with colorful books & basket
    shelf = add_empty("Sideboard_East", (2.36, -0.45, 0.0))
    add_rounded_slab("SB_Top", 0.42, 1.34, 0.04, 0.05, (2.36, -0.45, 0.74), m_maple, parent=shelf, bevel=0.008)
    add_rounded_slab("SB_Mid", 0.38, 1.28, 0.032, 0.03, (2.36, -0.45, 0.43), m_maple, parent=shelf, bevel=0.005)
    add_rounded_slab("SB_Bot", 0.40, 1.32, 0.04, 0.04, (2.36, -0.45, 0.14), m_maple, parent=shelf, bevel=0.006)
    add_box("SB_SideL", (0.38, 0.035, 0.60), (2.36, -1.08, 0.44), m_maple, parent=shelf, bevel=0.005)
    add_box("SB_SideR", (0.38, 0.035, 0.60), (2.36, 0.18, 0.44), m_maple, parent=shelf, bevel=0.005)
    for sx, sy in [(2.22, -1.04), (2.50, -1.04), (2.22, 0.14), (2.50, 0.14)]:
        add_tapered_leg(f"SB_Leg_{sx}_{sy}", (sx, sy, 0.13), (sx, sy, 0.0), 0.022, 0.014, m_oak, parent=shelf)
    # Colorful cozy books & vase on top of sideboard
    book_colors = [m_terracotta, m_sage, m_mustard, m_sky_accent, m_oak]
    for bi, bmat in enumerate(book_colors):
        add_box(f"SB_Book_{bi}", (0.20, 0.042, 0.22 + (bi % 2) * 0.03), (2.36, -0.88 + bi * 0.05, 0.87), bmat, parent=shelf, bevel=0.005)
    add_cylinder("SB_Vase", 0.075, 0.052, 0.20, (2.36, -0.18, 0.86), m_cream_ceramic, parent=shelf)
    add_rounded_slab("SB_Basket", 0.32, 0.42, 0.22, 0.06, (2.36, -0.78, 0.27), m_oak, parent=shelf, bevel=0.01)

    # --- 5 Remaining Bound Home Assistant Devices (Door_Entry already built on Wall_North) ---
    # 1. Lamp_Desk (Charming sage dome architect desk lamp + warm glowing bulb + KHR_lights_punctual)
    lamp_desk = add_empty("Lamp_Desk", (0.86, 1.84, dt))
    add_cylinder("LD_Base", 0.088, 0.078, 0.032, (0.86, 1.84, dt + 0.016), m_cream_ceramic, parent=lamp_desk)
    add_tapered_leg("LD_Arm1", (0.91, 1.88, dt + 0.26), (0.86, 1.84, dt + 0.03), 0.010, 0.012, m_brass, parent=lamp_desk)
    add_tapered_leg("LD_Arm2", (0.76, 1.76, dt + 0.44), (0.91, 1.88, dt + 0.26), 0.009, 0.010, m_brass, parent=lamp_desk)
    add_cylinder("LD_Shade", 0.115, 0.042, 0.125, (0.72, 1.72, dt + 0.40), m_sage_dark, parent=lamp_desk, rotation_deg=(18, -22, 0))
    add_cylinder("Lamp_Desk_Bulb", 0.040, 0.034, 0.05, (0.71, 1.71, dt + 0.35), m_bulb_warm, parent=lamp_desk)
    add_point_light("Lamp_Desk_Light", (0.68, 1.68, dt + 0.30), energy=0.14, hex_color="#FFD086", parent=lamp_desk)

    # 2. Lamp_Floor (Warm oak-base + brass stem + softly flared cream linen floor lamp)
    lamp_floor = add_empty("Lamp_Floor", (1.28, -1.36, 0.0))
    add_cylinder("LF_Base", 0.18, 0.15, 0.042, (1.28, -1.36, 0.021), m_oak, parent=lamp_floor)
    add_cylinder("LF_Pole", 0.018, 0.016, 1.38, (1.28, -1.36, 0.72), m_brass, parent=lamp_floor)
    add_cylinder("Lamp_Floor_Shade", 0.23, 0.16, 0.34, (1.28, -1.36, 1.48), m_shade_glow, parent=lamp_floor)
    add_point_light("Lamp_Floor_Light", (1.28, -1.36, 1.40), energy=0.22, hex_color="#FFD38C", parent=lamp_floor)

    # 3. Lamp_Wall (Warm brass + frosted opal linear sconce on Wall_West above bed headboard)
    lamp_wall = add_empty("Lamp_Wall", (-half_x + 0.03, 1.24, 1.38))
    attach_parent(lamp_wall, wall_west)
    add_rounded_slab("LW_Bar", 0.045, 0.86, 0.052, 0.016, (-half_x + 0.025, 1.24, 1.38), m_brass, parent=lamp_wall, bevel=0.008)
    add_rounded_slab("Lamp_Wall_Emitter", 0.038, 0.78, 0.028, 0.010, (-half_x + 0.048, 1.24, 1.38), m_sconce_glow, parent=lamp_wall, bevel=0.005)
    add_point_light("Lamp_Wall_Light", (-half_x + 0.34, 1.24, 1.32), energy=0.18, hex_color="#FFCE82", parent=lamp_wall)

    # 4. AC_Living (Smooth pill-rounded matte-cream split AC on Wall_North above desk)
    ac_living = add_empty("AC_Living", (0.28, half_y - 0.11, 2.06))
    attach_parent(ac_living, wall_north)
    add_rounded_slab("AC_Body", 0.88, 0.22, 0.27, 0.05, (0.28, half_y - 0.11, 2.06), m_cream_ceramic, parent=ac_living, bevel=0.025)
    add_box("AC_Louver", (0.74, 0.03, 0.038), (0.28, half_y - 0.215, 1.955), m_charcoal, parent=ac_living, bevel=0.005)
    add_box("AC_Living_LED", (0.085, 0.012, 0.018), (0.58, half_y - 0.22, 2.04), m_ac_led, parent=ac_living)

    # 5. Purifier_Corner (Smooth cylindrical cream air purifier with maple feet beside entry)
    purifier = add_empty("Purifier_Corner", (2.34, 0.74, 0.0))
    for px, py in [(2.25, 0.65), (2.43, 0.65), (2.25, 0.83), (2.43, 0.83)]:
        add_tapered_leg(f"Pur_Foot_{px}_{py}", (px, py, 0.06), (px, py, 0.0), 0.016, 0.012, m_maple, parent=purifier)
    add_cylinder("Purifier_Body", 0.155, 0.15, 0.50, (2.34, 0.74, 0.30), m_cream_ceramic, parent=purifier)
    add_cylinder("Purifier_Grille", 0.125, 0.125, 0.022, (2.34, 0.74, 0.555), m_charcoal, parent=purifier)
    add_cylinder("Purifier_Indicator", 0.142, 0.142, 0.016, (2.34, 0.74, 0.545), m_purifier_ring, parent=purifier)

    # --- Named Spatial Room Nodes (glTF bounding-box anchors for Room framing) ---
    room_lounge = add_empty("Room_Lounge", (0.0, 0.0, 0.0))
    room_sleep = add_empty("Room_Sleep", (0.0, 0.0, 0.0))
    room_study = add_empty("Room_Study", (0.0, 0.0, 0.0))
    bpy.context.view_layer.update()
    for obj in (rug_border, rug_main, sofa, table, pouf, plant, shelf, lamp_floor):
        attach_parent(obj, room_lounge)
    attach_parent(bed, room_sleep)
    for obj in (desk, chair, lamp_desk, purifier):
        attach_parent(obj, room_study)

    downscale_images(max_tex_size)

    out_path = Path(__file__).resolve().parent.parent / "public" / "sample" / "studio.glb"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_yup=True,
        export_lights=True,
        export_extras=True,
        export_apply=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=82,
    )
    print(f"Exported {out_path} ({out_path.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    args = parse_args()
    build_studio(args.assets_dir, args.max_tex_size)
