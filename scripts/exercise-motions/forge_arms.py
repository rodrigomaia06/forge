"""Forge's arm exercises that the library has no clip for, and the dip belt with its plate.

The dip belt helper (dip_belt) is self-contained: copy its section to use it elsewhere.
"""
# --- dip belt: a belt round the hips, a chain from its front and a plate that hangs straight down
import hashlib
import numpy as np
from body import V
from flow import skin_part
from rig import ROOT
from shapes import Mesh, plate, torus, tube

def dip_belt(g, drop=.49, ahead=0, d=.32):
    """drop: from the belt's rings to the middle of the plate. d: diameter of the plate. ahead: how far the plate is held forward of its plumb line.
    The belt turns with the pelvis. Chain and plate hang straight down, and swing forward only as far as the thighs push them.
    The chain runs in front of the plate's front face, down to a ring whose pin goes through the hole."""
    def save(m):
        v, _, i, _, _ = m.merged(); name = 'set-' + hashlib.sha256(v.astype('<f4').tobytes() + i.astype('<u2').tobytes()).hexdigest()[:12]; folder = ROOT / 'data/equipment'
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
    belt, chain, at = g.b.__dict__.setdefault('dip_belt', {}).setdefault((drop, ahead, d), make())
    def hang(i):
        anchor = g.at('hips', i) + g.M[i][0][:, :3] @ at; q = skin_part(g.b, ('pelvis', 'thigh'), 2).pose(g.M[i]) - anchor; x, y, z = q.T; ax = .085 * g.S
        disc = (x ** 2 + (y + drop) ** 2 < (d / 2) ** 2)                                                              # what is behind the plate
        links = (y < -.08) & (y > -drop) & (np.abs(np.abs(x) - ax * (1 + .95 * y / drop)) < .022)                     # and behind the two chains
        a = max([np.arctan2(ahead, drop)] + [np.arctan2(z[m] - back, -y[m]).max() for m, back in ((disc, zp - thick / 2), (links, -.019)) if m.any()]); c, s = np.cos(a), np.sin(a)
        return np.array([[1, 0, 0], [0, c, s], [0, -s, c]]), anchor
    g.carry(belt, lambda i: (g.M[i][0][:, :3], g.at('hips', i)))
    g.carry(chain, hang)


# --- the exercises
from lib import *
from gym import Piece

SW = dict(fw=.075, fo=9, drop=.004, lean=2)
SIDE = lambda k: -1 if k == 'L' else 1
def curls(u0=(.10, -1, .02), u1=(.10, -1, .14), e0=(.05, 0, -1), e1=(-.08, 0, -1), eb=(9, 130), tw=(0, 4)): return [dict(u=u0, el=e0, eb=eb[0], tw=tw[0]), dict(u=u1, el=e1, eb=eb[1], tw=tw[1])]

# alternating: one arm goes while the other hangs, the palm turns up on the way
a, b = curls(tw=(80, 2), eb=(9, 132))
ex('Alternating Dumbbell Curl', 'bi fa.5', [a, {**{n + 'L': v for n, v in b.items()}, **{n + 'R': v for n, v in a.items()}}, {**{n + 'R': v for n, v in b.items()}, **{n + 'L': v for n, v in a.items()}}],
   5.2, ALT, SW, rig='grip', prop='dumbbell', held='LR', id='forge-alternating-dumbbell-curl')

# sitting on the end of a bench, forearms on the thighs, palms down: only the wrists move
def bench_seat(g): return g.rest_on()      # sets/s_machines.py puts the finished bench under a gear of this name
ex('Barbell Reverse Wrist Curl', 'fa', [dict(wr=30), dict(wr=-38)], 2.8, REP,
   dict(hip=(0, .50, -.34), lean=29, bend=6, fw=.10, fo=6, fz=.10, kn=(.2, .5, 1), u=(-.06, -1, .22), el=(.0, .0, -1), eb=76, nod=16, tw=176),
   prop='bar-empty', root='fix', gear=bench_seat, rig='grip', camera=(1, .24, .7), id='forge-barbell-reverse-wrist-curl')

ex('EZ-Bar Reverse Curl', 'fa bi.7', curls((.03, -1, .02), (.03, -1, .13), (.02, 0, -1), (.02, 0, -1), eb=(9, 120), tw=(164, 164)), 3.2, REP, SW,
   rig='grip', prop='ez', id='forge-ez-bar-reverse-curl')

def preacher(g): pass      # sets/s_machines.py swaps a gear of this name for the finished preacher bench and seats the body on it
ex('Barbell Preacher Curl', 'bi fa.5', [dict(eb=14), dict(eb=120)], 3.4, REP,
   dict(hip=(0, .56, -.34), lean=20, fw=.14, fo=18, fz=.10, kn=(.45, .4, 1), nod=8, u=(.0, -.80, .72), el=(0, -.7, -.8), tw=2),
   rig='grip', prop='bar-light', root='fix', gear=preacher, camera=(1, .26, .6), id='forge-preacher-curl-barbell')

# one hand, facing a low pulley; the other hand rests on the hip
def low_one(g): p = g.tower(.78, .18, x=-.21, back=1); g.cable(p, g.d_handle('L', p))
ex('Single-Arm Cable Curl', 'bi fa.5', [dict(uL=(.06, -1, .04), elL=(.02, 0, -1), ebL=16, twL=12), dict(uL=(.06, -1, .13), elL=(-.05, 0, -1), ebL=128, twL=0)], 3.2, REP,
   {**SW, 'uR': (.804, -.516, -.297), 'elR': (1, 0, -.5), 'ebR': 121, 'twR': 40}, rig='grip', gear=low_one, camera=(-.8, .22, 1), id='forge-single-arm-cable-curl')

# lying on a flat bench, head towards a low pulley: the upper arms stay, the elbows fold the bar to behind the head
def skull_cable(g):
    g.bench(False); s = g.at('shoulderL'); p = g.tower(s[2] - .72, .30); g.bar(.07); g.cable(p, lambda i: g.mid(i))
ex('Cable Skull Crusher', 'tr', [dict(eb=8), dict(eb=106)], 3.4, (.05, .47, .52, .93), {**lying(0), 'nod': -10, 'u': (.0, .24, 1), 'el': (.10, -1, .1), 'tw': 172},
   **LIE(0), gear=skull_cable, rig='grip', id='forge-cable-skull-crusher')

# a band anchored high in front: the arms stay long and sweep from overhead height down to the thighs
def high_band(g):
    z, y = 1.05, 2.05 * g.S; g.beam([0, 0, z + .04], [0, y + .06, z + .04], .08); g.box([0, .02, z], [.6, .04, .4]); g.tube([-.05, y, z], [.05, y, z], .02, 0x1F2328)
    for s, k in ((-1, 'L'), (1, 'R')): a = V(s * .03, y, z); g.stretch(a, g.d_handle(k, a), .022)      # two straps go round the hand, the band is clipped behind them
ex('Band Straight-Arm Pulldown', 'la tr.4', [dict(u=(.04, .42, 1), el=(1, -.4, 0), sh=(0, .012, 0)), dict(u=(.09, -1, .20), el=(.5, 0, -1), sh=(0, -.02, 0))], 3.2, REP,
   dict(fw=.085, fo=10, drop=.020, lean=20, eb=12, tw=150), rig='grip', gear=high_band, camera=(1, .22, .6), id='forge-band-straight-arm-pulldown')

# kneeling with the back to a high pulley, upper arms (and the forehead) on a bench that stands across
def across_bench(g):
    g.mat(g.at('ankleL')[2] - .12, g.at('kneeL')[2] + .14)
    e = (g.at('elbowL') + g.at('elbowR')) / 2; s = (g.at('shoulderL') + g.at('shoulderR')) / 2
    P = Piece('bench-0', turn=90); pad = P.spot('back|^pad', 'uphol'); top = P.face(pad, V(0, 1, 0))[0]; z = e[2] * .80 + s[2] * .20
    g.place(P.put((-top[0], 0, z - top[2])))
    p = g.tower(g.at('kneeL')[2] - .90, 2.02); g.bar(.08); g.cable(p, lambda i: g.mid(i))
ex('Kneeling Cable Triceps Extension', 'tr', [dict(eb=112), dict(eb=18)], 3.4, REP,
   dict(hf=68, kb=82, ha=4, ap=84, pin=(0, .056, 0), lean=80, bend=6, fw=.10, nod=-16, u=(.04, -.25, 1), el=(.05, -1, -.3), tw=176),
   root='pin', at='knees', leg='fk', gear=across_bench, rig='grip', camera=(1, .22, .45), id='forge-kinetic-kneeling-cable-triceps-extension')

# the lat pulldown machine, palms towards the face, hands at shoulder width
def pulldown():
    P = Piece('lat-pulldown', turn=180); seat = P.spot('^seat pad', 'uphol'); ends = P.spots('^lat bar', 'grips')
    hs = [dict(q, mid=V(-s * .19, 1.822, .472), axes=np.eye(3)) for s, q in zip((-1, 1), ends)]
    way = lambda sw, p: float(np.clip(sw + (1 - p['S']) / .06 * .10, 0, 1))
    sit = [(('pelvis', 'thigh'), lambda sw, p: (*P.face(seat, V(0, 1, 0)), P.group(seat['group'])[:, :3] @ seat['axes'][0], P.group(seat['group'])[:, :3] @ seat['axes'][1], *seat['half'][:2])),
           ('hips', lambda sw, p: V(0, 0, -.52), (0, 0, 1))]
    hold = lambda k, sw, p: P.grab(hs[0 if k == 'L' else -1], V(SIDE(k), 0, 0), 0., pull=way(sw, p))
    gear = lambda g: g.place(P, pull=lambda i: way(g.W[i]['p']['swR'], g.W[i]['p']))
    ex('Reverse-Grip Lat Pulldown', 'la bi.8 ub.7 fa.4', [dict(sw=.15, lean=-5, sh=(0, .012, 0), el=(.25, -1, .5)), dict(sw=.95, lean=-18, sh=(0, -.022, -.008), el=(.3, -1, -.15))], 3.4, REP,
       dict(hip=(0, .62, -.52), fw=.13, fo=12, fz=-.10, kn=(.25, .4, 1), nod=-4), rig='grip', arm='on', hold=hold, root='sit', sit=sit, gear=gear, camera=(1, .20, .8), id='forge-reverse-grip-lat-pulldown')
pulldown()

# --- on the pull-up bar with a plate on a dip belt
def rack(g, w=.78):
    y, z = g.bars[0][1:]; g.tube([-w, y, z], [w, y, z], .0155)
    for s in (-1, 1): g.beam([s * w, 0, z], [s * w, y + .06, z], .07); g.box([s * w, .025, z], [.08, .05, 1.0])
def belted(g): rack(g); dip_belt(g)
LOW, UPP = dict(bar=(.595, .07), nod=-10, lean=-2, sh=(0, .012, 0)), dict(bar=(.045, .190), lean=-15, sh=(0, -.030, -.010), nod=-14)
def hanging(name, m, keys, seconds, times, gw, th, el, id, base={}, **kw):
    ex(name, m, keys, seconds, times, {**dict(hf=-4, kb=34, ha=2, ap=30), 'pin': (0, 2.30, 0), 'gw': gw, 'th': th, 'el': el, **base},
       **{'arm': 'bar', 'barf': 'sh', 'root': 'pin', 'at': 'hands', 'leg': 'fk', 'rig': 'grip', 'gear': belted, 'camera': (.8, .10, 1), 'id': id, **kw})
PULL = (.05, .44, .50, .93)
hanging('Weighted Chin-Up', 'la bi.9 ub.7 fa.5', [LOW, {**UPP, 'bar': (.045, .196)}], 3.6, PULL, .105, (1, 0, 0), (.12, -1, .7), 'forge-weighted-chin-up')
hanging('Weighted Wide Pronated Pull-Up', 'la bi.6 ub.9 fa.5', [{**LOW, 'bar': (.535, .08)}, {**UPP, 'bar': (.075, .185)}], 3.6, PULL, .235, (-1, 0, 0), (1, -.5, -.25), 'forge-weighted-wide-pronated-pull-up')
hanging('Weighted Dead Hang', 'fa tp.6', [dict(bar=(.97, -.035), sh=(0, .014, 0), lean=-1), dict(bar=(.97, -.035), sh=(0, .014, 0), lean=1)], 4.0, HOLD,
        .165, (-1, 0, 0), (1, -.7, -.1), 'forge-weighted-dead-hang', base=dict(hf=0, kb=8), barf='c')      # the hands measured from the chest, so the arms can be straight

# --- corrected clips of the library
# pull-up with the belt: the plain overhand grip, a little wider than the shoulders
hanging('Weighted Pull-Up', 'la bi.7 ub.8 fa.5', [{**LOW, 'bar': (.575, .07)}, {**UPP, 'bar': (.045, .212)}], 3.4, PULL, .165, (-1, 0, 0), (1, -.7, -.1), 'forge-weighted-pull-up')

# open book on the left side: the top arm goes over the ceiling and the chest turns with it until the hand is near the floor behind.
# The arm is given in the axes of the room (out to the feet, up, forward), and the elbow pole stays on the long axis of the body,
# which the arm turns around, so the upper arm never flips.
def book(deg, twist, look): a = np.radians(deg); return dict(twist=twist, uR=(.06, float(np.sin(a)), float(np.cos(a))), look=look)
ex('Open Book Stretch', 'lb co.7 ob', [book(-28, 0, 0), book(80, 32, 16), book(188, 64, 30), book(188, 64, 30), book(80, 32, 16)], 6.4, [0, .20, .40, .60, .80],
   {'pside': 90, 'hf': 84, 'kb': 88, 'ha': 0, 'haR': 1, 'uL': (0, .0, 1), 'shL': (-.045, 0, 0), 'elL': (1, 0, 0), 'ebL': 8, 'twL': 90, 'elR': (1, 0, 0), 'ebR': 8, 'twR': 90, 'floor': .030},
   id='forge-open-book-stretch', root='rest', on=('pelvis', 'upperL', 'chest'), leg='fk', arm='fk', af='w', flow=True, rig='palm', gear=lambda g: (g.box([.10, .006, -.05], [2.0, .012, 1.75], 0x3F5870, .005), 0), camera=(.35, .5, 1))

# hike: the library's walk with a pack and two poles, the poles planted further out so that they pass beside the legs
def _mix(a, b, t): return a + (b - a) * t
def _soft(t): return t * t * (3 - 2 * t)
def _track(p, pts):
    p = p % 1; n = len(pts); T = [t for t, _ in pts]; j = max([q for q in range(n) if T[q] <= p + 1e-9] or [-1]); a = pts[j]; b = pts[(j + 1) % n]
    ta = a[0] - (1 if j == -1 else 0); tb = b[0] + (1 if j == n - 1 else 0); return _mix(a[1], b[1], _soft((p - ta) / (tb - ta)))
def _foot(p, L=.30, B=.32, duty=.62, lift=.085, kick=.02, heel=42, toe=-16):
    p = p % 1
    if p < duty: s = p / duty; z = _mix(L, -B, s); y = 0; f = _track(p, [(0, toe), (duty * .22, 0), (duty * .55, 0), (duty, heel)])
    else: s = (p - duty) / (1 - duty); z = _mix(-B, L, _soft(s)) - kick * np.sin(np.pi * s) * (1 - s); y = lift * np.sin(np.pi * s ** .86) ** 1.5; f = _mix(heel, toe, _soft(s)) + 20 * np.sin(np.pi * s) ** 2
    return dict(fz=z, fy=y, fp=f)
def _hike(p):
    cos = lambda x: float(np.cos(2 * np.pi * x)); sin = lambda x: float(np.sin(2 * np.pi * x))
    side = lambda q, k: {n + k: v for n, v in {**_foot(q), 'u': (.29, -1, float(np.tan(np.radians(14 + 20 * cos(q + .5))))), 'eb': 72 + 14 * cos(q + .5)}.items()}
    return {**side(p, 'L'), **side(p + .5, 'R'), 'drop': .016 + .008 * cos(2 * (p - .31)), 'lean': 8, 'twist': 5 * cos(p), 'pturn': -3 * cos(p), 'pside': 1.6 * sin(p + .1), 'hip': (0, 0, 0)}
def _pack(g):
    c = lambda f, d: (lambda i: g.bone('chest', g.b.p['waist'] + V(0, f, d - .012), i)); g.move(1, .30, .17, 0x46617F, c(-.02, -.20), c(.42, -.20)); g.move(1, .24, .10, 0x3A516B, c(.02, -.30), c(.24, -.30))
    g.move(0, .13, .13, 0xC2553F, lambda i: c(.46, -.19)(i) + g.M[i][1][:, :3] @ X * -.15, lambda i: c(.46, -.19)(i) + g.M[i][1][:, :3] @ X * .15)
    for k, q in (('L', .5), ('R', 0.)):
        def tip(i, k=k, q=q): p = (i / g.n + q) % 1; z = _mix(.16, -.62, p / .55) if p < .55 else _mix(-.62, .16, _soft((p - .55) / .45)); y = 0 if p < .55 else .10 * np.sin(np.pi * (p - .55) / .45); return V(g.grip(k, i)[0] * POLE_OUT, y + .01, z * g.S)
        up = lambda i, k=k, t=tip: g.grip(k, i) + unit(g.grip(k, i) - t(i)) * .07; g.rod(tip, up, .009, 0xC2553F); g.rod(lambda i, k=k: g.grip(k, i), up, .016, 0x2B2F36)
POLE_OUT = 2.1
ex('Hiking', 'q.8 g.8 h.7 ca.9 tr.3', [_hike(j / 16) for j in range(16)], 1.24, None, dict(fw=.038, fo=5, kn=(.10, .15, 1), el=(.35, 0, -1), tw=88),
   id='forge-hiking', flow=True, root='high', fast=95, camera=(1, .16, .7), rig='grip', gear=_pack)
