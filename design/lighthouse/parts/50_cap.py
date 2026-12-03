"""50_cap: the pointed navy cap over the lantern, the ventilator ball and the finial. Numbers from parts.json."""


def build(ctx):
    kit = ctx.kit
    c = ctx.col()
    it = {i["id"]: i for i in ctx.P["parts"][ctx.part]["items"]}
    navy = kit.mat("paint_navy")
    cp = it["cap"]
    cap = kit.bevel(kit.lathe("50_cap", [(cp["z"][0], 0.0), (cp["z"][0], cp["r"][0]), (cp["z"][1], cp["r"][1]), (cp["z"][1], 0.0)], c, navy, seg=96), 0.02)
    bl = it["ball"]
    prof = [(bl["z_centre"] - bl["r"], 0.0)]
    import math
    for i in range(1, 12):
        a = -math.pi / 2 + math.pi * i / 12
        prof.append((bl["z_centre"] + bl["r"] * math.sin(a), bl["r"] * math.cos(a)))
    prof.append((bl["z_centre"] + bl["r"], 0.0))
    ball = kit.lathe("50_ball", prof, c, navy, seg=32)
    fn = it["finial"]
    finial = kit.pipe("50_finial", [kit.polar(fn["z"][0], 0.0, 0.0), kit.polar(fn["z"][1], 0.0, 0.0)], fn["r"], c, navy, smooth=False)
    kit.adopt([cap, ball, finial])
    kit.report(ctx.part)
