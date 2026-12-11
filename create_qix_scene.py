import bpy
import math
import random
from mathutils import Vector
from pathlib import Path


random.seed(27)
ROOT = Path(__file__).resolve().parent
BLEND_PATH = ROOT / "qix3d_concept.blend"
IMAGE_PATH = ROOT / "qix3d_concept.png"


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for datablocks in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for datablock in list(datablocks):
            if datablock.users == 0:
                datablocks.remove(datablock)


def emission_material(name, color, strength=1.0, alpha=1.0):
    material = bpy.data.materials.new(name)
    material.diffuse_color = (*color, alpha)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    shader = nodes.new("ShaderNodeBsdfPrincipled")
    shader.inputs["Base Color"].default_value = (*color, 1.0)
    shader.inputs["Roughness"].default_value = 0.32
    if "Metallic" in shader.inputs:
        shader.inputs["Metallic"].default_value = 0.28
    if "Emission Color" in shader.inputs:
        shader.inputs["Emission Color"].default_value = (*color, 1.0)
        shader.inputs["Emission Strength"].default_value = strength
    elif "Emission" in shader.inputs:
        shader.inputs["Emission"].default_value = (*color, 1.0)
    if "Alpha" in shader.inputs:
        shader.inputs["Alpha"].default_value = alpha
    material.node_tree.links.new(shader.outputs["BSDF"], output.inputs["Surface"])
    if alpha < 1:
        material.diffuse_color = (*color, alpha)
        try:
            material.surface_render_method = "DITHERED"
        except Exception:
            pass
    return material


def principled_material(name, color, roughness=0.45, metallic=0.0, alpha=1.0, glow=0.0):
    material = bpy.data.materials.new(name)
    material.diffuse_color = (*color, alpha)
    material.use_nodes = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1.0)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    if "Alpha" in shader.inputs:
        shader.inputs["Alpha"].default_value = alpha
    if "Emission Color" in shader.inputs:
        shader.inputs["Emission Color"].default_value = (*color, 1.0)
        shader.inputs["Emission Strength"].default_value = glow
    if alpha < 1:
        try:
            material.surface_render_method = "DITHERED"
        except Exception:
            pass
    return material


def tube(name, points, material, radius=0.025, cyclic=False):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 1
    curve.bevel_depth = radius
    curve.bevel_resolution = 3
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for point, coordinate in zip(spline.points, points):
        point.co = (*coordinate, 1.0)
    spline.use_cyclic_u = cyclic
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    return obj


def line_between(name, start, end, material, radius=0.02):
    return tube(name, [start, end], material, radius)


def cube_mesh(name, center, size, material, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=size, location=center)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(material)
    if bevel > 0:
        modifier = obj.modifiers.new("Soft luminous edges", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
        obj.modifiers.new("Weighted corner normals", "WEIGHTED_NORMAL")
    return obj


def ico(name, location, radius, material, subdivisions=1):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdivisions, radius=radius, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(material)
    return obj


def add_cone_between(name, start, end, radius, material, vertices=5):
    start = Vector(start)
    end = Vector(end)
    direction = end - start
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius, radius2=0.0, depth=direction.length, location=(start + end) / 2)
    obj = bpy.context.object
    obj.name = name
    obj.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
    obj.data.materials.append(material)
    return obj


def add_text(name, body, parent, location, size, material, align="LEFT", spacing=1.1):
    curve = bpy.data.curves.new(name, "FONT")
    curve.body = body
    curve.size = size
    curve.space_character = spacing
    curve.align_x = align
    curve.extrude = 0.0
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = location
    obj.data.materials.append(material)
    return obj


def add_hud_panel(name, parent, x, y, width, height, material, z=-3.15):
    mesh = bpy.data.meshes.new(name)
    vertices = [(-width / 2, -height / 2, 0), (width / 2, -height / 2, 0), (width / 2, height / 2, 0), (-width / 2, height / 2, 0)]
    mesh.from_pydata(vertices, [], [(0, 1, 2, 3)])
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = (x, y, z)
    obj.data.materials.append(material)
    return obj


def build_voxel_territory(player_materials):
    grid = 7
    pitch = 0.82
    cell_size = 0.75
    spawns = [
        Vector((-2.5, -2.5, -2.5)),
        Vector((2.5, -2.5, 2.5)),
        Vector((-2.5, 2.5, 2.5)),
        Vector((2.5, 2.5, -2.5)),
    ]
    reach_by_player = [2.85, 2.62, 2.38, 2.15]
    vertices = []
    faces = []
    material_ids = []
    owned_counts = [0, 0, 0, 0]
    half = cell_size / 2
    corners = [
        (-half, -half, -half), (half, -half, -half), (half, half, -half), (-half, half, -half),
        (-half, -half, half), (half, -half, half), (half, half, half), (-half, half, half),
    ]
    local_faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]

    for iz in range(grid):
        for iy in range(grid):
            for ix in range(grid):
                center = Vector(((ix - 3) * pitch, (iy - 3) * pitch, (iz - 3) * pitch))
                distances = [((center - spawn).length, index) for index, spawn in enumerate(spawns)]
                distance, owner = min(distances)
                # Leave a generous shared neutral core for the Qix hazards to occupy.
                if distance > reach_by_player[owner] or center.length < 1.55:
                    continue
                base = len(vertices)
                vertices.extend([tuple(center + Vector(corner)) for corner in corners])
                faces.extend([tuple(base + index for index in face) for face in local_faces])
                material_ids.extend([owner] * len(local_faces))
                owned_counts[owner] += 1

    mesh = bpy.data.meshes.new("Translucent colored capture cubes")
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.clear()
    for material in player_materials:
        mesh.materials.append(material)
    for polygon, material_id in zip(mesh.polygons, material_ids):
        polygon.material_index = material_id
        polygon.use_smooth = False
    mesh.update()
    obj = bpy.data.objects.new("Player territories | translucent voxel cells", mesh)
    bpy.context.collection.objects.link(obj)
    bevel = obj.modifiers.new("Glint on every cube edge", "BEVEL")
    bevel.width = 0.018
    bevel.segments = 1
    bevel.limit_method = "ANGLE"
    obj.modifiers.new("Voxel normals", "WEIGHTED_NORMAL")
    return obj, owned_counts, grid ** 3


def create_qix(name, center, color_material, scale=1.0, phase=0.0):
    points = []
    count = 15
    for index in range(count):
        angle = (index / count) * math.tau + phase
        radius = 0.68 + 0.24 * math.sin(index * 1.7 + phase)
        x = center[0] + math.cos(angle) * radius * scale
        y = center[1] + math.sin(angle * 1.4) * radius * 0.8 * scale
        z = center[2] + math.sin(angle * 1.9 + phase) * radius * 0.8 * scale
        points.append((x, y, z))
    obj = tube(name + " | live vector", points, color_material, 0.068 * scale, cyclic=True)
    for index, location in enumerate(points[::3]):
        ico(f"{name} | spark {index + 1}", location, 0.085 * scale, color_material, 1)
    return obj


def add_player_marker(name, location, color, active=False):
    radius = 0.18 if active else 0.13
    vertices = [
        (radius, 0, 0), (-radius, 0, 0), (0, radius, 0),
        (0, -radius, 0), (0, 0, radius), (0, 0, -radius),
    ]
    faces = [
        (0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4),
        (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5),
    ]
    mesh = bpy.data.meshes.new(name + " mesh")
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(color)
    marker = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(marker)
    marker.location = location
    marker.rotation_euler = (0.24, 0.0, 0.38)
    if active:
        bpy.ops.mesh.primitive_torus_add(major_radius=0.245, minor_radius=0.016, major_segments=32, minor_segments=8, location=location)
        ring = bpy.context.object
        ring.name = name + " | active ring"
        ring.data.materials.append(color)
    return marker


def add_cube_in_progress(center, dimensions, cube_material, edge_material, trace_material, player_material):
    half = tuple(dimension / 2 for dimension in dimensions)
    half_x, half_y, half_z = half
    corners = [
        (-half_x, -half_y, -half_z), (half_x, -half_y, -half_z), (half_x, half_y, -half_z), (-half_x, half_y, -half_z),
        (-half_x, -half_y, half_z), (half_x, -half_y, half_z), (half_x, half_y, half_z), (-half_x, half_y, half_z),
    ]
    vertices = [(center[0] + x, center[1] + y, center[2] + z) for x, y, z in corners]
    # This translucent rectangular box is still live and vulnerable to Qix contact.
    five_faces = [(0, 3, 2, 1), (4, 5, 6, 7), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    mesh = bpy.data.meshes.new("Open live box mesh")
    mesh.from_pydata(vertices, [], five_faces)
    mesh.materials.append(cube_material)
    for polygon in mesh.polygons:
        polygon.use_smooth = False
    obj = bpy.data.objects.new("One fixed corner | live box being resized", mesh)
    bpy.context.collection.objects.link(obj)

    edges = [(0, 1), (1, 2), (2, 3), (3, 0), (4, 5), (5, 6), (6, 7), (7, 4), (0, 4), (1, 5), (2, 6), (3, 7)]
    closing_edge = (4, 5)
    for index, (start, end) in enumerate(edges):
        if (start, end) == closing_edge:
            continue
        tube(f"Live box | edge {index + 1}", [vertices[start], vertices[end]], edge_material, 0.019)

    # A warm point marks the fixed origin; the bright far corner is the drag endpoint.
    ico("Live box | fixed anchor corner", vertices[0], 0.085, trace_material, 2)
    ico("Live box | opposite resize corner", vertices[6], 0.11, edge_material, 2)
    seam_start = vertices[4]
    seam_end = (center[0], center[1] - half_y, center[2] + half_z)
    line_between("Live box | corner expansion trace", seam_start, seam_end, trace_material, 0.045)
    marker_position = (seam_end[0], seam_end[1] - 0.055, seam_end[2])
    add_player_marker("P1 marker | drawing the live box", marker_position, player_material, True)
    return obj


def create_qix_cloud(name, center, color_material, haze_material, scale=1.0, phase=0.0):
    create_qix(name, center, color_material, scale, phase)
    for index, offset in enumerate(((-0.18, 0.03, 0.12), (0.22, -0.12, -0.08), (0.04, 0.2, -0.17))):
        location = tuple(center[axis] + offset[axis] * scale for axis in range(3))
        blob = ico(f"{name} | translucent cloud lobe {index + 1}", location, 0.48 * scale, haze_material, 2)
        blob.scale = (1.25, 0.82, 1.0)
    ico(f"{name} | bright moving core", center, 0.13 * scale, color_material, 2)
    for index in range(28):
        direction = Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(-1, 1)))
        if direction.length_squared == 0:
            direction = Vector((1, 0, 0))
        direction.normalize()
        distance = random.uniform(0.28, 0.98) * scale
        location = tuple(center[axis] + direction[axis] * distance for axis in range(3))
        ico(f"{name} | nebula spark {index + 1}", location, random.uniform(0.025, 0.075) * scale, color_material, 1)


def setup_camera_and_lights():
    bpy.ops.object.camera_add(location=(10.7, -14.6, 10.4))
    camera = bpy.context.object
    camera.name = "Hero camera | volumetric board view"
    target = Vector((0.0, 0.0, 0.0))
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 18.5
    camera.data.lens = 55
    bpy.context.scene.camera = camera

    def area(name, location, color, energy, size):
        bpy.ops.object.light_add(type="AREA", location=location)
        light = bpy.context.object
        light.name = name
        light.data.energy = energy
        light.data.color = color
        light.data.shape = "DISK"
        light.data.size = size
        light.rotation_euler = (target - light.location).to_track_quat("-Z", "Y").to_euler()
        return light

    area("Cool key light", (2.0, -7.0, 8.0), (0.28, 0.8, 1.0), 1050, 8.0)
    area("Magenta rim", (-6.0, 3.0, 4.5), (1.0, 0.15, 0.43), 720, 7.0)
    area("Amber edge light", (6.0, 4.0, -0.5), (1.0, 0.62, 0.18), 540, 5.0)
    return camera


def add_hud(camera, players, owned_counts, total_cells):
    white = emission_material("HUD | porcelain", (0.84, 0.94, 0.94), 1.0)
    muted = emission_material("HUD | subdued blue", (0.36, 0.59, 0.64), 0.8)
    panel = emission_material("HUD | smoked glass", (0.018, 0.052, 0.078), 0.15, 0.86)
    divider = emission_material("HUD | panel line", (0.18, 0.44, 0.48), 0.65)
    accent = players

    add_text("Title | Qubix", "QUBIX", camera, (-8.75, 4.35, -2.65), 0.65, white, spacing=1.08)
    add_text("Title | dimensional edition", "V O L U M E", camera, (-6.25, 4.42, -2.64), 0.24, accent[0], spacing=1.0)
    add_text("Subhead | gameplay promise", "DRAW A SURFACE  /  CLAIM A WORLD", camera, (-8.70, 3.86, -2.64), 0.18, muted, spacing=1.0)
    add_text("Mode line | human turns", "SOLO HIGH SCORE  /  1-4 HUMAN TURNS", camera, (-8.70, 3.54, -2.64), 0.12, white, spacing=1.0)

    panel_x = 6.42
    add_hud_panel("Leaderboard panel", camera, panel_x, 2.28, 3.65, 4.1, panel)
    add_text("Leaderboard heading", "CUBE SCORE", camera, (4.92, 3.97, -2.55), 0.18, white, spacing=1.1)
    add_text("Leaderboard subtitle", "TURN-BASED  /  HUMAN PLAYERS", camera, (4.92, 3.61, -2.55), 0.105, muted, spacing=1.0)
    row_y = [3.06, 2.30, 1.54, 0.78]
    labels = ["P1  YOU", "P2  NEXT", "P3  NEXT", "P4  NEXT"]
    largest_stack = max(owned_counts) or 1
    for index, y in enumerate(row_y):
        bar_width = 2.9 * owned_counts[index] / largest_stack
        add_text(f"Player {index + 1} label", labels[index], camera, (4.92, y, -2.54), 0.13, accent[index], spacing=1.0)
        add_text(f"Player {index + 1} cube count", f"{owned_counts[index]:03d} CUBES", camera, (8.00, y, -2.54), 0.095, white, align="RIGHT", spacing=1.0)
        add_hud_panel(f"Player {index + 1} bar back", camera, 6.47, y - 0.25, 2.9, 0.055, divider, z=-2.57)
        add_hud_panel(f"Player {index + 1} bar fill", camera, 5.02 + bar_width / 2, y - 0.25, bar_width, 0.055, accent[index], z=-2.56)
    add_text("Leaderboard footer", "LAST PLAYER ENDS IT  /  MOST CUBES WINS", camera, (4.92, 0.33, -2.54), 0.079, muted, spacing=1.0)

    add_hud_panel("Unit cube callout backing", camera, -6.94, -3.88, 3.62, 1.02, panel)
    add_text("Live box callout", "LIVE BOX  /  FIXED CORNER", camera, (-8.60, -3.62, -2.55), 0.12, accent[0], spacing=1.0)
    add_text("Box score rule", "UNIT CELLS = POINTS", camera, (-8.60, -3.91, -2.55), 0.11, white, spacing=1.0)
    add_text("Hazard danger rule", "HAZARD HIT = LIFE LOST  /  TURN ENDS", camera, (-8.60, -4.18, -2.55), 0.095, muted, spacing=1.0)
    add_text("Controls footer", "SOLO: SCORE CUBES UNTIL CAUGHT     /     MULTIPLAYER: TAKE TURNS", camera, (0, -4.73, -2.6), 0.11, white, align="CENTER", spacing=1.0)


def setup_compositor(scene):
    tree = scene.compositing_node_group
    if tree is None:
        tree = bpy.data.node_groups.new("Qix glow compositor", "CompositorNodeTree")
        scene.compositing_node_group = tree
    tree.nodes.clear()
    render = tree.nodes.new("CompositorNodeRLayers")
    glare = tree.nodes.new("CompositorNodeGlare")
    try:
        if hasattr(glare, "glare_type"):
            glare.glare_type = "FOG_GLOW"
            glare.quality = "HIGH"
            glare.threshold = 1.0
            glare.size = 8
        else:
            glare.inputs["Type"].default_value = "Fog Glow"
            glare.inputs["Quality"].default_value = "High"
            glare.inputs["Threshold"].default_value = 1.0
            glare.inputs["Size"].default_value = 8
    except Exception:
        tree.nodes.remove(glare)
        tree.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        output = tree.nodes.new("NodeGroupOutput")
        tree.links.new(render.outputs["Image"], output.inputs["Image"])
        return
    tree.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    output = tree.nodes.new("NodeGroupOutput")
    tree.links.new(render.outputs["Image"], glare.inputs["Image"])
    tree.links.new(glare.outputs["Image"], output.inputs["Image"])


def build_scene():
    clear_scene()
    scene = bpy.context.scene
    available_engines = {
        item.identifier
        for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items
    }
    scene.render.engine = (
        "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in available_engines else "BLENDER_EEVEE"
    )
    bpy.context.preferences.filepaths.save_version = 0
    if hasattr(bpy.context.preferences.filepaths, "save_preview_images"):
        bpy.context.preferences.filepaths.save_preview_images = False
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.film_transparent = False
    scene.render.resolution_percentage = 88
    scene.render.image_settings.color_depth = "8"
    scene.render.filepath = str(IMAGE_PATH)
    scene.render.engine = (
        "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in available_engines else "BLENDER_EEVEE"
    )
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 48
    scene.render.image_settings.compression = 18
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0
    scene.render.resolution_percentage = 90

    world = bpy.data.worlds.new("Infinite midnight arcade")
    scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes.get("Background")
    background.inputs["Color"].default_value = (0.004, 0.012, 0.028, 1.0)
    background.inputs["Strength"].default_value = 0.35

    colors = [
        (0.12, 0.95, 0.83),
        (1.0, 0.24, 0.47),
        (1.0, 0.67, 0.12),
        (0.54, 0.42, 1.0),
    ]
    player_materials = [
        principled_material(f"P{index + 1} translucent claim", color, 0.24, 0.3, 0.25, 0.7)
        for index, color in enumerate(colors)
    ]
    glow_materials = [emission_material(f"P{index + 1} neon", color, 2.3) for index, color in enumerate(colors)]
    wire = emission_material("Arena grid | blue phosphor", (0.045, 0.21, 0.31), 0.8)
    edge = emission_material("Arena edges | ice cyan", (0.24, 0.77, 0.95), 1.8)
    bright_edge = emission_material("Arena corners | pearl", (0.72, 0.94, 1.0), 2.4)
    neutral = principled_material("Unclaimed cells | deep ink glass", (0.025, 0.085, 0.13), 0.32, 0.22, 0.075, 0.12)
    neutral_edge = emission_material("Unclaimed cells | edge trace", (0.04, 0.17, 0.23), 0.5)
    cut_sheet = principled_material("Closed cut | translucent aqua plane", (0.18, 0.89, 0.78), 0.2, 0.25, 0.14, 0.75)
    cut_glow = emission_material("Closed cut | bright boundary", (0.33, 1.0, 0.89), 3.2)
    qix_colors = [
        (1.0, 0.22, 0.55),
        (0.24, 0.92, 1.0),
        (1.0, 0.75, 0.22),
        (0.68, 0.42, 1.0),
        (1.0, 0.38, 0.2),
        (0.5, 1.0, 0.42),
    ]
    qix_materials = [
        emission_material(f"Qix cloud {index + 1} | luminous filament", color, 3.0)
        for index, color in enumerate(qix_colors)
    ]
    qix_haze_materials = [
        principled_material(f"Qix cloud {index + 1} | translucent nebula", color, 0.28, 0.08, 0.11, 0.85)
        for index, color in enumerate(qix_colors)
    ]
    sparx_mat = emission_material("Sparx | hot gold", (1.0, 0.72, 0.18), 3.5)
    floor_mat = principled_material("Arcade floor", (0.008, 0.02, 0.04), 0.62, 0.28, 1.0, 0.0)

    # The captured territory is made from individual translucent cubes; the untouched core remains open.
    territory, counts, total = build_voxel_territory(player_materials)

    # An eight-cell-per-axis wire volume makes the entire play space read as a three-dimensional board.
    bound = 3.08
    grid_n = 7
    for fixed in range(grid_n + 1):
        value = -bound + (2 * bound * fixed / grid_n)
        for axis in range(3):
            for secondary in range(grid_n + 1):
                other = -bound + (2 * bound * secondary / grid_n)
                if axis == 0:
                    points = [(value, other, -bound), (value, other, bound)]
                elif axis == 1:
                    points = [(value, -bound, other), (value, bound, other)]
                else:
                    points = [(-bound, value, other), (bound, value, other)]
                tube(f"Internal cube lattice {axis}-{fixed}-{secondary}", points, wire, 0.006)

    # Bright cube silhouette and corner nodes.
    for y in (-bound, bound):
        for z in (-bound, bound):
            line_between("Outer frame | X edge", (-bound, y, z), (bound, y, z), edge, 0.032)
    for x in (-bound, bound):
        for z in (-bound, bound):
            line_between("Outer frame | Y edge", (x, -bound, z), (x, bound, z), edge, 0.032)
    for x in (-bound, bound):
        for y in (-bound, bound):
            line_between("Outer frame | Z edge", (x, y, -bound), (x, y, bound), edge, 0.032)
    for x in (-bound, bound):
        for y in (-bound, bound):
            for z in (-bound, bound):
                ico("Arena corner beacon", (x, y, z), 0.085, bright_edge, 1)

    # Show one rectangular live box growing from a fixed anchor corner.
    add_cube_in_progress((-0.65, -1.4, 0.25), (1.95, 1.15, 1.55), player_materials[0], glow_materials[0], cut_glow, glow_materials[0])

    # Six luminous, particle-filled Qix clouds patrol the open volume.
    qix_centers = [
        (-1.6, -1.65, 1.35),
        (1.65, -1.5, -1.2),
        (-0.25, 1.85, 1.3),
        (1.72, 1.05, 0.35),
        (-1.72, 1.2, -0.85),
        (0.15, -0.15, -2.0),
    ]
    for index, center in enumerate(qix_centers):
        cloud_name = f"QIX | nebula {index + 1}"
        create_qix_cloud(cloud_name, center, qix_materials[index], qix_haze_materials[index], 1.08, 0.43 * index)

    # Player markers seed four rival claims around the cube.
    markers = [
        (-bound - 0.04, -2.35, -2.35),
        (bound + 0.04, -2.35, 2.35),
        (-2.35, bound + 0.04, 2.35),
        (2.35, bound + 0.04, -2.35),
    ]
    for index, position in enumerate(markers):
        add_player_marker(f"P{index + 1} boundary marker", position, glow_materials[index], False)

    # A Sparx patrols the cube boundary on a bright gold rail.
    patrol = [(-bound, -bound, -bound), (bound, -bound, -bound), (bound, -bound, bound), (-bound, -bound, bound)]
    tube("Sparx patrol lane", patrol, sparx_mat, 0.012, cyclic=True)
    sparx_center = (0.95, -bound - 0.09, -bound - 0.02)
    ico("Sparx | core", sparx_center, 0.12, sparx_mat, 2)
    for angle in range(8):
        a = math.tau * angle / 8
        start = (sparx_center[0] + math.cos(a) * 0.07, sparx_center[1], sparx_center[2] + math.sin(a) * 0.07)
        end = (sparx_center[0] + math.cos(a) * 0.23, sparx_center[1], sparx_center[2] + math.sin(a) * 0.23)
        add_cone_between("Sparx | ray", start, end, 0.048, sparx_mat, 5)

    # Floor and light pools ground the floating arcade arena.
    cube_mesh("Dark arcade floor", (0, 0, -3.75), 0.18, floor_mat)
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -3.86))
    bpy.context.object.name = "Midnight stage floor"
    bpy.context.object.data.materials.append(floor_mat)
    for x in range(-6, 7):
        tube("Floor grid | X", [(x, -12, -3.85), (x, 12, -3.85)], wire, 0.004)
    for y in range(-12, 13, 2):
        tube("Floor grid | Y", [(-12, y, -3.85), (12, y, -3.85)], wire, 0.004)

    camera = setup_camera_and_lights()
    add_hud(camera, glow_materials, counts, total)
    setup_compositor(scene)

    scene.render.filepath = str(IMAGE_PATH)
    scene.render.resolution_percentage = 90
    scene.camera.data.lens = 55
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.resolution_percentage = 90
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.filepath = str(IMAGE_PATH)

    # Organize the saved project for easy inspection in Blender.
    bpy.ops.object.select_all(action="DESELECT")
    territory.select_set(True)
    bpy.context.view_layer.objects.active = territory
    for area in bpy.context.screen.areas if bpy.context.screen else []:
        if area.type == "VIEW_3D":
            area.spaces.active.region_3d.view_perspective = "CAMERA"

    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))
    bpy.ops.render.render(write_still=True)
    print(f"Saved Blender scene: {BLEND_PATH}")
    print(f"Rendered preview: {IMAGE_PATH}")
    print(f"Territory cubes by player: {counts} of {total}")


if __name__ == "__main__":
    build_scene()
