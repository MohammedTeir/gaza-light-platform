"""10_base: the round stone plinth. Numbers from parts.json -> parts -> 10_base."""


def build(ctx):
    kit = ctx.kit
    c = ctx.col()
    it = {i["id"]: i for i in ctx.P["parts"][ctx.part]["items"]}
    p = it["plinth"]
    plinth = kit.bevel(kit.lathe("10_plinth", [(p["z"][0], 0.0), (p["z"][0], p["r"][0]), (p["z"][1], p["r"][1]), (p["z"][1], 0.0)], c, kit.mat("stone"), seg=96), 0.04)
    kit.adopt([plinth])
    kit.report(ctx.part)
