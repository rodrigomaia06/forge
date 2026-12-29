"""Forge: the full clean, its power and hang versions, the clean pull, the hang power snatch, one-handed kettlebell lifts, loaded carries, the rope climb and rope jumping.

The lifts are written in seconds, so that the explosive part and the pauses can be read off the numbers.
The bell of a one-handed lift turns about its handle: `sw` of a key is that angle in degrees, 0 while it hangs in
line with the forearm, FLIP when it lies on the back of the forearm.
"""
import os
import numpy as np
from lib import *
from body import ease, pitch
from gear import DARK, WOOD
from rig import ROOT
import shapes

CAM = (1, .20, .62)
def heel(fp):
    """How far forward the ankle goes when the heel (+) or the toes (-) come up, so that the sole does not slide on the floor."""
    return .085 * float(np.sin(np.radians(fp)))

def lift(id, name, m, steps, sec, base, **kw):
    """steps: (second, key pose) through which the movement flows; sec: length of the loop."""
    ex(name, m, [{**k, 'fz': heel(k.get('fp', 0))} for _, k in steps], sec, [t / sec for t, _ in steps], base, id='forge-' + id, flow=True, **{'camera': CAM, **kw})


# --- barbell: clean and clean pull. The bar starts with its plates on the floor
OL = dict(arm='bar', barf='sh', rig='grip', load=.4, fast=170, prop='bar', stiff=True)
CB = dict(fw=.095, fo=17, kn=(.28, 0, 1), th=(-1, 0, 0), gw=.175, el=(1, 0, -.3))
FULL = 'tp q.95 g.95 h.8 ub.5 fd.4 lb.6 ca.4 co.4'
# the pull: the bar stays a finger's width in front of the leg, the shoulders over it or just ahead of it up to the thigh
FLOOR = dict(drop=.225, lean=57, bar=(-.70, -.02), nod=-12, hip=(0, 0, 0))
SHIN = dict(drop=.136, lean=62, bar=(-.70, .008), nod=-10, hip=(0, 0, -.02))
KNEE = dict(drop=.070, lean=62, bar=(-.70, -.030), nod=-9, hip=(0, 0, -.015))
ABOVE = dict(drop=.040, lean=54, bar=(-.70, -.055), nod=-7, hip=(0, 0, -.007))
THIGH = dict(drop=.030, lean=37, bar=(-.70, .010), nod=-4, hip=(0, 0, -.007))
POWER = dict(drop=.046, lean=9, bar=(-.68, .212))
EXTEND = dict(drop=-.052, lean=1, fp=28, bar=(-.58, .185), el=(1, .1, -.3), sh=(0, .055, 0))
HIGH = dict(drop=.02, lean=0, fp=10, bar=(-.24, .20), el=(1, .75, -.1), sh=(0, .05, 0))
UNDER = dict(drop=.16, lean=6, bar=(-.05, .20), el=(1, -.7, -.1))
TURN = dict(bar=(.0, .14), el=(.4, -1, .4), sh=(0, .025, .02))      # the elbows go round under the bar
def rack(drop=.004, lean=-1): return dict(drop=drop, lean=lean, bar=(.035, .092), el=(.24, -.12, 1), kn=(.45, 0, 1), sh=(0, .03, .03))
DOWN = dict(drop=.03, lean=6, bar=(-.30, .20), el=(1, .3, -.2))
ROUND = dict(drop=.012, lean=2, bar=(-.10, .20), el=(1, -.7, -.1))
TALL = dict(drop=.004, lean=1, bar=(-.70, .20))
LOW = dict(drop=.202, lean=58.5, bar=(-.70, -.005), nod=-11.5, hip=(0, 0, -.005))      # just off the floor: the bar leaves it and lands on it slowly and never sinks in
FROM_FLOOR = {**OL, 'fit': {0: ('hands', .226), 1: ('hands', .226), 2: ('hands', .262), -1: ('hands', .262)}}
UP = [(0, FLOOR), (.32, FLOOR), (.55, LOW), (.90, SHIN), (1.12, KNEE), (1.28, ABOVE), (1.45, THIGH), (1.63, POWER)]
lift('clean', 'Clean', FULL, [*UP, (1.80, EXTEND), (1.97, HIGH), (2.10, UNDER), (2.20, {**TURN, 'drop': .235, 'lean': 11}),
    (2.34, rack(.285, 15)), (2.52, rack(.318, 18)), (2.80, rack(.312, 18)), (3.45, rack(.12, 9)), (3.95, rack()), (4.65, rack()),
    (4.83, {**TURN, 'drop': .008, 'lean': 0}), (4.97, ROUND), (5.17, DOWN), (5.45, TALL), (5.78, THIGH), (5.95, ABOVE), (6.12, KNEE), (6.36, SHIN), (6.68, LOW)], 6.9, CB, **FROM_FLOOR)

# the power versions are caught above parallel; the hang versions start standing and go down to just above the knee
HANG = dict(drop=.040, lean=47, bar=(-.70, -.025), nod=-7, hip=(0, 0, -.007))
def lowered(t): return [(t, {**TURN, 'drop': .008, 'lean': 0}), (t + .14, ROUND), (t + .34, DOWN), (t + .62, TALL)]
POWERED = [(1.80, EXTEND), (1.97, HIGH), (2.09, {**UNDER, 'drop': .045, 'lean': 2}), (2.19, {**TURN, 'drop': .070, 'lean': 5}), (2.32, rack(.095, 8)), (2.55, rack(.100, 8)), (3.05, rack()), (3.75, rack()), *lowered(3.93)]
FROM_HANG = [(0, TALL), (.35, TALL), (.80, THIGH), (1.06, HANG), (1.28, HANG), (1.47, THIGH), (1.63, POWER)]
lift('power-clean', 'Power Clean', FULL, [*UP, *POWERED, (4.88, THIGH), (5.05, ABOVE), (5.22, KNEE), (5.46, SHIN), (5.78, LOW)], 6.0, CB, **FROM_FLOOR)
lift('hang-power-clean', 'Hang Power Clean', FULL, [*FROM_HANG, *POWERED], 4.8, CB, **OL)
lift('hang-clean', 'Hang Clean', FULL, [*FROM_HANG, (1.80, EXTEND), (1.97, HIGH), (2.10, UNDER), (2.20, {**TURN, 'drop': .235, 'lean': 11}),
    (2.34, rack(.285, 15)), (2.52, rack(.318, 18)), (2.80, rack(.312, 18)), (3.45, rack(.12, 9)), (3.95, rack()), (4.55, rack()), *lowered(4.73)], 5.6, CB, **OL)

SHRUG = dict(drop=-.058, lean=1, fp=30, bar=(-.64, .205), el=(1, 0, -.4), sh=(0, .065, 0))
lift('clean-pull', 'Clean Pull', 'tp g.95 q.9 h.8 lb.6 ub.5 ca.5 fa.4', [*UP, (1.82, SHRUG), (2.05, SHRUG),
    (2.40, TALL), (2.70, TALL), (3.03, THIGH), (3.20, ABOVE), (3.40, KNEE), (3.66, SHIN), (4.05, LOW)], 4.3, CB, **FROM_FLOOR)

# --- hang power snatch: from above the knee, caught overhead with the thighs above parallel
SN = {**CB, 'gw': .285, 'fw': .090, 'fo': 14, 'kn': (.3, 0, 1)}
S_TALL = dict(drop=.004, lean=0, bar=(-.60, .222))
S_HANG = dict(drop=.050, lean=48, bar=(-.60, -.02), nod=-9)
S_POWER = dict(drop=.045, lean=9, bar=(-.56, .175))
S_EXTEND = dict(drop=-.052, lean=1, fp=28, bar=(-.48, .19), el=(1, .3, -.3), sh=(0, .055, 0))
S_HIGH = dict(drop=-.004, lean=-1, fp=12, bar=(-.10, .23), el=(1, .8, -.1), sh=(0, .05, 0))
S_TURN = dict(drop=.035, lean=1, bar=(.26, .225), el=(1, 0, .2), sh=(0, .04, 0))      # past the face
S_DOWN = dict(drop=.02, lean=3, bar=(-.05, .24), el=(.9, -.1, -.4))
def soh(d=.004, lean=1): return dict(drop=d, lean=lean, bar=(.55, -.01), el=(1, -.2, .3), sh=(0, .035, 0))
lift('hang-power-snatch', 'Hang Power Snatch', 'tp g.95 q.8 h.8 fd.7 sd.6 ub.7 ca.4 lb.6 co.4', [
    (0, S_TALL), (.30, S_TALL), (1.10, S_HANG), (1.35, S_HANG), (1.62, S_POWER), (1.80, S_EXTEND), (1.97, S_HIGH), (2.12, S_TURN),
    (2.36, soh(.085, 8)), (2.58, soh(.085, 8)), (3.05, soh()), (3.70, soh()), (4.02, S_TURN), (4.28, S_DOWN), (4.65, S_TALL)], 5.0, SN, **OL, touch=True)


# --- one kettlebell, in the right hand
FLIP = 119
def bell(k='L'):
    """The bell turns about its handle, round the back of the hand and never through it."""
    def at(g, i):
        a = np.radians(np.clip(g.W[i]['p']['sw' + k], -60, FLIP)); R = g.M[i][g.J.index('grip' + k)][:, :3]
        out = V(0, np.cos(a), -np.sin(a)); return R @ np.stack([X, -out, np.cross(X, -out)], 1), g.grip(k, i)
    return lambda g: g.carry('gym-held-kettlebell', lambda i: at(g, i))
def one(keys): return [(t, {(n + 'L' if n in ('h', 'el', 'th', 'sh', 'sw') else n): v for n, v in k.items()}) for t, k in keys]
KB = dict(fw=.152, fo=22, kn=(.48, 0, 1), th=(-1, 0, 0), el=(.8, -.4, -.4), elR=(.4, 0, -1), ebR=16, twR=80, uR=(.40, -1, .05))
ONE = dict(arm='fk', armL='ik', rig='grip', load=.12, root='bal', camera=(-.75, .20, 1), gear=bell())
HIKE = dict(drop=.070, lean=64, h=(-.248, -.50, -.34), el=(1, 0, -.3), nod=-16, uR=(.45, -.8, -.55))
RISE = dict(drop=.016, lean=14, h=(-.185, -.60, .12), el=(1, 0, -.6), uR=(.40, -1, -.1))
PULL = dict(drop=.002, lean=-3, h=(-.09, -.42, .18), el=(.6, .1, -1), th=(-.9, 0, -.3), sw=-38)
CLOSE = dict(h=(-.06, -.28, .17), el=(.7, .2, -1), th=(-.85, .1, -.3), sw=-42)
ROLL = dict(h=(-.01, -.11, .21), el=(.45, -.9, -.3), th=(-.2, 1, -.5), sw=58)      # the hand goes round the bell
K_RACK = dict(h=(.025, .03, .203), el=(.30, -1, .3), th=(-.7, .1, -.7), sw=FLIP)
KBM = 'g h.9 lb.6 fd.6 fa.6 q.5 tp.5 co.6'
lift('kettlebell-clean', 'Kettlebell Clean', KBM, one([
    (0, HIKE), (.36, RISE), (.54, PULL), (.65, {**CLOSE, 'drop': .002, 'lean': -3}), (.77, {**ROLL, 'drop': .008, 'lean': -1}),
    (.91, {**K_RACK, 'drop': .022}), (1.10, {**K_RACK, 'drop': .006}), (1.65, {**K_RACK, 'drop': .004}),
    (1.83, {**ROLL, 'drop': .008}), (1.97, {**CLOSE, 'lean': 1, 'drop': .008, 'h': (-.05, -.28, .205)}), (2.11, {**PULL, 'lean': 5, 'drop': .012, 'sw': -30, 'h': (-.09, -.42, .215)}), (2.33, {**RISE, 'lean': 22, 'drop': .024})]), 2.75, KB, **ONE)

LOCK = dict(drop=.004, lean=0, h=(.0, .63, .0), el=(1, -.4, .3), th=(-.9, 0, -.45), sh=(0, .03, 0), sw=FLIP)
S_PULL = dict(h=(-.04, -.06, .23), el=(1, .25, -.8), th=(-.95, .15, -.2), sw=-34)
PUNCH = dict(h=(.02, .30, .21), el=(1, -.4, .1), th=(-.45, .8, -.45), sw=62)
lift('kettlebell-snatch', 'Kettlebell Snatch', KBM.replace('fd.6', 'fd.7 sd.6'), one([
    (0, HIKE), (.36, RISE), (.54, PULL), (.70, {**S_PULL, 'drop': -.004, 'lean': -3}), (.84, {**PUNCH, 'drop': .004, 'lean': -1}), (1.0, {**LOCK, 'drop': .014}), (1.2, LOCK), (1.75, LOCK),
    (1.98, {**PUNCH, 'drop': .006}), (2.18, {**S_PULL, 'drop': .008, 'h': (-.03, -.05, .26), 'el': (.8, -.4, -.6)}), (2.40, {**PULL, 'lean': 3, 'drop': .012, 'sw': -30}), (2.62, {**RISE, 'lean': 22, 'drop': .024})]), 3.05, KB, **ONE)


# --- carries: the ground moves back under the body at a steady speed
def track(p, points):
    """Smooth value through (phase, value) points round the cycle."""
    P = [(points[-1][0] - 1, points[-1][1]), *points, (points[0][0] + 1, points[0][1])]
    return next(x + (y - x) * float(ease((p - t) / (u - t))) for (t, x), (u, y) in zip(P, P[1:]) if t <= p <= u)
def foot(p, front=.25, back=.215, duty=.64, lift=.065):
    """One foot: from `front` to `back` on the ground at a steady speed, then through the air to the front."""
    p = p % 1
    if p < duty: s = p / duty; f = track(p, [(0, -14), (.12, 0), (.40, 0), (duty, 32)]); return dict(fz=front - (front + back) * s + heel(f), fy=0, fp=f)
    s = (p - duty) / (1 - duty); q = s * s * (3 - 2 * s); f = 32 - 46 * q + 14 * np.sin(np.pi * s) ** 2; return dict(fz=(front + back) * q - back + heel(f), fy=lift * np.sin(np.pi * s ** .86) ** 1.5, fp=f)
def walk(p, lean=2, twist=3, swing=12, **stride):
    """The body at one moment of the walk; the left side is half a step cycle behind the right one."""
    c = np.cos(2 * np.pi * p); s = np.sin(2 * np.pi * (p + .1)); out = {n + 'L': v for n, v in foot(p, **stride).items()} | {n + 'R': v for n, v in foot(p + .5, **stride).items()}
    for k, d in (('L', -1), ('R', 1)): out['u' + k] = (.20, -1, .035 + d * np.tan(np.radians(swing)) * c); out['eb' + k] = 18 + d * 5 * c
    return {**out, 'drop': .013 + .006 * np.cos(4 * np.pi * (p - .07)), 'lean': lean, 'twist': twist * c, 'pturn': -.6 * twist * c, 'pside': 1.6 * s}
def carry(id, name, m, arms, sec=1.24, base={}, step={}, rig='grip', **kw):
    """arms(phase): what the loaded arms do; everything else is the walk."""
    ex(name, m, [{**walk(j / 16, **step), **arms(j / 16)} for j in range(16)], sec, None, {'fw': .040, 'fo': 6, 'kn': (.10, .15, 1), 'el': (.35, 0, -1), 'tw': 80, **base}, id='forge-' + id, flow=True, root='high', rig=rig, camera=(-.75, .18, 1), **kw)
CM = 'fa tp.9 co.8 ob.8 g.6 q.4 sd.4'
carry('overhead-carry-dumbbell', 'Dumbbell Overhead Carry', CM, lambda p: dict(hL=(.0, .63, -.01), elL=(1, -.4, .3), thL=(-1, 0, -.15), shL=(0, .035, 0)), step=dict(lean=1), prop='dumbbell', held='L', arm='fk', armL='ik')
carry('front-rack-carry-kettlebell', 'Kettlebell Front Rack Carry', CM.replace('sd.4', 'fd.5 bi.3'), lambda p: dict(h=(.05, .03, .195), el=(.30, -1, .35), th=(-.7, .1, -.7)), step=dict(lean=0), prop='kettlebell-rack', held='LR', arm='ik')


def sandbag(m, w=.29, d=.208, h=.46):
    """A filled canvas bag, standing: oval, fuller below, with a sewn-in rim at both ends and webbing round it."""
    def side(y, a, more=0.):      # outline at the height y, seen from above
        q = 2 * abs(y) / h; r = (1 - q ** 5) ** .32 * (1 - .10 * y / h); e = .72; c, s_ = np.cos(a), np.sin(a)
        return np.stack([np.sign(c) * abs(c) ** e * (w / 2 * r + more), np.full_like(a, y), np.sign(s_) * abs(s_) ** e * (d / 2 * r + more)], 1)
    def wall(ys, more, color, n=48):
        a = np.linspace(0, 2 * np.pi, n + 1); P = np.array([side(y, a, x) for y, x in zip(ys, more)]); du, dv = np.gradient(P, axis=1), np.gradient(P, axis=0); du[:, [0, -1]] = (P[:, 1] - P[:, -2])[:, None] / 2
        N = np.cross(dv, du); N /= np.maximum(np.linalg.norm(N, axis=2), 1e-9)[..., None]; N[np.abs(N).sum(2) < .5] = [0, np.sign(ys[-1] + ys[0]) or 1, 0]; i = np.array([x * (n + 1) + y for x in range(len(ys) - 1) for y in range(n)]); s_ = n + 1
        m.add(P.reshape(-1, 3), N.reshape(-1, 3), np.concatenate([np.stack([i, i + s_, i + 1], 1), np.stack([i + 1, i + s_, i + s_ + 1], 1)]), color)
    ys = np.sin(np.linspace(-np.pi / 2, np.pi / 2, 33)) * h / 2; wall(ys[:17], np.zeros(17), 0x46617F); wall(ys[16:], np.zeros(17), 0x46617F)
    for y in (-.12, .12): wall(np.array([-.022, -.020, .020, .022]) + y, [-.002, .004, .004, -.002], 0x2B2F36)
    for s_ in (-1, 1): shapes.torus(m, [0, s_ * (h / 2 - .012), 0], [1, 0, 0], .038, .008, 0x2B2F36, 16, 8, 360)
def saved(name, draw):
    """Writes a drawn thing next to the library's own equipment, for things that turn with a part of the body."""
    folder = ROOT / 'data/equipment'; tmp = f'.new-{name}-{os.getpid()}'; shapes.make(draw).save(folder, tmp)
    for end in ('.bin', '.json'): (folder / (tmp + end)).replace(folder / (name + end))
    return name
def hugged(g):
    """The bag lies against the chest and goes with it."""
    z = .223 * g.S; y = .14 * g.S
    g.carry(saved('forge-sandbag', sandbag), lambda i: (g.M[i][g.J.index('chest')][:, :3] @ pitch(4), g.bone('chest', V(0, g.b.p['waist'][1] + y, z), i)))
HUG = {'hL': (-.185, -.20, .385), 'hR': (-.185, -.215, .410), 'thL': (0, 1, .15), 'thR': (0, 1, -.1), 'el': (1, -.45, .3), 'sh': (-.02, 0, .035)}      # the wrists press on the bag, one fist in the other hand
carry('sandbag-bear-hug-carry', 'Sandbag Bear-Hug Carry', 'fa tp.7 co.9 ob.8 g.7 q.5 ub.6 bi.5 lb.5', lambda p: HUG, sec=1.30, step=dict(lean=-5, front=.22, back=.18), arm='ik', af='c', touch=True, gear=hugged)


# --- rope climb: two pulls up, then the same way down. Every hand and foot stays on its place until it moves
RISE_, GAP, H0, STEP = .45, .105, 1.06, .24      # height won with every pull, one fist above the other, hips and foot lock at the bottom
def go(p, a, b): return float(ease((p - a) / (b - a)))
def climb(c):
    """The body c pulls above the bottom: the feet let go, knees up, the feet lock the rope, legs push while the arms pull, then hand over hand."""
    k = min(int(c), 1); p = c - k; free = go(p, 0, .08) * (1 - go(p, .23, .32)); up, push, first, second = go(p, .03, .28), go(p, .33, .64), go(p, .65, .82), go(p, .82, 1.); a, b = 'LR' if k == 0 else 'RL'
    tuck = up - push; H = H0 + RISE_ * (k + push); low = H0 + .915 + RISE_ * k; away = lambda x: float(np.sin(np.pi * x))
    return {'hip': (0, H, -.19 - .06 * tuck - .03 * push * (1 - second)), 'lean': 2 - 14 * tuck, 'bend': 14 * tuck, 'nod': -12, 'fy': STEP + RISE_ * (k + up), 'fw': free,
            'hw' + a: (.085 * away(first), low + (RISE_ + GAP) * first, 0), 'hw' + b: (.09 * away(second), low + GAP + (RISE_ - GAP) * second, .02 * away(second))}
def on_rope(k, sw, p):
    """The higher the hand above the shoulder, the more the rope runs across the palm, so that the wrist stays straight."""
    s = -1 if k == 'L' else 1; x, y, z = p['hw' + k]; a = np.radians(12 + 24 * float(ease((y - p['hip'][1] - .55) / .40))); return V(s * x, y, z) * p['S'], V(s * .3 * np.sin(a), np.cos(a), -np.sin(a))
R_ = .020      # the rope
def lock(k, sw, p):
    """The foot lock: the rope runs over the instep of the left foot and the sole of the right one stands on it. With fw 1 both are off it."""
    s, fw, S = (-1 if k == 'L' else 1), p['fwL'], p['S']; yw, dip = np.radians((12, 28) if k == 'L' else (26, 3)); toes = V(-s * np.sin(yw) * np.cos(dip), -np.sin(dip), np.cos(yw) * np.cos(dip)); up = V(-s * np.sin(yw) * np.sin(dip), np.cos(dip), np.cos(yw) * np.sin(dip))
    on = V(0, p['fyL'] * S, 0) + (V(-.074 - .030 * fw, .045 * fw, 0) if k == 'L' else V(-.044 + .113 * fw, 0, 0)) * S; F = np.stack([np.cross(up, toes), up, toes], 1)
    return on + F @ (V(.012, R_ * 1.1, .0) if k == 'L' else V(.020, -.077 - R_ * .8, -.023) * S), up, toes
def braid(m, lo, hi, more=.004):
    """The rope from the height lo to hi: three strands laid round each other."""
    ys = np.linspace(lo - more, hi + more, max(4, round((hi - lo) / .010) + 1)); r = .0105
    for j in range(3):
        a = 2 * np.pi * (ys / .13 + j / 3); c = np.stack([np.cos(a) * r, ys, np.sin(a) * r], 1); t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; u = np.stack([np.cos(a), 0 * a, np.sin(a)], 1); u -= t * (u * t).sum(1)[:, None]; u /= np.linalg.norm(u, axis=1)[:, None]; v = np.cross(t, u)
        q = np.linspace(0, 2 * np.pi, 9); N = np.cos(q)[None, :, None] * u[:, None] + np.sin(q)[None, :, None] * v[:, None]; i = np.array([x * 9 + y for x in range(len(ys) - 1) for y in range(8)])
        m.add((c[:, None] + .0095 * N).reshape(-1, 3), N.reshape(-1, 3), np.concatenate([np.stack([i, i + 9, i + 1], 1), np.stack([i + 1, i + 9, i + 10], 1)]), WOOD)
BIT, REACH, TAIL = .13 / 6, 4, .11      # a short piece; how many of them bend above and below a foot lock; the end
def rope(g):
    """Still above the feet. Below, short pieces follow the rope over the instep; it hangs from the edge of the foot and straightens when the feet let go."""
    S = g.S; top = 3.16 * S; locks = [(STEP + RISE_ * k) * S for k in (2, 1, 0)]; start = locks[0] + REACH * BIT; braid(g.mesh, start, top); far = RISE_ * S - 2 * REACH * BIT
    def way(i):
        """Points down the rope from `start` and how far along it they are."""
        p = g.W[i]['p']; y = p['fyL'] * S; x = min(0., -.075 + .105 * p['fwL']) * S; u = np.linspace(0, 1, 40); h = .024
        P = np.concatenate([[[0, start + .2]], np.stack([x * u * u * (3 - 2 * u), y + h * (1 - 2 * u)], 1), [[x, -1.]]]); d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]) - .2; return P, d
    def piece(mesh, a, b):      # from a to b along the rope
        f = 2 * np.pi * (start - a) / .13; turned = np.array([[np.cos(f), 0, -np.sin(f)], [0, 1, 0], [np.sin(f), 0, np.cos(f)]])
        def at(i):
            P, d = way(i); q, e = (V(np.interp(t, d, P[:, 0]), np.interp(t, d, P[:, 1]), 0) for t in (a, b)); t = (q - e) / np.linalg.norm(q - e); return np.array([[t[1], t[0], 0], [-t[0], t[1], 0], [0, 0, 1]]) @ turned, q
        g.carry(mesh, at)
    bit = saved('forge-rope-bit', lambda m: braid(m, -BIT, 0)); long = saved('forge-rope-long', lambda m: braid(m, 2 * REACH * BIT - RISE_, 0))
    end = saved('forge-rope-end', lambda m: (braid(m, -TAIL, 0), shapes.tube(m, [0, -TAIL - .01, 0], [0, -TAIL + .06, 0], .022, DARK)))
    for y in locks:
        a = start - y - REACH * BIT
        for j in range(2 * REACH): piece(bit, a + j * BIT, a + (j + 1) * BIT)
        a += 2 * REACH * BIT; piece(end if y == locks[-1] else long, a, a + (TAIL if y == locks[-1] else far))
    g.tube([0, top - .10, 0], [0, top, 0], .023, DARK); g.beam([-.75, top + .04, 0], [.75, top + .04, 0], .08); g.mat(-.55, .55, .9)
UP_S, REST_S, DOWN_S = 5.4, .3, 4.6; CLIMB_S = UP_S + DOWN_S + 2 * REST_S; N_ = round(CLIMB_S * 30) // 2
def height(t):
    """Pulls above the bottom at the time t."""
    t -= REST_S / 2
    return 2 * min(max(t / UP_S, 0), 1) if t < UP_S + REST_S else 2 * min(max(1 - (t - UP_S - REST_S) / DOWN_S, 0), 1)
ex('Rope Climb', 'la bi.9 fa.9 co.7 ub.6 hf.5 ad.4', [climb(height(j * CLIMB_S / N_)) for j in range(N_)], CLIMB_S, None, dict(el=(.50, -1, .12), kn=(.45, .25, 1)), id='forge-rope-climb', flow=True, root='fix', arm='on', leg='on', stiff=True, hold=on_rope, step=lock, rig='grip', gear=rope, camera=(.9, .12, 1))


# --- rope jumping: the rope comes over the head from behind, down in front and under the feet at the top of the jump
def skipping(g):
    """The rope is one stiff bow that turns about the line between the handles, so that it stays round between two poses."""
    n = g.n - 1; tips = {}
    for k, s in (('L', -1), ('R', 1)):
        out = lambda i, k=k, s=s: g.across(k, i) * (s * np.sign(g.across(k, i)[0])); tips[k] = lambda i, k=k, out=out: g.grip(k, i) + out(i) * .095
        g.rod(lambda i, k=k, out=out: g.grip(k, i) - out(i) * .050, tips[k], .013, 0xC2553F)
    axle = lambda i: (tips['L'](i) + tips['R'](i)) / 2; half = (tips['R'](0) - tips['L'](0))[0] / 2; R = axle(0)[1] - .012
    def bow(m):
        a = np.linspace(0, np.pi, 90); c = np.stack([half * np.sign(np.cos(a)) * abs(np.cos(a)) ** (2 / 3), -R * np.sin(a) ** (2 / 3), 0 * a], 1); t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; u = np.cross(t, Z); q = np.linspace(0, 2 * np.pi, 9)
        N = np.cos(q)[None, :, None] * u[:, None] + np.sin(q)[None, :, None] * Z; i = np.array([x * 9 + y for x in range(len(c) - 1) for y in range(8)]); m.add((c[:, None] + .0045 * N).reshape(-1, 3), N.reshape(-1, 3), np.concatenate([np.stack([i, i + 1, i + 9], 1), np.stack([i + 1, i + 10, i + 9], 1)]), 0x6B737C)
    def at(i): a = 2 * np.pi * i / n; c, s = np.cos(a), np.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]]), axle(i)
    g.carry(saved('forge-skipping-rope-' + g.b.rig.sex, bow), at)
def turned(p, **m):
    """The hands beside the hips make a small circle just ahead of the rope."""
    a = 2 * np.pi * (p + .08); return {'h': (.150, -.475 - .018 * np.cos(a), .085 - .018 * np.sin(a)), **m}
TOE = dict(fp=26, drop=-.030, lean=1)      # the toes leave the floor and come back to it
AIR = .075; HOP = [(0, dict(fy=AIR, fp=30, drop=-AIR / 1.82 - .040, lean=0)), (.21, TOE), (.35, dict(drop=.012, fp=9, lean=2)), (.5, dict(drop=.022, fp=5, lean=2)), (.65, dict(drop=.010, fp=10, lean=2)), (.79, TOE)]
lift('jump-rope', 'Jump Rope', 'ca fd.5 fa.5 q.5 co.3', [(t * 2 / 3, turned(t, **{'fy': 0, **k})) for t, k in HOP], 2 / 3, dict(fw=.045, fo=6, kn=(.2, 0, 1), th=(1, 0, .30), el=(.15, -.2, -1), hip=(0, 0, .035)), arm='ik', rig='grip', root='high', fast=True, gear=skipping, camera=(.75, .16, 1))
