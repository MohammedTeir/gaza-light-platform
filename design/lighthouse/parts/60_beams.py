"""60_beams: two opposite soft cones of light from the lens centre, parented to the lens pivot built by 40_lantern,
so they turn with the lens. Numbers from parts.json -> parts -> 60_beams."""
import math

import bpy


def _beam_material(name, length):
    """Soft gold light: transparent, glowing most at the lens and fading to nothing at the far end."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    N, L = mat.node_tree.nodes, mat.node_tree.links
    N.clear()
    out = N.new("ShaderNodeOutputMaterial")
    mix = N.new("ShaderNodeMixShader")
    tr = N.new("ShaderNodeBsdfTransparent")
    em = N.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (1.0, 0.72, 0.12, 1.0)
    em.inputs["Strength"].default_value = 2.2
    tc = N.new("ShaderNodeTexCoord")
    sep = N.new("ShaderNodeSeparateXYZ")
    div = N.new("ShaderNodeMath"); div.operation = "DIVIDE"; div.inputs[1].default_value = length
    inv = N.new("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1.0
    pw = N.new("ShaderNodeMath"); pw.operation = "POWER"; pw.inputs[1].default_value = 2.2
    k = N.new("ShaderNodeMath"); k.operation = "MULTIPLY"; k.inputs[1].default_value = 0.42; k.use_clamp = True
    L.new(tc.outputs["Object"], sep.inputs[0]); L.new(sep.outputs["X"], div.inputs[0]); L.new(div.outputs[0], inv.inputs[1])
    L.new(inv.outputs[0], pw.inputs[0]); L.new(pw.outputs[0], k.inputs[0])
    # soft edges: a hollow cone is brightest where its surface faces the camera (the centre line), dim at grazing edges
    lw = N.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.5
    face = N.new("ShaderNodeMath"); face.operation = "SUBTRACT"; face.inputs[0].default_value = 1.0
    fp = N.new("ShaderNodeMath"); fp.operation = "POWER"; fp.inputs[1].default_value = 2.5
    both = N.new("ShaderNodeMath"); both.operation = "MULTIPLY"; both.use_clamp = True
    L.new(lw.outputs["Facing"], face.inputs[1]); L.new(face.outputs[0], fp.inputs[0])
    L.new(k.outputs[0], both.inputs[0]); L.new(fp.outputs[0], both.inputs[1]); L.new(both.outputs[0], mix.inputs["Fac"])
    L.new(tr.outputs[0], mix.inputs[1]); L.new(em.outputs[0], mix.inputs[2]); L.new(mix.outputs[0], out.inputs["Surface"])
    mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else None
    return mat



def build(ctx):
    kit = ctx.kit
    c = ctx.col()
    b = {i["id"]: i for i in ctx.P["parts"][ctx.part]["items"]}["beams"]
    pivot = ctx.shared["lens_pivot"]
    mat = _beam_material("60_beam", b["length"])
    beams = []
    for i in range(b["count"]):
        cone = kit.cyl(f"60_beam_{i + 1}", b["start_r"], b["length"], c, mat, seg=48, axis="X", caps=False, r2=b["end_r"])
        cone.rotation_euler = (0.0, 0.0, math.pi * i)
        cone.visible_shadow = False
        cone["keep_material"] = True
        beams.append(cone)
    kit.adopt(beams, parent=pivot)
    kit.report(ctx.part)
