"""20_tower: the tapered white tower, four arched windows and the door on the facade (angle -90).
Numbers from parts.json -> parts -> 20_tower. Windows and door are thin navy panels set into the wall surface."""
import math


def _radius_at(z, z0, z1, r0, r1):
    return r0 + (r1 - r0) * (z - z0) / (z1 - z0)


def _arched_panel(kit, name, z_lo, z_hi, width, depth, r_wall, angle, col, mat):
    """A flat navy panel with an arched top, its face just proud of the wall at the facade angle."""
    half = width / 2
    spring = z_hi - half                                    # where the arch begins
    outline = [(-half, z_lo), (half, z_lo), (half, spring)]
    for i in range(1, 12):
        a = math.pi * i / 12
        outline.append((half * math.cos(a), spring + half * math.sin(a)))
    outline.append((-half, spring))
    t = math.radians(angle)
    nx, ny = math.cos(t), math.sin(t)                       # outward normal
    tx, ty = -ny, nx                                        # along the wall
    verts = []
    for d in (r_wall + depth * 0.5, r_wall - depth):       # front face proud of the wall, back face inside it
        for u, z in outline:
            verts.append((nx * d + tx * u, ny * d + ty * u, z))
    n = len(outline)
    faces = [list(range(n))[::-1], list(range(n, 2 * n))]
    faces += [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    return kit.mesh(name, verts, faces, col, mat)


def build(ctx):
    kit = ctx.kit
    c = ctx.col()
    it = {i["id"]: i for i in ctx.P["parts"][ctx.part]["items"]}
    white, navy = kit.mat("paint_white"), kit.mat("paint_navy")
    tw = it["tower"]
    z0, z1 = tw["z"]
    r0, r1 = tw["r"]
    tower = kit.lathe("20_tower", [(z0, 0.0), (z0, r0), (z1, r1), (z1, 0.0)], c, white, seg=128)
    objs = [tower]
    w = it["windows"]
    for i, zc in enumerate(w["z_centres"]):
        lo, hi = zc - w["height"] / 2, zc + w["height"] / 2
        r_wall = _radius_at(zc, z0, z1, r0, r1)
        objs.append(_arched_panel(kit, f"20_window_{i + 1}", lo, hi, w["width"], w["depth"], r_wall, w["angle"], c, navy))
    d = it["door"]
    r_door = _radius_at(sum(d["z"]) / 2, z0, z1, r0, r1)
    objs.append(_arched_panel(kit, "20_door", d["z"][0], d["z"][1], d["width"], d["depth"], r_door, d["angle"], c, navy))
    kit.adopt(objs)
    kit.report(ctx.part)
