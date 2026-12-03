"""90_shot: the islet, the sea, the night sky, moonlight and the fixed camera. Runs only in --mode shot.
World space: the sea surface is z = 0; the lighthouse root stands on the islet top (parts.json origin_height).

Colours are the brand's: a navy sky (#0b1c2d at the top), a dark teal sea, gold light only from the lens.
Everything depends on the frame number alone (the beam turns in 40_lantern from shot.json "turn")."""
import math
import random

import bpy
from mathutils import Vector


def _lin(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def _sea_material():
    mat = bpy.data.materials.new("90_sea")
    mat.use_nodes = True
    N, L = mat.node_tree.nodes, mat.node_tree.links
    b = next(n for n in N if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*_lin("#0a2a33"), 1.0)
    b.inputs["Roughness"].default_value = 0.12
    b.inputs["Specular IOR Level"].default_value = 0.6
    tc = N.new("ShaderNodeTexCoord")
    mp = N.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (0.08, 0.35, 1.0)
    noise = N.new("ShaderNodeTexNoise"); noise.inputs["Scale"].default_value = 3.0; noise.inputs["Detail"].default_value = 6.0
    bump = N.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.35; bump.inputs["Distance"].default_value = 0.4
    L.new(tc.outputs["Object"], mp.inputs["Vector"]); L.new(mp.outputs[0], noise.inputs["Vector"])
    L.new(noise.outputs["Fac"], bump.inputs["Height"]); L.new(bump.outputs["Normal"], b.inputs["Normal"])
    return mat


def _sky(scene):
    world = bpy.data.worlds.new("90_night")
    scene.world = world
    world.use_nodes = True
    N, L = world.node_tree.nodes, world.node_tree.links
    bg = next(n for n in N if n.type == "BACKGROUND")
    tc = N.new("ShaderNodeTexCoord")
    sep = N.new("ShaderNodeSeparateXYZ")
    ramp = N.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.0, (*_lin("#16324a"), 1)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.45, (*_lin("#0b1c2d"), 1)
    L.new(tc.outputs["Generated"], sep.inputs[0]); L.new(sep.outputs["Z"], ramp.inputs["Fac"])
    L.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.9


def build(ctx):
    kit, scene = ctx.kit, ctx.scene
    c = ctx.col()
    cam_spec = ctx.SHOT["camera"]
    _sky(scene)

    sea = kit.box("90_sea", (900.0, 900.0, 0.02), c, _sea_material(), loc=(0, 300, -0.01))
    rock_mat = kit.worn_metal("90_rock", base="#1d2b38", rough=0.9, metallic=0.0, wear="#33465a", wear_amount=0.3, grime=0.8, scale=0.6)
    top = float(ctx.P.get("origin_height", 1.2))
    rng = random.Random(7)
    prof = [(-0.6, 0.0), (-0.6, 9.5), (0.0, 8.6)] + [(top * k / 4, 8.4 - 4.6 * k / 4 + rng.uniform(-0.25, 0.25)) for k in range(1, 4)] + [(top, 3.6), (top, 0.0)]
    rock = kit.lathe("90_rock", prof, c, rock_mat, seg=40)
    for v in rock.data.vertices:                       # break up the lathe so it reads as rock
        if v.co.z > -0.5:
            s = 1.0 + 0.09 * math.sin(v.co.x * 1.7 + 3 * math.cos(v.co.y * 0.9))
            v.co.x, v.co.y = v.co.x * s, v.co.y * s

    star_mat = bpy.data.materials.new("90_star")
    star_mat.use_nodes = True
    sb = next(n for n in star_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    sb.inputs["Emission Color"].default_value = (0.93, 0.95, 0.97, 1)
    sb.inputs["Emission Strength"].default_value = 6.0
    for i in range(140):                               # a still starfield on a far shell behind the tower
        a = math.radians(rng.uniform(40, 140)); el = math.radians(rng.uniform(6, 38)); d = 600
        s = kit.cyl(f"90_star_{i}", rng.uniform(0.25, 0.6), 0.1, c, star_mat, seg=6)
        s.location = (math.cos(a) * d * math.cos(el), math.sin(a) * d * math.cos(el), math.sin(el) * d)

    sun = bpy.data.lights.new("90_moon", "SUN")
    sun.energy, sun.color, sun.angle = 0.35, (0.72, 0.82, 1.0), math.radians(2.0)
    sun_ob = bpy.data.objects.new("90_moon", sun)
    sun_ob.rotation_euler = (math.radians(62), 0.0, math.radians(-145))
    c.objects.link(sun_ob)

    lamp = bpy.data.lights.new("90_lamp_glow", "POINT")
    lamp.color, lamp.energy, lamp.shadow_soft_size = (1.0, 0.74, 0.2), 900.0, 0.3
    lamp_ob = bpy.data.objects.new("90_lamp_glow", lamp)
    cx, cy, cz = ctx.shared.get("lens_centre", (0.0, 0.0, 13.4))
    lamp_ob.location = (cx, cy, cz + top)
    c.objects.link(lamp_ob)

    cam = bpy.data.cameras.new("90_camera")
    cam.lens = cam_spec["lens_mm"]
    cam_ob = bpy.data.objects.new("90_camera", cam)
    cam_ob.location = cam_spec["location"]
    cam_ob.rotation_euler = (Vector(cam_spec["look_at"]) - Vector(cam_spec["location"])).to_track_quat("-Z", "Y").to_euler()
    c.objects.link(cam_ob)
    scene.camera = cam_ob
    kit.report(ctx.part)
