"""40_lantern: the lantern wall, glass and mullions, and the turning lens (60_beams hangs the beams from its pivot).

The lens and beams hang from one pivot (an empty on the Z axis at the beam apex): one moving part, one degree of
freedom, keyed per frame from the shot's "turn" curve (shot.json "beam": start_deg, sweep_deg), so any frame renders
the same on its own. Without a shot the beams point at 0 degrees."""
import math

import bpy


def _glass(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    b = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (0.75, 0.85, 0.9, 1.0)
    b.inputs["Roughness"].default_value = 0.05
    b.inputs["Alpha"].default_value = 0.18
    return mat


def build(ctx):
    kit = ctx.kit
    c = ctx.col()
    it = {i["id"]: i for i in ctx.P["parts"][ctx.part]["items"]}
    white, navy = kit.mat("paint_white"), kit.mat("paint_navy")
    w = it["wall"]
    wall = kit.lathe("40_wall", [(w["z"][0], 0.0), (w["z"][0], w["r"][1]), (w["z"][1], w["r"][0]), (w["z"][1], 0.0)], c, white, seg=96)
    g = it["glass"]
    glass = kit.lathe("40_glass", [(g["z"][0], g["r"]), (g["z"][1], g["r"])], c, _glass("40_glass"), seg=96)
    m = it["mullions"]
    mull = kit.pipe("40_mullion", [kit.polar(m["z"][0], m["at_r"], 22.5), kit.polar(m["z"][1], m["at_r"], 22.5)], m["r"], c, navy, smooth=False)
    mulls = kit.radial(mull, m["count"])
    kit.adopt([wall, glass] + mulls)

    APEX = 13.4  # parts.json 60_beams apex_z: the lens centre
    pivot = bpy.data.objects.new("40_lens_pivot", None)
    c.objects.link(pivot)
    kit.adopt([pivot])
    pivot.location = (0.0, 0.0, APEX)

    le = it["lens"]
    lens_mat = kit.worn_metal("40_lens", base="#fbbd16", rough=0.25, metallic=0.0, wear="#ffd257", wear_amount=0.0, grime=0.0,
                              emission="#fbbd16", emission_strength=9.0)
    lens = kit.cyl("40_lens", le["r"], le["z"][1] - le["z"][0], c, lens_mat, seg=48)
    lens.location = (0.0, 0.0, le["z"][0] - APEX)
    lens["keep_material"] = True
    lens.parent = pivot
    ctx.shared["lens_pivot"] = pivot

    spec = ctx.SHOT.get("beam")
    if spec and ctx.SHOT.get("curves", {}).get("turn"):
        sock = next(n for n in lens_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Strength"]
        cam_deg = spec.get("camera_deg", -90.0)          # the camera looks from -Y

        def setter(f):
            deg = spec["start_deg"] + spec["sweep_deg"] * kit.curve("turn", f)
            pivot.rotation_euler = (0.0, 0.0, math.radians(deg))
            # the flash: brightest as either beam swings through the camera
            face = max(math.cos(math.radians(deg - cam_deg)), math.cos(math.radians(deg + 180 - cam_deg)), 0.0)
            sock.default_value = 9.0 + 70.0 * face ** 14
        kit.key_each_frame(setter, [(pivot, "rotation_euler"), (sock, "default_value")])
    ctx.shared["lens_centre"] = (0.0, 0.0, APEX)
    kit.report(ctx.part)
