"""Forge hamstring stretches: sitting on the floor, on a chair, lying and standing.

Hands on legs, floor, chair and strap are laid by forge_hands.py. Side 'L' is the right side of the body, as everywhere in the library."""
from lib import *
import numpy as np
from body import ease
from gear import STRAP, BLUE
from sets.forge_props import chair
from sets.forge_hands import on, plane, fist, free, hand_rig
from sets.m_core import matf

# --- common
EASE = [(0, 0), (.06, 0), (.34, 1), (.51, 2), (.68, 1), (.94, 0), (1, 0)]      # in, hold with a breath, out
def stretch(id, name, m, keys, sec, base, times=EASE, **kw): ex(name, m, keys, sec, times, base, id='forge-' + id, **{'root': 'fix', 'rig': 'palm', **kw})
SIT = {'hip': (0, .112, -.30), 'hfL': 95.5, 'kbL': 3, 'haL': 3, 'apL': -2, 'hfR': 95.5, 'kbR': 3, 'haR': 3, 'apR': -2}      # long sitting
FL = dict(leg='fk', lf='w')
REACH_ = dict(u=(.14, -.75, .65), el=(1, -.3, -.4), eb=28, tw=150)      # arms on their way to a leg

# --- long sitting, legs together: hold the shins, push the back up without giving way (the partner of the text is left out), then sink deeper
stretch('kinetic-seated-hamstring', 'Seated Hamstring', 'h ca.4',
    [dict(lean=33, bend=-2, nod=-16), dict(lean=29, bend=-5, nod=-21), dict(lean=51, bend=-2, nod=-18), dict(lean=52, bend=-2, nod=-18)], 9.0,
    {**SIT, 'haL': 1, 'haR': 1, **REACH_}, times=[(0, 0), (.12, 0), (.24, 1), (.40, 1), (.62, 2), (.73, 3), (.82, 2), (1, 0)], **FL,
    rig=hand_rig('wrap'), hands=dict(L=on('shin', at=.40), R=on('shin', at=.40)), gear=matf(-.75, 1.0), camera=(1, .22, .45))

AT, UP = free(.06, .33, .69, .93), free(.69, .93, 1.06, 1.33)      # down to the ankle, and back to the thigh
# --- one leg long, the other sole against its inner thigh, fold from the hips: one hand down to the ankle, the other rests on the bent leg
stretch('kinetic-seated-floor-hamstring-stretch', 'Seated Floor Hamstring Stretch', 'h ca.4',
    [dict(lean=22, bend=0, nod=-8, twist=0), dict(lean=50, bend=8, nod=-18, twist=-3), dict(lean=52, bend=8, nod=-18, twist=-3)], 8.0,
    {**SIT, 'ftR': (.065, -.018, .36), 'knR': (1, .05, .30), 'apR': 2, 'arR': 0, 'pturn': -6, **REACH_, 'elR': (1, -.3, -.6)}, legL='fk', legR='follow', lf='w',
    rig=hand_rig(L='wrap', R='lay'), hands=dict(L=[on('thigh', at=.66, when=UP), on('ankle', at=.80, way=(.8, 0, .6), when=AT, lift=.07)], R=on('knee', fingers=(1, 0, .3), spin=40)), gear=matf(-.75, 1.0), camera=(-1, .42, .55))

# --- strap round the right foot
def around_foot(g, k, color=STRAP, hands=('L', 'R'), w=.030):
    """A strap under the ball of the foot k, each end led to a hand."""
    y, z = -g.b.p['ankle' + k][1] - .008, g.b.ball[2] - g.b.p['ankle' + k][2] - .02
    def at(x, dy): return lambda i: g.bone('foot' + k, g.b.p['ankle' + k] + V(x, dy, z), i)
    lo, hi = at(-.064, y), at(.064, y); mid = at(0, y - .008); side = (at(-.070, y + .055), at(.070, y + .055))
    for a, b_ in ((side[0], lo), (lo, mid), (mid, hi), (hi, side[1])): g.move(1, w, .007, color, a, b_)
    for h, s in zip(hands, side):
        g.move(1, w, .007, color, lambda i, h=h: g.grip(h, i), s)
        g.move(1, w, .007, color, lambda i, h=h: g.grip(h, i), lambda i, h=h: g.grip(h, i) + V(.012 if h == 'R' else -.012, -.11, -.015))
HOLDS = dict(arm='ik', hand='w', soft=True, rig='grip', hands=dict(L=fist(), R=fist())); BK = dict(th=(-1, .15, 0), el=(1, -.5, -.25))

# calf: sitting up tall, the left foot flat on the floor, the ankle of the long leg is pulled towards the shin
stretch('kinetic-seated-calf-stretch', 'Seated Calf Stretch', 'ca h.5 lb.3',
    [dict(lean=2, apL=12, hL=(.21, .40, .05), hR=(-.01, .40, .05)), dict(lean=-6, apL=-20, hL=(.23, .39, -.07), hR=(.0, .39, -.07)), dict(lean=-6.5, apL=-22, hL=(.23, .39, -.074), hR=(.0, .39, -.074))], 7.6,
    {**SIT, 'nod': 4, 'fzR': .22, 'fwR': .24, 'foR': 22, 'knR': (1, 1, .1), **BK, 'elR': (1, .1, -.1)}, legL='fk', legR='plant', lf='w', **HOLDS,
    gear=lambda g: (around_foot(g, 'L', BLUE), g.mat(-.75, 1.0)), camera=(-1, .28, .5))

# hamstring and calf: both legs long, leaning a little forward on a belt
stretch('kinetic-seated-hamstring-and-calf-stretch', 'Seated Hamstring and Calf Stretch', 'h ca.6',
    [dict(lean=6, apL=4, hL=(.21, .37, .20), hR=(.05, .37, .20)), dict(lean=26, apL=-20, hL=(.23, .34, .15), hR=(.06, .34, .15)), dict(lean=27, apL=-22, hL=(.23, .34, .145), hR=(.06, .34, .145))], 7.6,
    {**SIT, 'haL': 1, 'haR': 1, 'bend': 3, 'nod': -12, **BK}, **FL, **HOLDS,
    gear=lambda g: (around_foot(g, 'L'), g.mat(-.75, 1.0)), camera=(-1, .24, .45))

# --- legs wide, hands on the floor, walking forward between them
def walk(x): return plane(lambda t: (x, 0, .15 + .19 * float(ease((t - .06) / .28) * (1 - ease((t - .68) / .26)))), (0, 1, 0), (-.1, 0, 1))
stretch('kinetic-the-straddle', 'The Straddle', 'h ad.8 ca.3',
    [dict(lean=27, bend=10, nod=-10), dict(lean=42, bend=8, nod=-18), dict(lean=44, bend=9, nod=-18)], 8.0,
    {**SIT, 'haL': 43, 'haR': 43, 'hrL': 0, 'hrR': 0, **REACH_}, **FL, rig=hand_rig('flat'), hands=dict(L=walk(.14), R=walk(.14)), gear=matf(-.75, 1.0), camera=(.55, .55, 1))

# --- on the back, the thigh held upright, the knee straightens and bends again
ex('90/90 Hamstring', 'h ca.3', [dict(kbL=90, apL=8), dict(kbL=8, apL=-4)], 4.0, [(0, 0), (.08, 0), (.44, 1), (.60, 1), (.94, 0), (1, 0)],
   {'hip': (0, .108, .0), 'lean': -90, 'nod': -9, 'hfL': 178, 'haL': 2, 'hfR': 90.5, 'kbR': 3, 'haR': 3, 'apR': 4, 'bend': 3, 'u': (.3, -.3, .9), 'el': (1, -.3, 0), 'eb': 60, 'elR': (1, 1, 0)}, id='forge-kinetic-90-90-hamstring',
   root='rest', on=('pelvis', 'chest'), leg='fk', lf='w', af='c', rig=hand_rig('lay'),
   hands=dict(L=on('hamstring', at=.30, way=(.6, 0, -1)), R=on('hamstring', 'L', at=.45, way=(-.5, 0, -1), fingers=(1, 0, 0))), gear=matf(-1.0, 1.05), camera=(1, .22, .35))

# --- on a chair, palms on the sides of the seat, the fingers curling under it
CZ = -.30      # .182: the helper lays the curled finger tips on the plane, so the palm comes to rest at the edge (.22)
def seat_side(): return plane((.182, .445, CZ - .02), (1, 0, 0), (0, -1, 0))
stretch('kinetic-chair-leg-extended-stretch', 'Chair Leg Extended Stretch', 'h ad.6',
    [dict(hfL=90, kbL=88, apL=0, haL=3), dict(hfL=101, kbL=5, apL=-16, haL=3), dict(hfL=99, kbL=6, apL=-16, haL=38)], 9.0,
    {'hip': (0, .565, CZ - .02), 'lean': 1, 'nod': 2, 'hfR': 89, 'kbR': 86, 'haR': 6, 'apR': 0, 'u': (.3, -1, 0), 'el': (1, 0, -.4), 'eb': 10, 'tw': 85},
    times=[(0, 0), (.06, 0), (.26, 1), (.32, 1), (.52, 2), (.62, 2), (.78, 1), (.82, 1), (.97, 0), (1, 0)], **FL, rig=hand_rig('hook'),
    hands=dict(L=seat_side(), R=seat_side()), gear=lambda g: chair(g, 0, CZ), camera=(-.6, .35, 1))

# --- arms under the thighs, chest to the knees, then the middle back pulls away from them
def under(at): return on('hamstring', at=at, way=(-.3, 0, -1), follow=False)
stretch('kinetic-upper-back-leg-grab', 'Upper Back-Leg Grab', 'h lb.6 ub.6',
    [dict(lean=18, bend=12, nod=0), dict(lean=36, bend=12, nod=-8),
     dict(lean=26, bend=36, nod=20), dict(lean=25, bend=38, nod=22)], 9.0,
    {'hip': (0, .112, -.25), 'hfL': 104, 'kbL': 28, 'hfR': 104, 'kbR': 28, 'haL': 0, 'haR': 0, 'apL': -4, 'apR': -4, 'u': (.3, -.7, .65), 'el': (1, -.8, -.2), 'eb': 50},
    times=[(0, 0), (.06, 0), (.28, 1), (.40, 1), (.58, 2), (.68, 3), (.78, 2), (.96, 0), (1, 0)], **FL, rig=hand_rig('lay'),
    hands=dict(L=under(.66), R=under(.54)), gear=matf(-.75, 1.0), camera=(1, .26, .45))

# --- standing, legs straight, hang from the hips
stretch('kinetic-standing-toe-touches', 'Standing Toe Touches', 'h ca.4',
    [dict(lean=0, bend=0, nod=0, drop=-.001, u=(.13, -1, .03)), dict(lean=86, bend=31, nod=20, drop=.001, u=(.07, -1, .06)), dict(lean=89, bend=34, nod=24, drop=.001, u=(.07, -1, .04))], 8.0,
    {'fw': .055, 'fo': 6, 'kn': (.06, 0, 1), 'el': (.4, 0, -1), 'eb': 7, 'tw': 85}, root='bal', gear=lambda g: g.mat(-.55, .55), camera=(1, .12, .35))

# --- heel forward with the toes up, sit back with a long back, hands on the thigh of the bent leg
stretch('hamstring-stretch', 'Hamstring Stretch', 'h ca.3',
    [dict(hip=(0, .925, -.045), lean=4, fpL=-8, nod=0), dict(hip=(0, .828, -.195), lean=52, bend=2, fpL=-24, nod=-20), dict(hip=(0, .825, -.198), lean=54, bend=2, fpL=-25, nod=-20)], 7.6,
    {'fzL': .36, 'fzR': -.08, 'fwL': .060, 'fwR': .072, 'foL': 0, 'foR': 12, 'knL': (0, 1, .25), 'knR': (.12, 0, 1), 'sh': (0, -.02, .03), 'u': (.3, -1, .06), 'el': (.8, 0, -1), 'eb': 14}, rig=hand_rig('lay'), hands=dict(L=on('thigh', at=.56, when=free(.06, .33, .69, .93), lift=.1), R=on('thigh', at=.56, when=free(.06, .33, .69, .93), lift=.1)),
    gear=lambda g: g.mat(-.5, .7), camera=(-1, .18, .4))
