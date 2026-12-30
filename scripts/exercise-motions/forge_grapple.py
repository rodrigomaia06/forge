"""Forge's grappling and MMA drills, one person on the mat.

Each drill is a list of waypoints in the room: hips, the ball of each foot (with its yaw, heel and lift), hands.
`clip` runs smooth curves through them that stop where a value does not change, so a planted foot stays planted,
and turns every frame into one key pose of the library. 'L' is at -x, the body's right side."""
import numpy as np
from lib import ex
from body import V, pitch, yaw, roll, rot
from flow import Flow

_pose = Flow.pose
def pose(self, i, hips):
    out = _pose(self, i, hips); a = float(self.P[i].get('froll', 0))
    if a:
        ankle, F, pole = out['feet']['R']; out['feet']['R'] = ankle, rot(F @ V(0, 0, 1), a) @ F, pole
    return out
Flow.pose = pose

# the body the numbers are written for (male, 1.82 m): ankle from the ball and from the tip of the toes, both on the floor
BALL, TIP = V(0, .085, -.163), V(0, .085, -.245)
HEEL = V(0, .085, .07)                             # and from the back of the heel, for toes in the air
NECK = (V(0, .145, -.005), V(0, .425, -.035))      # waist from the hips, neck from the waist

def curve(times, vals):
    """Periodic cubic through the values that never overshoots: flat where two neighbours are equal."""
    n = len(times); T = np.array(times); Y = np.array(vals, float)
    h = np.array([(T[(i + 1) % n] - T[i]) % 1 or 1 for i in range(n)])
    d = (np.roll(Y, -1, 0) - Y) / h.reshape((n,) + (1,) * (Y.ndim - 1)); d0 = np.roll(d, 1, 0)
    with np.errstate(divide='ignore', invalid='ignore'):
        m = np.where(d * d0 > 0, 2 / (1 / d + 1 / d0), 0.)
    def at(t):
        t = t % 1; i = int(np.searchsorted(T, t + 1e-9, 'right') - 1) % n; s = ((t - T[i]) % 1) / h[i]; j = (i + 1) % n
        return ((2 * s ** 3 - 3 * s * s + 1) * Y[i] + (s ** 3 - 2 * s * s + s) * h[i] * m[i]
                + (-2 * s ** 3 + 3 * s * s) * Y[j] + (s ** 3 - s * s) * h[i] * m[j])
    return at

def track(points):
    """points: [(time, {name: value})]. A name that is left out keeps its last value.
    A foot that goes somewhere else between two points with both on the floor is lifted on the way: it steps."""
    full, last = [], {}
    for _, p in points: last.update(p)
    for t, p in points: last = {**last, **p}; full.append(last)
    c = {k: curve([t for t, _ in points], [f[k] for f in full]) for k in full[0]}
    T = [t for t, _ in points]; n = len(T)
    def at(t):
        out = {k: f(t) for k, f in c.items()}; i = int(np.searchsorted(T, t % 1 + 1e-9, 'right') - 1) % n; j = (i + 1) % n
        x = ((t - T[i]) % 1) / ((T[j] - T[i]) % 1 or 1)
        for k in ('fa', 'fb'):
            a, b = full[i][k], full[j][k]; d = float(np.hypot(*(b - a)[[0, 2]]))
            if a[1] == 0 and b[1] == 0 and d > .04: out[k] = out[k] + np.eye(5)[1] * min(.07, .035 + .1 * d) * np.sin(np.pi * x)
        return out
    return at

SWAP = {'fa': 'fb', 'fb': 'fa', 'ka': 'kb', 'kb': 'ka', 'ha': 'hb', 'hb': 'ha', 'ea': 'eb', 'eb': 'ea', 'ta': 'tb', 'tb': 'ta'}
def flip(p):
    """The same frame on the other side."""
    out = {}
    for k, v in p.items():
        k2 = SWAP.get(k, k)
        if k in ('side', 'twist', 'pside', 'pturn', 'turn', 'look'): v = -v
        if k == 'H' or k == 'neck': v = v * (-1, 1, 1)
        if k in ('fa', 'fb'): v = v * (-1, 1, 1, -1, 1)
        if k in ('ka', 'kb'): v = v * (-1, 1, 1)
        out[k2] = v
    return out

TRUNK = ('lean', 'bend', 'side', 'twist', 'pside', 'pturn', 'turn', 'nod', 'look')
def key(p):
    """A frame in the room as a key pose."""
    turn = float(p.get('turn', 0)); Y = yaw(turn); k = {n: float(p[n]) for n in TRUNK if n in p}
    hips = np.array(p['H'], float)
    if 'neck' in p:      # the shoulders are the pivot: the hips go where the trunk leaves them
        P = Y @ pitch(k.get('lean', 0)) @ roll(k.get('pside', 0)) @ yaw(k.get('pturn', 0))
        C = P @ yaw(k.get('twist', 0)) @ roll(k.get('side', 0)) @ pitch(k.get('bend', 0))
        at = p['neck'] - P @ NECK[0] - C @ NECK[1]; hips = V(at[0], hips[1], at[2])
    k['hip'] = tuple(hips)
    if 'froll' in p: k['froll'] = float(p['froll'])
    for f, kn, sd, s in (('fa', 'ka', -1, 'L'), ('fb', 'kb', 1, 'R')):
        x, lift, z, face, heel = p[f]; a = 1.     # on the toes the tip is what stays put
        if heel < 0: rel = BALL - HEEL + pitch(heel) @ HEEL
        else: rel = V(0, 0, (TIP[2] - BALL[2]) * -a) + pitch(heel) @ (BALL * (1 - a) + TIP * a)
        ankle = V(x, lift, z) + yaw(face) @ rel
        d = Y.T @ (ankle - hips); n = Y.T @ np.array(p[kn], float)
        k['ft' + s] = (sd * d[0], d[1], d[2]); k['fo' + s] = float(sd * (face - turn)); k['fp' + s] = float(heel); k['kn' + s] = (sd * n[0], n[1], n[2])
    for h, e, t, w, sd, s in (('ha', 'ea', 'ta', 'wa', -1, 'L'), ('hb', 'eb', 'tb', 'wb', 1, 'R')):
        k['h' + s] = tuple(p[h]); k['el' + s] = tuple(p[e]); k['th' + s] = tuple(p[t])
        if 'y' + w[1] in p: k['hy' + s] = float(p['y' + w[1]])
        if w in p: k['hw' + s] = (sd * p[w][0], p[w][1], p[w][2]); k['fl' + s] = float(p['fl' + w[1]])
    return k

def clip(cid, name, muscle, at, seconds, camera, n=None, gear=(-1.0, 1.0, 1.1), arm='ik', rig='grip', **modes):
    n = n or int(seconds * 12)
    z0, z1, wide = gear
    ex(name, muscle, [key(at(j / n)) for j in range(n)], seconds, flow=True, id=cid, root='fix', leg='ik', arm=arm, rig=rig, camera=camera,
       gear=lambda g: g.mat(z0 * g.S, z1 * g.S, wide), fast=True, **modes)

def P(**k): return {n: np.array(v, float) for n, v in k.items()}

# --- BJJ drilling: hip escape (shrimp), one side and back, then the other
GUARD = P(ha=(-.04, -.10, .27), hb=(-.04, -.10, .27), ea=(.5, -1, -.2), eb=(.5, -1, -.2), ta=(-.2, 1, .2), tb=(-.2, 1, .2))
flat = P(H=(0, .128, 0), neck=(0, .12, -.55), lean=-90, bend=8, side=0, twist=0, pside=0, pturn=0, turn=0, nod=16, look=0,
         fa=(-.17, 0, .62, -8, 0), fb=(.17, 0, .62, 8, 0), ka=(-.12, 1, .1), kb=(.12, 1, .1), **GUARD)
brg = {**flat, **P(H=(0, .24, 0), neck=(0, .165, -.55), bend=4, pturn=14, nod=24, eb=(.8, -.6, -.2), ea=(.8, -.6, -.2))}
out = {**flat, **P(H=(0, .21, 0), neck=(.02, .19, -.55), lean=-90, bend=46, pturn=78, pside=-4, nod=12,
                   fa=(-.17, 0, .62, -8, 0), fb=(.33, 0, .36, 62, 0), ka=(-.1, 1, .25), kb=(1, .3, .1),
                   ha=(-.12, -.32, .48), hb=(-.04, -.28, .50), ea=(1, -.5, -.2), eb=(-.7, -.6, -.2), ta=(0, .4, 1), tb=(0, .4, 1))}
half = [(0, flat), (.06, flat), (.16, brg), (.30, out), (.38, out), (.52, {**out, **P(H=(0, .16, 0), neck=(.01, .17, -.55), bend=30, pturn=45, pside=-2, fb=(.26, .045, .48, 30, 0), kb=(1, .5, .1))}),
        (.66, {**brg, **P(H=(0, .19, 0), pturn=10)}), (.82, flat), (.94, flat)]
half_at = track(half)
def shrimp(t):
    u = (2 * t) % 1; p = half_at(u)
    return p if (t % 1) < .5 else flip(p)
clip('forge-bjj-drilling', 'BJJ Drilling', 'co fa.4', shrimp, 9.0, (.75, 1.15, .6), n=108, gear=(-1.05, .95, 1.5), af='c')

# --- BJJ rolling: technical stand-up into base, and down again the same way
STANCE_HANDS = dict(ha=(-.04, .03, .29), hb=(-.05, .05, .40), ea=(.35, -1, -.1), eb=(.35, -1, -.1), ta=(-.3, 1, -.1), tb=(-.3, 1, -.1))
sit = P(H=(0, .078, -.02), lean=-36, bend=20, side=4, twist=8, turn=0, nod=14, look=0, pside=0, pturn=0,
        fa=(-.17, 0, .66, -12, -50), fb=(.22, 0, .50, 12, 0), ka=(-.1, 1, .2), kb=(.2, 1, .2),
        ha=(-.05, -.2, .2), hb=(.07, .02, .40), ea=(.7, .1, -1), eb=(1, -.3, 0), ta=(0, 0, 1), tb=(-.2, 1, 0),
        wa=(-.42, .006, -.34), wb=(.2, 0, .3), fla=1, flb=0, ya=-135)
lift = {**sit, **P(H=(0, .42, 0), neck=(-.27, 0, -.16), lean=-4, bend=8, side=58, twist=4, nod=6, fa=(-.16, .12, .48, -10, -10), ka=(-.5, .7, 1))}
swing = {**lift, **P(H=(0, .46, 0), neck=(-.28, 0, -.14), lean=12, side=60, twist=0, nod=-6, fa=(-.09, .12, .0, -18, 30), ka=(-.5, .2, 1), kb=(.25, .2, 1))}
land = {**swing, **P(H=(0, .46, 0), neck=(-.27, 0, -.04), lean=32, bend=8, side=58, nod=-14, fa=(-.17, 0, -.36, -34, 30), ka=(-.25, -.1, 1))}
base = {**{k: v for k, v in land.items() if k != 'neck'}, **P(H=(.02, .66, -.06), lean=28, side=10, twist=-6, nod=-12, fla=0, ha=(-.03, -.34, .22), ea=(.5, -.6, -1), ta=(-.2, 1, .3))}
away = {**{k: v for k, v in land.items() if k != 'neck'}, **P(H=(.0, .57, -.06), lean=30, side=30, fla=0, ha=(.24, -.34, .06), ea=(1, -.2, -.6), ta=(0, 0, 1))}
up = {**base, **P(H=(0, .80, .05), lean=10, bend=4, twist=-12, nod=-4, fa=(-.17, 0, -.36, -34, 30), ka=(-.3, 0, 1), kb=(.15, 0, 1), **STANCE_HANDS)}
rolling = track([(0, sit), (.07, sit), (.16, lift), (.23, swing), (.31, land), (.355, away), (.39, base), (.47, up), (.58, up), (.66, base), (.695, away), (.735, land), (.80, swing), (.87, lift), (.95, sit)])
clip('forge-bjj-rolling', 'BJJ Rolling', 'co fa.5', rolling, 8.0, (1, .32, .55), n=96, gear=(-.85, 1.05, 1.3), arm='mix', rig='palm-flat', palm=True)

# --- judo drilling: uchi-komi, the turning entry of seoi-nage without a partner
GRIP = dict(ha=(-.09, -.10, .34), hb=(.02, -.22, .36), ea=(.6, -1, -.1), eb=(.6, -1, -.1), ta=(-.2, 1, .1), tb=(-.2, 1, .1))
ready = P(H=(0, .885, -.05), turn=0, lean=8, bend=3, side=0, twist=0, pside=0, pturn=0, nod=-2, look=0,
          fa=(-.17, 0, .14, -12, 6), fb=(.18, 0, .0, 18, 6), ka=(-.2, 0, 1), kb=(.25, 0, 1), **GRIP)
pull = {**ready, **P(H=(0, .875, .0), lean=2, hb=(.10, .02, .42), eb=(1, -.3, 0), ha=(-.08, -.06, .36))}
step = {**pull, **P(H=(.01, .86, .24), turn=68, lean=6, twist=16, look=10, fa=(.12, 0, .50, 96, 8), fb=(.18, 0, .0, 40, 22), ka=(.9, 0, .5), kb=(.3, 0, 1),
                    ha=(.02, .02, .18), ea=(.1, -1, .5), ta=(.1, 1, -.3), hb=(.10, .0, .46))}
round_ = {**step, **P(H=(.0, .83, .46), turn=132, lean=10, twist=14, fb=(-.07, .09, .20, 140, 20), fa=(.14, 0, .50, 140, 14), ka=(.8, 0, -.5), kb=(.8, 0, -.3))}
load = {**round_, **P(H=(.0, .77, .63), turn=180, lean=16, bend=4, twist=4, look=14, fa=(.14, 0, .50, 168, 0), fb=(-.14, 0, .50, 192, 0), ka=(.3, 0, -1), kb=(-.3, 0, -1),
                      hb=(.06, -.02, .42), ha=(.03, .03, .15), ea=(.0, -1, .6))}
throw = {**load, **P(H=(.0, .735, .66), lean=38, bend=12, twist=26, look=24, nod=0, hb=(-.24, -.34, .30), eb=(.8, -.6, -.6), ha=(-.06, -.10, .30), ea=(.1, -1, .2), ta=(-.2, 1, .2))}
uchikomi = track([(0, ready), (.08, ready), (.17, pull), (.27, step), (.36, round_), (.45, load), (.55, throw), (.63, throw), (.71, load), (.80, round_), (.89, step), (.96, {**pull, **P(H=(0, .875, -.03), hb=(.05, -.12, .385), eb=(.75, -.7, 0))})])
clip('forge-judo-drilling', 'Judo Drilling', 'ub fa.8', uchikomi, 4.4, (1, .22, .35), n=80, gear=(-.5, 1.05, 1.2))

# --- judo randori: grip fight, tsugi-ashi forward and back, then a foot sweep (de-ashi-harai) with the left foot
g0 = P(H=(0, .885, .0), froll=0, turn=0, lean=12, bend=4, side=0, twist=0, pside=0, pturn=0, nod=-6, look=0,
       fa=(-.22, 0, .10, -26, 6), fb=(.22, 0, -.06, 16, 6), ka=(-.2, 0, 1), kb=(.2, 0, 1), **{**GRIP, 'ha': (-.07, -.05, .52), 'hb': (.08, -.23, .48)})
def g(**k): return P(**k)
randori = track([
    (0, g0), (.05, {**g0, **g(H=(-.02, .895, .06), twist=-10, ha=(-.09, -.02, .54), hb=(.03, -.27, .40))}),
    (.10, {**g0, **g(H=(-.03, .89, .14), fa=(-.23, .0, .30, -26, 6), twist=0)}),
    (.15, {**g0, **g(H=(.01, .895, .16), fa=(-.23, 0, .30, -26, 6), twist=6, ha=(-.07, -.10, .44), hb=(.04, -.16, .50))}),
    (.20, {**g0, **g(H=(.0, .885, .18), fa=(-.23, 0, .30, -26, 6), fb=(.22, 0, .12, 16, 6), twist=0)}),
    (.27, {**g0, **g(H=(.04, .895, .10), fa=(-.22, 0, .10, -26, 6), fb=(.22, 0, .12, 16, 6), twist=-10, ha=(-.13, -.16, .44), hb=(.04, -.10, .50))}),
    (.33, {**g0, **g(H=(.02, .885, .04), fa=(-.22, 0, .10, -26, 6), fb=(.22, 0, .12, 16, 6), twist=-4)}),
    (.39, {**g0, **g(H=(-.03, .895, .0), fa=(-.22, 0, .10, -26, 6), fb=(.22, 0, -.06, 16, 6), twist=8, ha=(-.05, -.05, .52), hb=(.06, -.22, .46))}),
    (.45, {**g0, **g(H=(-.14, .885, .04), fa=(-.22, 0, .10, -26, 0), fb=(.38, .054, .32, 10, 0), froll=-30, twist=6)}),
    (.515, {**g0, **g(H=(-.17, .885, .11), turn=-12, fa=(-.22, 0, .10, -26, 0), fb=(.16, .054, .64, 10, 0), froll=-52, lean=-4, bend=0, twist=-10, look=8, ha=(-.19, .08, .50), hb=(.16, -.32, .30))}),
    (.565, {**g0, **g(H=(-.17, .895, .13), turn=-26, fa=(-.22, 0, .10, -26, 0), fb=(-.24, .11, .82, 0, 0), froll=-52, lean=-7, twist=-16, look=18, ha=(-.30, .09, .40), hb=(.22, -.44, .14))}),
    (.595, {**g0, **g(H=(-.17, .895, .13), turn=-27, fa=(-.22, 0, .10, -26, 0), fb=(-.25, .12, .82, 0, 0), froll=-52, lean=-7, twist=-17, look=18, ha=(-.28, .08, .41), hb=(.21, -.42, .16))}),
    (.69, {**g0, **g(H=(-.13, .885, .05), turn=-6, fa=(-.22, 0, .10, -26, 0), fb=(.20, .05, .40, 8, 0), froll=-12, twist=-4, look=0, ha=(-.10, -.05, .50), hb=(.08, -.23, .46))}),
    (.76, {**g0, **g(H=(-.11, .875, .02), turn=0, fa=(-.22, 0, .10, -26, 0), fb=(.28, .05, .10, 14, 6), froll=0)}),
    (.84, {**g0, **g(H=(-.03, .885, .01), fa=(-.22, 0, .10, -26, 4), fb=(.22, 0, -.06, 16, 6))}),
    (.92, {**g0, **g(H=(.02, .895, -.01), fb=(.22, 0, -.06, 16, 6), twist=6, ha=(-.07, -.09, .46), hb=(.03, -.20, .48))})])
clip('forge-judo-randori', 'Judo Randori', 'ub fa.8', randori, 6.5, (.75, .22, 1), n=104, gear=(-.55, .7, 1.3))

# --- MMA drilling: sprawl against a shot and back up into the stance
OG = dict(ha=(-.02, .06, .23), hb=(-.06, .09, .28), ea=(.12, -1, .1), eb=(.12, -1, .1), ta=(-.35, .5, -1), tb=(-.35, .5, -1))
stance = P(H=(0, .865, .10), turn=0, lean=10, bend=6, side=0, twist=-12, pside=0, pturn=-8, nod=2, look=8,
           fa=(-.21, 0, -.14, -32, 22), fb=(.17, 0, .28, 6, 4), ka=(-.3, 0, 1), kb=(.1, 0, 1), wa=(-.19, 0, .65), wb=(.19, 0, .65), fla=0, flb=0, **OG)
drop = {**stance, **P(H=(0, .50, .15), lean=80, bend=8, twist=0, pturn=0, nod=-24, look=0, fa=(-.21, 0, -.14, -32, 36), fb=(.17, 0, .28, 6, 30), ka=(-.6, 0, 1), kb=(.6, 0, 1),
                     fla=1, flb=1, ea=(.6, .2, -1), eb=(.6, .2, -1))}
spr = {**drop, **P(H=(0, .17, .05), lean=72, bend=-34, nod=-34, fa=(-.38, 0, -.77, -20, 40), fb=(.38, 0, -.77, 20, 40), ka=(-.8, -.5, .4), kb=(.8, -.5, .4))}
push = {**drop, **P(H=(0, .35, .03), lean=70, bend=4, nod=-26, fa=(-.38, 0, -.77, -20, 40), fb=(.38, 0, -.77, 20, 40), ka=(-.8, -.4, .8), kb=(.8, -.4, .8), ea=(.3, -.2, -1), eb=(.3, -.2, -1))}
one = {**push, **P(H=(0, .365, .045), lean=73, fa=(-.21, 0, -.14, -32, 36), ka=(-.9, -.1, 1))}
both = {**one, **P(H=(0, .41, .12), lean=75, fb=(.17, 0, .28, 6, 30), kb=(.9, -.1, 1))}
mma = track([(0, stance), (.05, stance), (.13, {**stance, **P(H=(0, .66, .12), lean=42, nod=-10, fla=.15, flb=.15, ha=(.0, -.22, .46), hb=(.0, -.22, .46))}), (.215, drop), (.225, drop), (.26, {**drop, **P(bend=-13, nod=-30, H=(0, .36, .11), lean=76, fa=(-.36, .10, -.48, -26, 40), fb=(.28, .06, -.15, 16, 38), ka=(-.8, -.4, .7), kb=(.8, -.4, .7))}), (.295, spr), (.44, {**spr, **P(H=(0, .16, .07), bend=-36)}), (.51, push), (.60, one), (.69, both),
             (.785, {**both, **P(H=(0, .66, .10), lean=40, nod=-10, fa=(-.21, 0, -.14, -32, 28), fb=(.17, 0, .28, 6, 12), ka=(-.3, 0, 1), kb=(.2, 0, 1), fla=0, flb=0, ea=(.12, -1, .1), eb=(.12, -1, .1), ha=(.0, -.14, .44), hb=(.0, -.14, .44))}),
             (.89, stance), (.95, {**stance, **P(H=(0, .852, .09))})])
clip('forge-mma-drilling', 'MMA Drilling', 'co.5', mma, 4.6, (1, .28, .45), n=92, gear=(-1.15, .9, 1.25), arm='mix', rig='palm-flat', palm=True)

# --- MMA sparring: jab, cross, level change and a double-leg shot, then back to the stance
HI = dict(ha=(-.06, .09, .19), hb=(-.06, .10, .27), ea=(.12, -1, .1), eb=(.12, -1, .1), ta=(-.35, .3, -1), tb=(-.35, .3, -1))
st = P(H=(0, .888, -.04), turn=0, lean=10, bend=6, side=0, twist=-10, pside=0, pturn=-10, nod=4, look=8,
       fa=(-.21, 0, -.27, -34, 24), fb=(.17, 0, .28, 4, 4), ka=(-.3, 0, 1), kb=(.1, 0, 1), **HI)
jab = {**st, **P(H=(0, .87, .03), twist=-26, pturn=-14, ha=(-.01, .09, .25), hb=(-.14, .07, .60), eb=(.9, -.6, 0), tb=(-1, .1, 0))}
crs = {**st, **P(H=(0, .85, .06), twist=28, pturn=42, look=-55, ha=(-.07, .06, .62), ea=(.9, -.6, 0), ta=(-1, .1, 0), fa=(-.21, 0, -.27, 4, 40), ka=(.2, 0, 1))}
low = {**st, **P(H=(0, .66, .08), lean=20, twist=0, pturn=0, look=0, nod=-10, fa=(-.21, 0, -.27, -18, 34), ha=(-.04, -.22, .30), hb=(-.04, -.22, .34), ea=(.6, -1, -.3), eb=(.6, -1, -.3), ta=(-.2, 1, .2), tb=(-.2, 1, .2))}
shot = {**low, **P(H=(0, .45, .42), lean=30, bend=4, nod=-24, fa=(-.21, .0, -.14, -10, 62), fb=(.14, 0, .29, 2, 25), ka=(-.2, -.2, 1), kb=(.0, -1, .6),
                   ha=(.10, -.26, .46), hb=(.10, -.26, .46), ea=(.8, -.5, -.3), eb=(.8, -.5, -.3), ta=(0, 1, .3), tb=(0, 1, .3))}
wrap = {**shot, **P(H=(0, .45, .50), lean=34, fa=(-.34, .10, .14, -26, 40), ka=(-.6, -.2, 1), ha=(-.14, -.30, .36), hb=(-.14, -.30, .36), ea=(1, -.2, -.3), eb=(1, -.2, -.3), ta=(-.6, .6, .4), tb=(-.6, .6, .4))}
drive = {**wrap, **P(H=(0, .66, .52), lean=22, nod=-12, fa=(-.32, 0, .52, -26, 6), ka=(-.3, 0, 1), fb=(.15, 0, .30, 4, 30), kb=(.15, -.3, 1))}
tall = {**drive, **P(H=(0, .80, .48), lean=12, nod=-4, fb=(.17, 0, .55, 4, 8), fa=(-.32, 0, .52, -26, 6), kb=(.1, 0, 1), **HI)}
spar = track([(0, st), (.07, st), (.12, jab), (.17, st), (.25, crs), (.31, st), (.36, low), (.44, shot), (.50, wrap), (.58, drive), (.67, tall),
              (.72, {**st, **P(H=(0, .855, .28), fa=(-.24, .06, .10, -32, 24), fb=(.17, 0, .55, 4, 6))}),
              (.78, {**st, **P(H=(0, .86, .16), fa=(-.21, 0, -.27, -34, 24), fb=(.17, 0, .55, 4, 6))}),
              (.84, {**st, **P(H=(0, .865, .02), fb=(.17, .06, .40, 4, 6))}), (.90, st)])
clip('forge-sparring', 'MMA Sparring', 'co.5', spar, 5.0, (1, .22, .5), n=100, gear=(-.6, 1.0, 1.1))
