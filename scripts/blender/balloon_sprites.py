"""Render grayscale balloon frames for the web game. Run with Blender."""

import math
import os
import sys

import bpy

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "src", "game", "balloonLongTone", "art")
os.makedirs(OUT, exist_ok=True)


def reset(gloss: bool = False) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.film_transparent = True
    scene.render.resolution_x = 384
    scene.render.resolution_y = 512
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes.get("Background")
    background.inputs[0].default_value = (0.08, 0.08, 0.1, 1.0) if gloss else (0.7, 0.72, 0.76, 1.0)
    background.inputs[1].default_value = 0.15 if gloss else 0.55
    camera_data = bpy.data.cameras.new("Camera")
    camera = bpy.data.objects.new("Camera", camera_data)
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.location = (0.0, -6.6, 0.12)
    camera.rotation_euler = (math.radians(88), 0.0, 0.0)
    camera_data.lens = 50
    key_data = bpy.data.lights.new("Key", "AREA")
    key_data.energy = 900 if gloss else 240
    key_data.size = 2.6
    key = bpy.data.objects.new("Key", key_data)
    scene.collection.objects.link(key)
    key.location = (-1.6, -2.2, 2.6)
    fill_data = bpy.data.lights.new("Fill", "AREA")
    fill_data.energy = 20 if gloss else 140
    fill_data.size = 3.4
    fill = bpy.data.objects.new("Fill", fill_data)
    scene.collection.objects.link(fill)
    fill.location = (2.0, -1.4, 1.2)
    bottom_data = bpy.data.lights.new("Bottom", "AREA")
    bottom_data.energy = 40 if gloss else 260
    bottom_data.size = 3.2
    bottom = bpy.data.objects.new("Bottom", bottom_data)
    scene.collection.objects.link(bottom)
    bottom.location = (0.2, -1.8, -1.6)
    rim_data = bpy.data.lights.new("Rim", "AREA")
    rim_data.energy = 90
    rim_data.size = 2.0
    rim = bpy.data.objects.new("Rim", rim_data)
    scene.collection.objects.link(rim)
    rim.location = (0.4, 2.2, 1.4)


def rubber(name: str, roughness: float, specular: float) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.0, 0.0, 0.0, 1.0) if name == "Gloss" else (0.86, 0.86, 0.88, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    elif "Specular" in bsdf.inputs:
        bsdf.inputs["Specular"].default_value = specular
    return material


def build(inflate: float, gloss: bool) -> None:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=1.0, location=(0.0, 0.0, 0.42))
    body = bpy.context.active_object
    width = 0.58 + 0.42 * inflate
    height = 0.64 + 0.56 * inflate
    body.scale = (width * (1.0 + 0.06 * (1.0 - inflate)), width, height)
    wrinkle = body.modifiers.new("Wrinkle", "DISPLACE")
    texture = bpy.data.textures.new("Wrinkle", "CLOUDS")
    texture.noise_scale = 0.55
    wrinkle.texture = texture
    wrinkle.strength = 0.16 * (1.0 - inflate)
    bpy.ops.object.shade_smooth()
    body.data.materials.append(rubber("Gloss" if gloss else "Body", 0.04 if gloss else 0.68, 1.0 if gloss else 0.12))
    knot_z = 0.42 - height - 0.05
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.11, location=(0.0, 0.0, knot_z))
    knot = bpy.context.active_object
    knot.scale = (1.0, 1.0, 0.72)
    bpy.ops.object.shade_smooth()
    knot.data.materials.append(body.data.materials[0])
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.012, depth=0.72, location=(0.0, 0.0, knot_z - 0.42))
    string = bpy.context.active_object
    string.data.materials.append(body.data.materials[0])


def render_frame(path: str) -> None:
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main() -> None:
    frames = 12
    for index in range(frames):
        inflate = index / (frames - 1)
        reset(False)
        build(inflate, False)
        render_frame(os.path.join(OUT, f"balloon-{index:02d}.png"))
        reset(True)
        build(inflate, True)
        render_frame(os.path.join(OUT, f"gloss-{index:02d}.png"))
    print("rendered", OUT)


if __name__ == "__main__":
    main()
    sys.exit(0)
