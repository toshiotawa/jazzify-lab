"""Render a silver flute body and nine grayscale keys. Run with Blender."""

import json
import math
import os
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "src", "game", "fingeringRainbow", "art")
os.makedirs(OUT, exist_ok=True)

WIDTH = 1600
HEIGHT = 560

# Interactive keys. Unused keys are baked into the body.
# x along the tube, z up. Camera looks from -Y.


def reset() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.film_transparent = True
    scene.render.resolution_x = WIDTH
    scene.render.resolution_y = HEIGHT
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes.get("Background")
    background.inputs[0].default_value = (0.62, 0.68, 0.76, 1.0)
    background.inputs[1].default_value = 0.9
    camera_data = bpy.data.cameras.new("Camera")
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = 7.7
    camera = bpy.data.objects.new("Camera", camera_data)
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.location = (0.05, -7.6, -0.04)
    camera.rotation_euler = (math.radians(90), 0.0, 0.0)
    key_data = bpy.data.lights.new("Key", "AREA")
    key_data.energy = 640
    key_data.size = 3.6
    key = bpy.data.objects.new("Key", key_data)
    scene.collection.objects.link(key)
    key.location = (-1.8, -3.4, 2.6)
    fill_data = bpy.data.lights.new("Fill", "AREA")
    fill_data.energy = 260
    fill_data.size = 4.0
    fill = bpy.data.objects.new("Fill", fill_data)
    scene.collection.objects.link(fill)
    fill.location = (2.6, -2.8, 0.6)
    rim_data = bpy.data.lights.new("Rim", "AREA")
    rim_data.energy = 180
    rim_data.size = 2.8
    rim = bpy.data.objects.new("Rim", rim_data)
    scene.collection.objects.link(rim)
    rim.location = (0.2, 2.6, 1.4)


def metal(name: str, color: tuple[float, float, float], roughness: float, metallic: float = 1.0) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return material


def shade(obj: bpy.types.Object, material: bpy.types.Material) -> bpy.types.Object:
    bpy.ops.object.shade_smooth()
    obj.data.materials.append(material)
    return obj


def add_tube(
    radius: float,
    depth: float,
    location: tuple[float, float, float],
    material: bpy.types.Material,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=64,
        radius=radius,
        depth=depth,
        location=location,
        rotation=(0.0, math.radians(90), 0.0),
    )
    return shade(bpy.context.active_object, material)


def add_disk(
    location: tuple[float, float, float],
    radius: float,
    depth: float,
    material: bpy.types.Material,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=40,
        radius=radius,
        depth=depth,
        location=location,
        rotation=(math.radians(90), 0.0, 0.0),
    )
    return shade(bpy.context.active_object, material)


def add_box(
    location: tuple[float, float, float],
    size: tuple[float, float, float],
    material: bpy.types.Material,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location)
    obj = bpy.context.active_object
    obj.scale = size
    return shade(obj, material)


def add_round_key(
    x: float,
    z: float,
    radius: float,
    rim: bpy.types.Material,
    pad: bpy.types.Material,
) -> list[bpy.types.Object]:
    return [
        add_disk((x, -0.3, z), radius, 0.05, rim),
        add_disk((x, -0.34, z), radius * 0.78, 0.045, pad),
    ]


def add_teardrop(
    x: float,
    z: float,
    rim: bpy.types.Material,
    pad: bpy.types.Material,
) -> list[bpy.types.Object]:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=14, radius=0.2, location=(x, -0.3, z))
    body = bpy.context.active_object
    body.scale = (0.78, 0.3, 1.4)
    shade(body, rim)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.15, location=(x, -0.34, z - 0.02))
    face = bpy.context.active_object
    face.scale = (0.68, 0.24, 1.2)
    shade(face, pad)
    return [body, face]


def project_objects(objects: list[bpy.types.Object]) -> dict[str, float]:
    scene = bpy.context.scene
    camera = scene.camera
    xs: list[float] = []
    ys: list[float] = []
    for obj in objects:
        for corner in obj.bound_box:
            co = world_to_camera_view(scene, camera, obj.matrix_world @ Vector(corner))
            xs.append(co.x * WIDTH)
            ys.append((1.0 - co.y) * HEIGHT)
    left = min(xs)
    right = max(xs)
    top = min(ys)
    bottom = max(ys)
    return {
        "x": round(left, 1),
        "y": round(top, 1),
        "w": round(right - left, 1),
        "h": round(bottom - top, 1),
        "cx": round((left + right) / 2, 1),
        "cy": round((top + bottom) / 2, 1),
    }


def set_hidden(objects: list[bpy.types.Object], hide: bool) -> None:
    for obj in objects:
        obj.hide_render = hide
        obj.hide_viewport = hide


def render_frame(path: str) -> None:
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def build() -> tuple[list[bpy.types.Object], dict[str, list[bpy.types.Object]], list[bpy.types.Object]]:
    silver = metal("Silver", (0.62, 0.66, 0.72), 0.2)
    bright = metal("Bright", (0.86, 0.89, 0.93), 0.12)
    dark = metal("Dark", (0.28, 0.31, 0.36), 0.38)
    unused = metal("Unused", (0.7, 0.74, 0.8), 0.26)
    pearl = metal("Pearl", (0.97, 0.98, 0.99), 0.32, 0.06)
    rim = metal("Rim", (0.82, 0.85, 0.9), 0.16)
    body: list[bpy.types.Object] = []
    body.append(add_tube(0.3, 7.5, (0.15, 0.0, 0.0), silver))
    body.append(add_tube(0.34, 0.18, (-3.52, 0.0, 0.0), bright))
    body.append(add_tube(0.33, 0.16, (3.78, 0.0, 0.0), bright))
    for x in (-2.52, -0.02, 2.52):
        body.append(add_tube(0.32, 0.055, (x, 0.0, 0.0), bright))
    body.append(add_tube(0.032, 6.5, (0.1, -0.28, 0.28), bright))
    for x in (-2.15, -1.4, -0.68, 0.58, 1.34, 2.1):
        body.append(add_box((x, -0.28, 0.14), (0.035, 0.035, 0.2), bright))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=14, radius=0.18, location=(-3.18, -0.16, 0.16))
    lip = bpy.context.active_object
    lip.scale = (1.5, 0.7, 0.32)
    body.append(shade(lip, silver))
    body.append(add_disk((-3.18, -0.3, 0.16), 0.08, 0.03, dark))

    unused_keys: list[bpy.types.Object] = []
    unused_keys.extend(add_round_key(-2.86, 0.02, 0.17, unused, unused))
    unused_keys.append(add_disk((-2.55, -0.32, -0.46), 0.1, 0.035, unused))
    unused_keys.append(add_disk((-2.26, -0.32, -0.46), 0.1, 0.035, unused))
    unused_keys.extend(add_round_key(-1.82, 0.02, 0.11, unused, unused))
    unused_keys.extend(add_round_key(-0.02, 0.34, 0.15, unused, unused))
    unused_keys.extend(add_round_key(0.20, 0.02, 0.12, unused, unused))
    unused_keys.append(add_box((0.26, -0.32, -0.48), (0.22, 0.035, 0.07), unused))
    unused_keys.append(add_box((1.02, -0.32, 0.34), (0.06, 0.03, 0.22), unused))
    unused_keys.append(add_box((1.78, -0.32, 0.34), (0.06, 0.03, 0.22), unused))
    unused_keys.append(add_box((-1.72, -0.32, -0.5), (0.5, 0.035, 0.045), unused))
    unused_keys.append(add_box((-1.28, -0.32, -0.68), (0.045, 0.035, 0.22), unused))
    unused_keys.extend(add_round_key(3.14, 0.36, 0.15, unused, unused))
    unused_keys.append(add_box((3.1, -0.32, -0.4), (0.24, 0.035, 0.07), unused))
    unused_keys.append(add_disk((3.32, -0.32, -0.4), 0.08, 0.035, unused))
    unused_keys.extend(add_round_key(3.42, 0.02, 0.15, unused, unused))
    unused_keys.extend(add_round_key(3.7, 0.02, 0.15, unused, unused))
    body.extend(unused_keys)

    keys: dict[str, list[bpy.types.Object]] = {
        "KeyF": add_round_key(-2.26, 0.02, 0.24, rim, pearl),
        "KeyD": add_round_key(-1.36, 0.02, 0.28, rim, pearl),
        "KeyS": add_round_key(-0.68, 0.14, 0.32, rim, pearl),
        "KeyA": add_teardrop(-0.22, 0.52, rim, pearl),
        "KeyJ": add_round_key(0.74, 0.02, 0.28, rim, pearl),
        "KeyK": add_round_key(1.4, 0.02, 0.32, rim, pearl),
        "KeyL": add_round_key(2.16, 0.02, 0.32, rim, pearl),
        "Semicolon": [
            add_box((2.8, -0.3, 0.02), (0.2, 0.045, 0.4), rim),
            add_box((2.8, -0.34, 0.02), (0.14, 0.03, 0.3), pearl),
        ],
        "Space": [
            add_box((-1.72, -0.3, -0.72), (0.98, 0.05, 0.28), rim),
            add_box((-1.72, -0.34, -0.72), (0.86, 0.035, 0.2), pearl),
        ],
    }
    markers = unused_keys[:2] + unused_keys[-2:]
    return body, keys, markers


def main() -> None:
    reset()
    body, keys, markers = build()
    layout: dict[str, object] = {"width": WIDTH, "height": HEIGHT, "keys": {}}
    key_layout: dict[str, dict[str, float]] = {}
    for name, objects in keys.items():
        key_layout[name] = project_objects(objects)
    layout["keys"] = key_layout
    left_box = project_objects(markers[:2])
    right_box = project_objects(markers[2:])
    layout["play"] = {"left": left_box["x"], "right": right_box["x"] + right_box["w"]}
    interactive = [obj for group in keys.values() for obj in group]
    set_hidden(interactive, True)
    render_frame(os.path.join(OUT, "flute-body.png"))
    set_hidden(interactive, False)
    render_frame("/tmp/flute-preview.png")
    set_hidden(interactive, True)
    set_hidden(body, True)
    for name, objects in keys.items():
        set_hidden(interactive, True)
        set_hidden(objects, False)
        render_frame(os.path.join(OUT, f"key-{name}.png"))
    with open(os.path.join(OUT, "layout.json"), "w", encoding="utf-8") as handle:
        json.dump(layout, handle, indent=2)
        handle.write("\n")
    print("rendered", OUT)


if __name__ == "__main__":
    main()
    sys.exit(0)
