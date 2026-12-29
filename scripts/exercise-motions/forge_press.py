"""Forge's presses: dips with a belt or a machine, push-ups and a plank with a load, handstand push-ups,
floor, Larsen and push press, and the palm-to-palm chest squeeze.

The belt, chain, vest and the moving parts of the assisted dip machine are meshes drawn here around the body
and saved to data/equipment as they are built; the plate is the library's own.
"""
import hashlib
import os
from pathlib import Path
from lib import *
import numpy as np
import shapes
from shapes import Mesh, rounded_box, tube, torus, plate, beam, STEEL, RUBBER, DARK, FRAME
from sets.a_squat import SIDES_
from sets.f_bench import lying, on_floor, LIE, PRESS, over, FM, db_press
from flow import skin_part

EQUIPMENT = Path(__file__).resolve().parents[2] / 'data/equipment'
NYLON, VEST, POCKET, CHROME, WALL = 0x2B2F36, 0x3A516B, 0x46617F, 0xD4DCDE, 0xC9CDD1

# --- meshes that follow the body
def saved(m):
    """A mesh of this file, ready to be carried: its name in data/equipment."""
    v, n, i, _, c = m.merged(); name = 'set-' + hashlib.sha256(v.astype('<f4').tobytes() + n.astype('<f4').tobytes() + i.astype('<u2').tobytes() + str(c).encode()).hexdigest()[:12]
    if not (EQUIPMENT / f'{name}.json').exists():
        tmp = f'.new-{name}-{os.getpid()}'; m.save(EQUIPMENT, tmp)
        for end in ('bin', 'json'): (EQUIPMENT / f'{tmp}.{end}').replace(EQUIPMENT / f'{name}.{end}')
    return name

def trunk_skin(g, names=('chest', 'pelvis')):
    """The skin of the trunk of the standing body."""
    r = g.b.rig; own = r.weight.argmax(1); return r.rest[np.isin(own, [r.joints.index(n) for n in names])]

def worked_skin(g, names=('chest', 'pelvis')):
    """The trunk as it gets during the movement, all poses together, in the places of the standing body."""
    r = g.b.rig; j = g.J.index('chest'); part = skin_part(g.b, names, 1)
    return np.concatenate([(part.pose(g.M[i]) - g.M[i][j][:, 3]) @ g.M[i][j][:, :3] for i in range(0, g.n, max(1, g.n // 8))])

def hull(P):
    out = []
    P = sorted(map(tuple, P))
    for run in (P, P[::-1]):
        h = []
        for p in run:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) <= 0: h.pop()
            h.append(p)
        out += h[:-1]
    return np.array(out)

def ring(q, y, off, n=48):
    """Points around the trunk at the height y, `off` outside the skin."""
    s = q[np.abs(q[:, 1] - y) < .016]; H = hull(s[:, [0, 2]].round(5)); c = (H.min(0) + H.max(0)) / 2; out = []
    for a in np.linspace(0, 2 * np.pi, n + 1):
        d = np.array([np.sin(a), np.cos(a)]); best = 0.
        for p0, p1 in zip(H, np.roll(H, -1, 0)):
            e = p1 - p0; det = d[0] * -e[1] + d[1] * e[0]
            if abs(det) < 1e-9: continue
            rr = p0 - c; t = (rr[0] * -e[1] + rr[1] * e[0]) / det; u = (d[0] * rr[1] - d[1] * rr[0]) / det
            if t > 0 and -1e-6 <= u <= 1 + 1e-6: best = max(best, t)
        out.append((c[0] + d[0] * (best + off), y, c[1] + d[1] * (best + off)))
    return np.array(out)

def sheet(m, rows, color, flip=False):
    """A surface through rows of points of equal length."""
    P = np.array(rows); h, w = P.shape[:2]; du = np.gradient(P, axis=1); dv = np.gradient(P, axis=0); N = np.cross(du, dv) * (-1 if flip else 1); N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    k = np.arange(h * w).reshape(h, w); a, b, c, d = k[:-1, :-1].ravel(), k[:-1, 1:].ravel(), k[1:, 1:].ravel(), k[1:, :-1].ravel()
    m.add(P.reshape(-1, 3), N.reshape(-1, 3), np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)]), color)

def cut(q, y0, y1, side, off, rows, n=48):
    """Rings from y0 up to y1, the top edge cut down by `side` under the arms."""
    ys = np.linspace(y0, y1, 14); R = np.stack([ring(q, y, off, n) for y in ys])
    top = y1 - side * np.sin(np.linspace(0, 2 * np.pi, n + 1)) ** 4
    return [np.stack([[np.interp(y, ys, R[:, k, c]) for c in range(3)] for k, y in enumerate(y0 + (top - y0) * t)]) for t in np.linspace(0, 1, rows)]

def band(m, q, y0, y1, off, color, thick=.010, side=0., rows=5):
    """A wide strap or a vest body: rings around the trunk, closed at both edges."""
    outer = cut(q, y0, y1, side, off, rows); inner = cut(q, y0, y1, side, off - thick, rows)
    sheet(m, outer, color); sheet(m, inner, color, True)
    for o, i in ((outer[0], inner[0]), (outer[-1], inner[-1])):
        sheet(m, [o, i], color)
        for p, p1 in zip(o, o[1:]): tube(m, p, p1, .006, color)
    return outer

def vest_mesh(g):
    """A weight vest on the standing body, in its own places: carried by the chest."""
    h = g.b.h; a = worked_skin(g, ('upperL', 'upperR')); q = np.concatenate([worked_skin(g), a[(np.abs(a[:, 0]) < .098 * h) & (a[:, 1] < .735 * h)]]); m = Mesh()
    rows = band(m, q, .625 * h, .742 * h, .022, VEST, side=.092 * h, rows=9)
    top = worked_skin(g, ('chest',))
    for s in (-1, 1):
        lines = []
        for x in np.linspace(s * .064, s * .090, 5):
            sl = top[(np.abs(top[:, 0] - x) < .018) & (top[:, 1] > .70 * h)]; H = hull(sl[:, [2, 1]].round(5))
            y0 = .722 * h; mid = np.array([(sl[:, 0].min() + sl[:, 0].max()) / 2, y0]); path = []
            for a in np.linspace(np.radians(90), np.radians(-90), 26):      # from the front over the shoulder to the back
                d = np.array([np.sin(a), np.cos(a)]); best = 0.
                for p0, p1 in zip(H, np.roll(H, -1, 0)):
                    e = p1 - p0; det = d[0] * -e[1] + d[1] * e[0]
                    if abs(det) < 1e-9: continue
                    rr = p0 - mid; t = (rr[0] * -e[1] + rr[1] * e[0]) / det; u = (d[0] * rr[1] - d[1] * rr[0]) / det
                    if t > 0 and -1e-6 <= u <= 1 + 1e-6: best = max(best, t)
                p = mid + d * (best + .017); path.append((x, p[1], p[0]))
            lines.append(path)
        sheet(m, lines, VEST, s > 0); sheet(m, lines, VEST, s < 0)
        for edge in (lines[0], lines[-1]):
            for p, p1 in zip(edge, edge[1:]): tube(m, p, p1, .006, VEST)
    # pockets with the weights, front and back
    for front in (1, -1):
        for y in (.650, .695):
            r = ring(q, y * h, .022); z = r[:, 2].max() if front > 0 else r[:, 2].min()
            for x in (-.062, .062):
                near = r[(np.abs(r[:, 0] - x) < .05) & (r[:, 2] * front > 0)]; z = near[:, 2].max() if front > 0 else near[:, 2].min()
                rounded_box(m, [x, y * h, z + front * .008], [.095, .066, .034], .012, POCKET, 3)
    return m

def vest(g):
    name = saved(vest_mesh(g)); j = g.J.index('chest')
    g.carry(name, lambda i: (g.M[i][j][:, :3], g.M[i][j][:, 3]))

def plate_on_back(g, y=.71):
    """The library's plate flat on the upper back, resting on the two places where the back reaches furthest."""
    h = g.b.h; c = V(0, y * h, -.03); j = g.J.index('chest')
    # the back as posed, at both ends of the loop, in the chest's own places: the blades move with the arms
    skin = skin_part(g.b, ('chest', 'pelvis', 'upperL', 'upperR'), 1)
    q = np.concatenate([(skin.pose(M) - M[j][:, 3]) @ M[j][:, :3] for M in (g.M[0], g.M[len(g.M) // 2])])
    q = q[(np.abs(q[:, 0]) < .098 * h) & (q[:, 1] < .80 * h)]; best = None; R_ = .19
    for th in np.radians(np.arange(-30, 31, 2)):
        n = V(0, np.sin(th), -np.cos(th)); up = V(0, np.cos(th), np.sin(th)); v = q - c; a, u = v @ X, v @ up
        k = (a * a + u * u < R_ * R_) & (v @ n > 0); d = v[k] @ n; upper, lower = d[u[k] > .05], d[u[k] < -.05]
        if len(upper) and len(lower):
            gap = d.max() - min(upper.max(), lower.max())
            if best is None or gap < best[0]: best = gap, n, up, d.max()
    _, n, up, far = best; centre = c + n * (far + .0165); R0 = np.stack([np.cross(up, n), up, n], 1)
    g.carry('gym-held-plate', lambda i: (g.M[i][j][:, :3] @ R0, g.M[i][j] @ np.append(centre, 1)))

# --- dip belt: the same as for the weighted pull-ups (forge_arms.py), so the two groups show one belt
def dip_belt(g, drop=.49, ahead=0, d=.32):
    """drop: from the belt's rings to the middle of the plate. d: diameter of the plate. ahead: how far the plate is held forward of its plumb line.
    The belt turns with the pelvis. Chain and plate hang straight down, and swing forward only as far as the thighs push them.
    The chain runs in front of the plate's front face, down to a ring whose pin goes through the hole."""
    def save(m):
        v, _, i, _, _ = m.merged(); name = 'set-' + hashlib.sha256(v.astype('<f4').tobytes() + i.astype('<u2').tobytes()).hexdigest()[:12]; folder = EQUIPMENT
        if not (folder / f'{name}.json').exists():
            import os
            t = f'.new-{name}-{os.getpid()}'; m.save(folder, t); (folder / f'{t}.bin').replace(folder / f'{name}.bin'); (folder / f'{t}.json').replace(folder / f'{name}.json')
        return name
    zp, thick = -.0415, .045      # the middle of the plate, behind the plane of the chain
    def make():
        S = g.S; R, o = g.M[0][0][:, :3], g.at('hips', 0); q = (skin_part(g.b, ('pelvis', 'thigh', 'chest'), 1).pose(g.M[0]) - o) @ R; level = .050 * S
        def hull(y):
            pts = sorted(map(tuple, q[np.abs(q[:, 1] - y) < .014][:, [0, 2]].round(4))); out = []
            for run in (pts, pts[::-1]):
                h = []
                for p in run:
                    while len(h) > 1 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) <= 0: h.pop()
                    h.append(p)
                out += h[:-1]
            return np.array(out)
        H = hull(level); mid = (H.max(0) + H.min(0)) / 2; th = np.linspace(0, 2 * np.pi, 97)[:-1]; D = np.stack([np.sin(th), np.cos(th)], 1)      # th = 0: the front
        def reach(y):
            """How far the body goes from the middle, in every direction, at the height y."""
            H = hull(y); E = np.roll(H, -1, 0) - H; N = np.stack([E[:, 1], -E[:, 0]], 1); N /= np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None]; N *= np.sign((N * (H - mid)).sum(1))[:, None]
            a = D @ N.T; b = (N * (H - mid)).sum(1); return np.where(a > 1e-6, b / np.maximum(a, 1e-6), np.inf).min(1)
        back = np.clip(-D[:, 1] * 1.3, -1, 1); tall = .080 + .028 * back; y = level + .012 * back      # wide at the back, lower and narrower in front
        low, top = reach(level - .040), reach(level + .040)
        def ring(off, up): r = (low if up < 0 else top) + off; return np.stack([mid[0] + D[:, 0] * r, y + tall * up, mid[1] + D[:, 1] * r], 1)
        belt = Mesh(); n = len(th); k = np.arange(n); j = (k + 1) % n; tri = np.concatenate([np.stack([k, j, k + n], 1), np.stack([j, j + n, k + n], 1)]); out = np.stack([D[:, 0], 0 * k, D[:, 1]], 1); up = np.tile([0., 1, 0], (n, 1))
        for lo, hi, nor in ((ring(.008, -.5), ring(.008, .5), out), (ring(-.004, -.5), ring(-.004, .5), -out), (ring(-.004, .5), ring(.008, .5), up), (ring(-.004, -.5), ring(.008, -.5), -up)):
            belt.add(np.concatenate([lo, hi]), np.concatenate([nor, nor]), tri, 0x2B2F36)
        ax = .085 * S; front = hull(level - .030); front = front[(np.abs(np.abs(front[:, 0]) - ax) < .045) & (front[:, 1] > mid[1]), 1].max() + .028; at = V(0, level - .030, front)
        chain = Mesh(); plate(chain, (0, -drop, zp), (0, 0, 1), d, thick)
        for x in (-ax, ax):
            torus(chain, (x, 0, 0), (1, 0, 0), .018, .006, 0xD4DCDE, 14, 6)
            a0, a1 = np.array([x, -.012, 0]), np.array([x * .05, -drop + .040, 0]); m = int(np.linalg.norm(a1 - a0) / .024) + 1; u = (a1 - a0) / np.linalg.norm(a1 - a0); e = np.cross(u, [0, 0, 1]); e /= np.linalg.norm(e)
            for i in range(m + 1): torus(chain, a0 + (a1 - a0) * i / m, e if i % 2 else np.cross(u, e), .0145, .0042, 0xD4DCDE, 12, 6)
        behind = zp - thick / 2 - .012
        torus(chain, (0, -drop + .016, 0), (1, 0, 0), .020, .006, 0xD4DCDE, 16, 6)      # the ring that joins the chain
        tube(chain, (0, -drop, .004), (0, -drop, behind), .009, 0xD4DCDE)                # its pin, through the hole
        torus(chain, (0, -drop, behind), (0, 0, 1), .030, .007, 0xD4DCDE, 16, 6)         # and the collar that holds the plate
        return save(belt), save(chain), at
    belt, chain, at = g.b.__dict__.setdefault('dip_belt_press', {}).setdefault((drop, ahead, d), make())
    def hang(i):
        anchor = g.at('hips', i) + g.M[i][0][:, :3] @ at; q = skin_part(g.b, ('pelvis', 'thigh'), 2).pose(g.M[i]) - anchor; x, y, z = q.T; ax = .085 * g.S
        disc = (x ** 2 + (y + drop) ** 2 < (d / 2) ** 2)                                                              # what is behind the plate
        links = (y < -.08) & (y > -drop) & (np.abs(np.abs(x) - ax * (1 + .95 * y / drop)) < .022)                     # and behind the two chains
        a = max([np.arctan2(ahead, drop)] + [np.arctan2(z[m] - back, -y[m]).max() for m, back in ((disc, zp - thick / 2), (links, -.019)) if m.any()]); c, s = np.cos(a), np.sin(a)
        return np.array([[1, 0, 0], [0, c, s], [0, -s, c]]), anchor
    g.carry(belt, lambda i: (g.M[i][0][:, :3], g.at('hips', i)))
    g.carry(chain, hang)

def dip_bars(g):
    y = g.grip('R', 0)[1]
    for s, k in SIDES_: x, _, z = g.grip(k, 0); g.tube([x, y, z - .42], [x, y, z + .30], .019); g.beam([x, 0, z - .40], [x, y, z - .40], .055); g.beam([x, 0, z + .26], [x, y, z + .26], .055); g.box([x, .02, z - .07], [.07, .04, .95])
    g.beam([g.grip('L', 0)[0], .10, z - .40], [g.grip('R', 0)[0], .10, z - .40], .05)

# --- dips
DIP = {'h': (.285, 1.20, 0), 'th': (0, 0, 1), 'el': (.45, .1, -1), 'hf': 4, 'kb': 62, 'ha': 1, 'hr': 0, 'ap': 22}
DK = dict(root='fix', leg='fk', arm='ik', hand='w', rig='grip', camera=(1, .2, .75))
def weighted_dip(g): dip_bars(g); dip_belt(g)
ex('Weighted Dip', 'tr ch.9 fd.6', [dict(hip=(0, 1.295, -.005), lean=4), dict(hip=(0, 1.02, -.17), lean=30, hf=4, nod=-6)], 3.6, (.07, .52, .58, .93), {**DIP, 'ha': 5, 'ap': 30}, id='forge-weighted-dip', gear=weighted_dip, **DK)

def assisted_machine(g):
    S = g.S; shins = skin_part(g.b, ('shin', 'thigh'), 2)
    def knee(i):
        k = (g.at('kneeL', i) + g.at('kneeR', i)) / 2; v = shins.pose(g.M[i]); m = (v[:, 2] < k[2] + .03) & (v[:, 2] > k[2] - .17) & (v[:, 1] < k[1])
        return V(0, v[m, 1].min() + .006, k[2] - .05)
    path = np.array(g.over(knee)); zp = path[:, 2].mean(); low, high = path[:, 1].min(), path[:, 1].max(); zc = zp + .56
    pad = Mesh(); rounded_box(pad, [0, -.040, 0], [.50, .075, .24], .030, NYLON, 6); rounded_box(pad, [0, -.092, 0], [.36, .030, .18], .008, FRAME, 3)
    beam(pad, [0, -.11, 0], [0, -.11, zc - zp - .06], .07, .07, FRAME); rounded_box(pad, [0, -.14, zc - zp], [.14, .22, .14], .012, DARK, 3)
    name = saved(pad); g.carry(name, lambda i: (np.eye(3), np.array([0, path[i][1], zp])))   # the column is fixed: the carriage only goes up and down
    # the column the pad slides on, and the weight stack in front of it
    for s in (-1, 1): g.tube([s * .045, .05, zc], [s * .045, 2.22, zc], .018, CHROME)
    zs = zc + .22
    for s in (-1, 1): g.tube([s * .11, .05, zs], [s * .11, 1.95, zs], .012, CHROME); g.beam([s * .21, 0, zs], [s * .21, 2.22, zs], .05)
    n = 7; t = .045
    for i in range(n): g.box([0, .10 + i * t + t / 2, zs], [.32, t - .006, .12], RUBBER, .006)
    base = .10 + n * t; top = Mesh()
    for i in range(5): rounded_box(top, [0, i * t + t / 2, 0], [.32, t - .006, .12], .006, DARK, 3)
    rounded_box(top, [0, 5 * t + .02, 0], [.10, .04, .08], .008, FRAME, 3)
    heavy = saved(top); lift = lambda i: base + .012 + (high - path[i][1]) * .9
    g.carry(heavy, lambda i: (np.eye(3), np.array([0, lift(i), zs])))
    g.rod(lambda i: V(0, lift(i) + 5 * t + .03, zs), lambda i: V(0, 2.16, zs), .005, DARK)
    g.beam([0, 2.22, zc], [0, 2.22, zs], .07); g.beam([-.21, 2.22, zs], [.21, 2.22, zs], .06); g.tube([-.03, 2.17, zs], [.03, 2.17, zs], .05, DARK)
    # the cable comes over a second pulley and down between the guide rods to the carriage
    g.tube([-.03, 2.17, zc + .05], [.03, 2.17, zc + .05], .05, DARK)
    g.rod(lambda i: V(0, path[i][1] - .035, zc), lambda i: V(0, 2.17, zc), .005, DARK)
    # posts at the sides carry the dip handles and the pull-up grips above
    gl, gr = g.grip('L', 0), g.grip('R', 0); y = gl[1]; z = gl[2]
    for s, k in SIDES_:
        x, _, _ = g.grip(k, 0); g.tube([x, y, z - .10], [x, y, z + .13], .019, RUBBER); g.tube([x, y, z + .13], [x, y, z + .24], .019, STEEL)
        g.beam([x, y, z + .24], [s * .42, y, zc - .05], .05); g.beam([s * .42, 0, zc - .05], [s * .42, 2.20, zc - .05], .065); g.box([s * .42, .03, zc - .30], [.09, .06, 1.0])
        g.beam([s * .42, 2.17, zc - .05], [s * .42, 2.20, zc - .42], .05); g.tube([s * .42, 2.20, zc - .42], [s * .20, 2.20, zc - .46], .017, RUBBER)
    g.beam([-.42, 2.18, zc - .05], [.42, 2.18, zc - .05], .06); g.beam([-.42, .07, zc - .05], [.42, .07, zc - .05], .06); g.box([0, .03, zs], [.62, .06, .24])
    # steps to climb on
    for s in (-1, 1): g.box([s * .36, .28, zc - .28], [.14, .03, .22], DARK); g.beam([s * .42, .26, zc - .28], [s * .36, .26, zc - .28], .04); g.beam([s * .42, 0, zc - .28], [s * .42, .28, zc - .28], .04)
ex('Assisted Dip', 'tr ch.9 fd.6', [dict(hip=(0, 1.295, -.005), lean=4, hf=10, kb=96), dict(hip=(0, 1.035, -.13), lean=26, hf=49, kb=113, nod=-6)], 3.4, (.07, .50, .56, .93),
   {**DIP, 'ha': 3, 'ap': 40}, id='forge-assisted-dip', gear=assisted_machine, **{**DK, 'camera': (1, .18, .25)})

# --- on the hands and feet
LEG, TRUNK, FOOT = .872, .508, .205            # knee to ankle and hip, hip to shoulder, ankle above the toes
def plank(arm, share=.6, L=LEG + TRUNK):
    """Slope of a straight body on straight arms, and where the shoulders are from the hands, in metres."""
    a = 0.
    for _ in range(20): a = np.arcsin(np.clip((arm * np.cos(share * a) - FOOT) / L, -.9, .95))
    return np.degrees(a), arm * np.sin(share * a), L * np.cos(a)
a, back, L = plank(.512); a2, _, _ = plank(.20, .3); Z0 = -back - L
PUSH = [dict(lean=90 - a, ap=66 - (90 - a)), dict(lean=90 - a2, ap=66 - (90 - a2))]
ex('Weighted Push-Up', 'ch tr.8 fd.7 co.4', PUSH, 3.4, (.06, .50, .56, .94), {'h': (.27, 0, 0), 'el': (.75, .1, -.75), 'pin': (0, 0, Z0), 'hf': 0, 'kb': 3, 'ha': 2.5, 'nod': -10},
   id='forge-weighted-push-up', root='pin', at='tips', leg='fk', arm='flat', camera=(1, .42, .35), gear=lambda g: plate_on_back(g, .69))

# one arm: the feet wide, the hand under the chest, the other in the small of the back
a, back, L = plank(.50, L=(LEG + TRUNK) * .955); a2, _, _ = plank(.23, .3, (LEG + TRUNK) * .955); Z0 = -back - L
ONE_ = dict(uR=(.55, -.75, -.45), elR=(1, .1, -.35), ebR=100, twR=200)
def onearm_key(a_, **kw): return dict(lean=90 - a_, ap=62 - (90 - a_), **kw)
ex('One-Arm Push-Up', 'ch tr.9 fd.7 co.7', [onearm_key(a, twist=-7, side=0), onearm_key(a2, twist=-10)], 3.6, (.06, .52, .58, .94),
   {'h': (.085, 0, -.02), 'hy': 12, 'elL': (.8, -.8, -.45), 'pin': (0, 0, Z0), 'hf': 0, 'kb': 3, 'ha': 17, 'ar': 8, 'nod': -10, 'hR': (-.175, -.33, -.074), 'thR': (0, 1, 0), 'elR': (1, .2, -.6)},
   id='forge-one-arm-push-up', root='pin', at='tips', leg='fk', armL='flat', armR='ik', af='c', rig='palm-flat', camera=(.8, .55, .9))

# --- handstand push-ups: upside down (lean 180), the fingers point to +z, which is where the back looks and the wall stands
HS = {'h': (.24, 0, 0), 'el': (.55, 0, -1), 'hf': 0, 'kb': 2, 'ha': 1, 'ap': 42}
HK = dict(root='fix', leg='fk', arm='flat')
# free: the head goes down in front of the hands, the hips stay over them
ex('Handstand Push-Up', 'fd tr.9 sd.6 tp.4 co.3', [dict(lean=180, hip=(0, 1.099, -.045), bend=-3, nod=-30), dict(lean=163, hip=(0, .775, .0), bend=-2, hf=-2, nod=-48)], 3.8, (.08, .52, .60, .93),
   HS, id='forge-handstand-push-up', camera=(1, .12, -.45), **HK)
def wall(g):
    feet = skin_part(g.b, ('foot',), 1); z = max(np.partition(feet.pose(M)[:, 2], -4)[-4] for M in g.M)
    g.box([0, 1.25, z + .06], [1.20, 2.50, .12], WALL, .008)
# at the wall the body is arched just enough for the heels to stay on it, and the head stays short of it
WK = [dict(lean=180, hip=(0, 1.088, -.035), bend=-6, hf=-22, nod=-30), dict(lean=173, hip=(0, .807, -.055), bend=-6, hf=-30.6, nod=-48)]
ex('Wall Handstand Push-Up', 'fd tr.9 sd.6 tp.4', WK, 3.8, (.08, .52, .60, .93), HS, id='forge-wall-handstand-push-up', gear=wall, camera=(1, .12, -.55), **HK)
ex('Weighted Handstand Push-Up', 'fd tr.9 sd.6 tp.4 co.3', WK, 4.0, (.08, .54, .62, .93), HS, id='forge-weighted-handstand-push-up', gear=lambda g: (vest(g), wall(g)), camera=(1, .12, -.55), **HK)

# --- lying
# the upper arms come to rest on the floor, a clear stop, and the press goes from there
db_press('Dumbbell Floor Press', 'ch tr.8 fd.6', keys=[dict(h=(.02, -.03, .63), el=(1, -.6, -.2)), dict(h=(.235, -.13, .262), el=(.8, -.75, -.3))], floor=on_floor(), gear=FM,
         sec=3.8, id='forge-floor-press-dumbbell')
ALL[-1]['spec']['times'] = [(0, 0), (.06, 0), (.46, 1), (.63, 1), (.93, 0), (1, 0)]
# the legs straight and off the floor: no drive from the feet
ex('Larsen Press', 'ch tr.8 fd.7 co.3', [dict(bar=over(0, .03, .62), el=(1, -.6, -.2)), dict(bar=(-.155, -.004), el=(.85, -.55, -.5))], 3.8, PRESS,
   {**lying(0), 'gw': .225, 'th': (-1, 0, 0), 'hf': 12, 'kb': 3, 'ha': 3, 'ap': 12}, id='forge-larsen-press', prop='bar-heavy', arm='bar', barf='press', gear=lambda g: g.bench(True), leg='fk', **LIE())

# --- push press: dip with an upright trunk, drive with the legs, and the arms finish
RACK = dict(bar=(.042, .002), el=(.105, -.97, .22), sh=(.004, -.013, .012))      # forearms upright from the front, elbows just ahead of the bar
DOWN = {**RACK, 'drop': .085, 'lean': 2}
DRIVE = dict(bar=(.15, .058), el=(.13, -.84, .53), drop=.004, lean=-2, nod=-16)
TOP = dict(bar=(.66, -.02), el=(.5, -.6, .6), sh=(-.004, .03, 0), lean=1)
HALF = dict(bar=(.32, .065), el=(.13, -.8, .58), nod=-16)
CATCH = {**RACK, 'drop': .045, 'lean': 2, 'nod': -10}
steps = [(0, RACK), (.08, RACK), (.22, DOWN), (.245, DOWN), (.34, DRIVE), (.47, TOP), (.63, TOP), (.73, HALF), (.83, CATCH), (.93, RACK)]
def smooth(steps, base, n=96):
    """Keys close together along a curve through (time, key) that stands still where two keys are the same."""
    names = {q for _, k in steps for q in k}; T = np.array([t for t, _ in steps] + [1.]); out = {}
    for q in names:
        rest = base.get(q, {'sh': (0, 0, 0)}.get(q, 0)); v = np.array([np.atleast_1d(k.get(q, rest)) for _, k in steps + steps[:1]], float); d = np.diff(v, axis=0) / np.diff(T)[:, None]
        a, b = np.roll(d, 1, 0), d; m = np.where(a * b > 0, 2 * a * b / np.where(a * b > 0, a + b, 1), 0); m = np.concatenate([m, m[:1]])
        t = np.arange(n) / n; j = np.searchsorted(T, t, 'right') - 1; h = (T[j + 1] - T[j])[:, None]; x = (t - T[j])[:, None] / h
        out[q] = (2 * x ** 3 - 3 * x ** 2 + 1) * v[j] + (x ** 3 - 2 * x ** 2 + x) * h * m[j] + (-2 * x ** 3 + 3 * x ** 2) * v[j + 1] + (x ** 3 - x ** 2) * h * m[j + 1]
    return [{q: tuple(c[i]) if c.shape[1] > 1 else float(c[i, 0]) for q, c in out.items()} for i in range(n)]
STANCE = {'fw': .085, 'fo': 10, 'drop': .004, 'lean': 0, 'th': (-1, 0, 0), 'gw': .152, 'nod': 0}
ex('Push Press', 'fd tr.8 q.8 g.6 sd.7 co.4', smooth(steps, STANCE), 3.8, [i / 96 for i in range(96)], STANCE,
   id='forge-push-press', flow=True, prop='bar', arm='bar', barf='front2', rig='overhead', load=.2, camera=(1, .2, .7))

# --- plank on the forearms with a plate
L_ = 1.38
def elbows_on(th, up=.235, rad=.042): return np.degrees(np.arcsin((rad + up * np.cos(np.radians(th)) - .205) / L_))
def ep(th, **kw):
    a_ = elbows_on(th); c, s = np.cos(np.radians(th)), np.sin(np.radians(th))
    return dict(lean=90 - a_, ap=a_ - 24, u=(.02, -c, s), el=(0, -s, -c), eb=90 - th, **kw)
ex('Weighted Plank', 'co ob.6 g.5 fd.3 q.3', [ep(0), ep(1, bend=.6)], 4.4, HOLD, {'kb': 3, 'ha': 2.5, 'nod': -8, 'tw': 180, 'pin': (0, .056, 0)},
   id='forge-weighted-plank', root='pin', at='elbows', leg='fk', gear=lambda g: (g.mat(-1.7, .45), plate_on_back(g, .722)), camera=(1, .42, .4))

# --- palm against palm in front of the chest, the elbows out, the fingers forward and up
PALMS = dict(u=(.249, -.781, .573), el=(.262, .631, -.730), eb=110.7, tw=52.4, wr=-71.6)      # solved for palms that are parallel and meet, thumbs up
ex('Isometric Chest Squeezes', 'ch sd.5 tr.5 fd.4', [dict(PALMS), dict(PALMS, bend=-.8)], 4.0, HOLD, {'fw': .09, 'fo': 10, 'drop': .004, 'lean': 0},
   id='forge-kinetic-isometric-chest-squeezes', rig='palm-flat', camera=(.55, .18, 1), touch=True)
