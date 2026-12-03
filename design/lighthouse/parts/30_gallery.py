"""30_gallery: the navy deck round the tower top, sixteen posts and the top rail. Numbers from parts.json."""
import math


def build(ctx):
    kit = ctx.kit
    c = ctx.col()
    it = {i["id"]: i for i in ctx.P["parts"][ctx.part]["items"]}
    navy = kit.mat("paint_navy")
    d = it["deck"]
    deck = kit.bevel(kit.lathe("30_deck", [(d["z"][0], 0.0), (d["z"][0], d["r"]), (d["z"][1], d["r"]), (d["z"][1], 0.0)], c, navy, seg=96), 0.02)
    p = it["posts"]
    post = kit.pipe("30_post", [kit.polar(p["z"][0], p["at_r"], 0.0), kit.polar(p["z"][1], p["at_r"], 0.0)], p["r"], c, navy, smooth=False)
    posts = kit.radial(post, p["count"])
    r = it["rail"]
    pts = [kit.polar(r["z"], r["at_r"], 360.0 * i / 64) for i in range(64)]
    rail = kit.pipe("30_rail", pts, r["r"], c, navy, cyclic=True)
    kit.adopt([deck, rail] + posts)
    kit.report(ctx.part)
