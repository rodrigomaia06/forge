"""Forge calisthenics: back, front and tuck front lever, band-assisted bar muscle-up, floor L-sit, one-handed hang.

In the levers the hands stay on one bar and the arms stay straight. The bar is written as its direction from the
shoulders (`arm`), chosen so that the weight of the body stays under the hands."""
from lib import *
import numpy as np
from sets.k_rows import OV
from sets.l_pulls import rack
from flow import skin_part
from body import unit
from gear import BAND

H = 2.30
MUSCLES = 'co la.7 fd.5'
def arm(a):
    """The bar `a` degrees from straight above the shoulders, towards where the feet are in a front lever (+) or back lever (-). Longer than the arm, so it stays straight."""
    a = np.radians(a); return (round(float(.9 * np.cos(a)), 4), round(float(.9 * np.sin(a)), 4))
def lever(id, name, keys, seconds, times, camera=(1, .12, .45), **base):
    ex(name, MUSCLES, keys, seconds, times, {'pin': (0, H, 0), 'gw': .15, 'th': OV, 'el': (1, -.3, -.2), 'ha': .5, 'ap': 40, **base},
       id=id, arm='bar', barf='sh', root='pin', at='hands', leg='fk', rig='grip', gear=rack, camera=camera)

# --- front lever: from the dead hang the straight body comes up to level, face up, shoulders drawn down, holds and goes down
FRONT = 30      # arm angle that keeps the weight under the hands
DOWN = dict(bar=arm(0), lean=-2, sh=(0, .010, 0), hf=0, kb=6, nod=0)
UPF = dict(bar=arm(FRONT), lean=-90, sh=(0, -.045, -.006), hf=1, kb=2, nod=14)
ENTER = [(0, 0), (.08, 0), (.34, 1), (.53, 2), (.72, 1), (.96, 0), (1, 0)]
lever('forge-front-lever-hold', 'Front Lever Hold', [DOWN, UPF, {**UPF, 'bend': .8, 'sh': (0, -.050, -.008)}], 7.0, ENTER)

# --- tuck front lever: the same with the knees drawn to the chest and the back level
TUCK = 14
UPT = dict(bar=arm(TUCK), lean=-90, sh=(0, -.045, -.006), hf=128, kb=146, nod=14)
lever('forge-tuck-front-lever-hold', 'Tuck Front Lever Hold', [DOWN, UPT, {**UPT, 'bend': .8, 'sh': (0, -.050, -.008)}], 6.6, ENTER, ha=2)

# --- back lever: from the inverted hang (trunk leaning so that the weight is under the bar) the straight body is lowered behind the hands to level, face down
INV = -8; BACK = -34
TOP = dict(bar=arm(INV), lean=-197, sh=(0, -.020, 0), hf=-9, kb=3, nod=2)
LEV = dict(bar=arm(BACK), lean=-270, sh=(0, -.020, 0), hf=-1, kb=2, nod=-14)
lever('forge-back-lever-hold', 'Back Lever Hold', [TOP, LEV, {**LEV, 'bend': .8, 'sh': (0, -.024, 0)}], 7.0,
      [(0, 0), (.08, 0), (.34, 1), (.53, 2), (.72, 1), (.96, 0), (1, 0)])

# --- muscle-up with a band from the bar under both feet: the library's muscle-up, the band stays taut and lies on the legs
def taut(g, start, end, n=24, gap=.014, w=.03):
    """A band from `start` to end(i), pulled straight and bent only by the trunk, head or legs it lies on, to their front.
    The feet are left out: the band goes beside them. (The library's wrap rounds its corners off in the air.)"""
    parts = [skin_part(g.b, q, 2) for q in (('pelvis', 'chest'), ('thighL',), ('thighR',), ('shinL',), ('shinR',), ('head', 'neck'))]
    def way(i):
        q = end(i); L = np.linalg.norm(q - start); u = (q - start) / L; e = unit(Z - u * u[2]); hull = [(0., 0.)]; over = []
        for part in parts:
            v = part.pose(g.M[i]) - start; at, y = v @ u, v @ e; k = (abs(v[:, 0] - u[0] * at) < w / 2 + .012) & (y > -gap) & (at > .03) & (at < L - .03); over += zip(at[k], y[k] + gap)
        for t, y in sorted(over) + [(L, 0.)]:
            while len(hull) > 1 and (hull[-1][1] - hull[-2][1]) * (t - hull[-2][0]) <= (y - hull[-2][1]) * (hull[-1][0] - hull[-2][0]): hull.pop()
            hull.append((t, y))
        T = np.linspace(0, L, n + 1); return start + u * T[:, None] + e * np.interp(T, *zip(*hull))[:, None]
    P = np.array(g.over(way))
    for j in range(n): g.moving.append([1, w, .006, BAND]); g.ends.append(np.concatenate([P[:, j], P[:, j + 1]], 1))

def band_feet(g):
    """One loop over the bar, both feet standing in it: each side runs to the outer edge of a foot and turns under the sole."""
    rack(g); y, z = g.bars[0][1:]
    def edge(s, k): return lambda i: g.sole(k, i, .010, .02) + g.M[i][g.J.index('foot' + k)][:, :3] @ X * s * .085
    g.stretch(edge(-1, 'L'), edge(1, 'R'), .045)
    for s, k in ((-1, 'L'), (1, 'R')):
        taut(g, V(s * .09, y, z), edge(s, k)); g.tube([s * .09 - .016, y, z], [s * .09 + .016, y, z], .0185, BAND)
ex('Band-Assisted Bar Muscle-Up', 'la bi.6 tr.7 ch.7 co.4', [dict(bar=(.75, .0), lean=2, hf=0, kb=12), dict(bar=(.70, .16), lean=-16, hf=14, kb=12), dict(bar=(.06, .26), lean=-24, hf=26, kb=18), dict(bar=(-.17, .20), lean=30, hf=30, kb=30, el=(.4, .7, -1)), dict(bar=(-.60, .135), lean=9, hf=4, kb=12, el=(.35, .3, -1)), dict(bar=(-.20, .20), lean=30, hf=22, kb=28, el=(.4, .7, -1)), dict(bar=(.06, .26), lean=-20, hf=12, kb=18)],
   5.2, [0, .12, .30, .43, .57, .74, .85], {'pin': (0, H, 0), 'gw': .165, 'th': OV, 'el': (.7, -1, -.2), 'ha': 1.5, 'ap': 8, 'nod': -6},
   id='forge-band-assisted-muscle-up', arm='bar', barf='sh', root='pin', at='hands', leg='fk', rig='grip', flow=True, gear=band_feet, camera=(1, .10, .6))

# --- L-sit on the floor: palms beside the hips, arms locked, shoulders pushed down, straight legs level
LSIT = dict(lean=-6, hf=90, kb=1, ha=1.5, ap=62, nod=0, sh=(0, -.052, 0), hip=(0, .1945, 0), h=(.245, 0, .065), el=(1, 0, -.4))
ex('Floor L-Sit', 'co hf.7 tr.5', [LSIT, {**LSIT, 'bend': .9, 'sh': (0, -.055, 0)}], 4.4, HOLD, {'hy': 0},
   id='forge-l-sit-floor', root='fix', leg='fk', arm='flat', rig='palm-flat', camera=(1, .22, .55))

def one_bar(g):
    """The library's rack at the height of the hanging hand: with one hand up, the middle of the two hands is not on the bar."""
    g.bars = np.array([g.grip('L', 0) * V(0, 1, 1)]); rack(g)

# --- one-handed hang with the feet on the floor: most of the weight hangs from one straight arm, the knees give way
ONE_ = dict(bar=(1.972, .02), gw=.10, th=OV, el=(1, 0, .6), sh=(0, .030, 0), hip=(-.015, .805, -.015), lean=1, side=0, fw=.075, fo=9, fz=.05, kn=(.1, 0, 1), nod=-4,
            uR=(.20, -1, .05), elR=(.3, 0, -1), ebR=14, twR=72, shR=(0, 0, 0))
ex('One Handed Hang', 'la bi.6', [ONE_, {**ONE_, 'bend': 1.2, 'hip': (-.017, .8025, -.015)}], 4.4, HOLD,
   id='forge-kinetic-one-handed-hang', armL='bar', barf='w', root='fix', rig='grip', gear=one_bar, camera=(.5, .12, 1))
