"""Forge's squat and hinge family: exercises the library has no clip for.

The Smith machine entries get their sloping rails from s_machines, which treats every exercise named 'Smith Machine'.
"""
from lib import *
import numpy as np
from body import V, unit, ease
from gear import STEEL, PAD, RUBBER
from gym import Piece
from sets.a_squat import smith, RAIL
from sets.b_lunge import split, lunge, curtsy, BB, DB, SPLIT
from sets.d_hinge import rdl, dumb, on_hips, AT_LEGS, NEAR, TOP, FT, HB
from sets.m_core import floor, LEGF, PALMS

def forge(i): return 'forge-' + i
FEET = dict(fw=.098, fo=17, kn=(.32, 0, 1))

# --- squats
# low bar: the bar lies on the rear delts, a hand lower than usual, so the chest comes further down and the hips go further back
LOWBAR = dict(bar=(-.062, -.012), gw=.215, th=(-1, 0, 0), el=(.3, -1, -.9))
ex('Low-Bar Back Squat', 'q g.85 h.5 co.3', [dict(drop=.005, lean=7), dict(drop=.212, lean=49, nod=-8)], 4.2, LOWER, {**FEET, 'fw': .11, 'fo': 22, 'kn': (.42, 0, 1), **LOWBAR},
   prop='bar-heavy', arm='bar', barf='back', load=.7, id=forge('low-bar-back-squat'))
# two bells in the front rack: elbows down and in front of the ribs, the bells resting on the forearms and upper arms
KBRACK = dict(u=(.12, -1, .40), el=(.4, -1, -.3), eb=146, tw=70)
ex('Double Kettlebell Front Squat', 'q g.85 co.5 ub.45', [dict(drop=.005, lean=0), dict(drop=.245, lean=17)], 4.2, LOWER, {**FEET, 'fw': .11, 'fo': 20, 'kn': (.4, 0, 1), **KBRACK},
   prop='kettlebell-rack', held='LR', af='c', load=.4, id=forge('double-kettlebell-front-squat'))

# --- split squats and the lunge
M = 'q g.9 h.45'
split('Dumbbell Split Squat', M, dict(HANG, u=(.17, -1, .02)), **DB, id=forge('split-squat-dumbbell'))
split('Smith Machine Split Squat', M, {**back_bar(), 'pin': (0, 0, .02), 'fzR': SPLIT['fzR'] + .125, 'fzL': SPLIT['fzL'] + .125}, zpin='hands', gear=smith, **BB, id=forge('smith-machine-split-squat'))
CROSS = dict(fwL=-.045, fzL=-.50, knL=(.04, -.3, 1), pturn=4, lean=12, twist=36, look=-6)      # back and a little across, the chest turning over the front leg
lunge('Crossover Reverse Lunge', 'q co.6 ab.7 g.85 h.45', {}, {**curtsy(), **CROSS}, CHEST, af='c', id=forge('kinetic-crossover-reverse-lunge'))

# --- hinges
HM = 'h g.9 lb.65'
dumb('Dumbbell Romanian Deadlift', HM, 80, .064, low=NEAR(.20), id=forge('dumbbell-romanian-deadlift'))
# Smith: the bar stays on its rails, so the hips travel back instead of the bar going forward
SM = dict(gear=smith, root='high', zpin='hands')
# Romanian deadlift: facing the other way in the machine, so the bar comes back towards the shins on the way down
def smith_turned(g):
    low, high = V(0, .294, .320), V(0, 2.033, .106); P = Piece('smith-machine', turn=180); c = g.bars[0]; y = lambda v: (v - low[1]) / (high[1] - low[1])
    g.place(P.put((c - P.R @ (low + (high - low) * y(c[1]))) * V(1, 0, 1)), height=lambda i: y(g.bars[i][1]))
def turned_rail(flow, w, M, pose):
    """The hands, with their depth corrected: s_machines gives every Smith exercise the slope of rails seen from the usual side."""
    p = (w['gripL'] + w['gripR']) / 2; return V(p[0], p[1], p[2] + 2 * RAIL * p[1])
rdl('Smith Machine Romanian Deadlift', HM, 79, .050, dict(pin=(0, 0, -.069), bz=-.30, fz=.045), prop='bar-heavy', id=forge('smith-machine-romanian-deadlift'), gear=smith_turned, root='high', zpin=turned_rail, camera=(1, .22, -.45))
def rep_at(t, a=.05, b=.50, c=.55, d=.92):
    """0 to 1 and back over the loop, with the pauses of LOWER."""
    return float(ease(np.clip((t - a) / (b - a), 0, 1)) - ease(np.clip((t - c) / (d - c), 0, 1)))
GM_AT, GM_DROP = (0, .125, .25, .375, .5, .625, .75, .875, 1), (.003, .0075, .0154, .0186, .0228, .029, .035, .044, .054)      # hips this low keep the knees at 150 while they travel back
def morning(u): return dict(lean=13 + 49 * u, nod=-8 * u, drop=float(np.interp(u, GM_AT, GM_DROP)))
ex('Smith Machine Good Morning', HM, [morning(rep_at(j / 40)) for j in range(40)], 4.2, [j / 40 for j in range(40)], {**FT, **back_bar(), 'fz': .02, 'pin': (0, 0, -.01)},
   prop='bar', arm='bar', barf='back', flow=True, camera=(1, .22, .75), id=forge('smith-machine-good-morning'), **SM)
# wide feet, nearly straight knees, flat back; the plates stop short of the floor
rdl('Wide Stance Stiff Legs', 'h ad.8 g.7 lb.6', 87, .034, dict(fw=.165, fo=18, kn=(.45, 0, 1), gw=.11, bz=-.12), top=dict(drop=.018, lean=0),
    prop='bar-heavy', id=forge('kinetic-wide-stance-stiff-legs'))

# --- hip thrust: upper back across a bench, a padded bar over the hips
BENCH, PZ = .455, -.90
def smith_thrust(g):
    g.place(Piece('bench-0', at=(0, 0, PZ * g.S - .155), turn=90))
    on_hips(g); smith(g)
def th(t, **m): return dict(bar=(.02 if t < -20 else -.04, 0), lean=-90 - t, bend=max(0, -t * .10), nod=max(6, 12 - t * .55), **m)
ex('Smith Machine Hip Thrust', 'g h.55 q.35', [th(-33), th(-9)], 3.4, REP, {**BRIDGE, 'pin': (0, BENCH, PZ), 'fw': .085, 'fo': 12, 'kn': (.22, 1, 0), **{k: v for k, v in HB.items() if k != 'bar'}},
   prop='bar-heavy', arm='bar', barf='hips', gear=smith_thrust, id=forge('smith-machine-hip-thrust'), **{**ONBACK, 'camera': (1, .25, .55)})

# --- toe touchers: on the back with the legs straight up, the shoulders curl up and the hands reach for the toes
floor('Toe Touchers', 'co', [dict(bend=9, lean=-87, nod=6, u=(.06, -.7, .75)), dict(bend=30, lean=-84, nod=16, u=(-.10, .6, 1))], 2.8, REP,
      {'hf': 193, 'camera': (1, .34, .3), 'kb': 8, 'ha': -2, 'ap': 4, 'el': (1, -.2, 0), 'eb': 5, 'tw': 90}, id=forge('kinetic-toe-touchers'), **LEGF)

# --- landmine rotation: the bar turns about its foot, so the hands stay on a sphere around it
FOOT = V(0, .233, 0); AXIS = V(.423, .0002, .906)      # where the sleeve turns, and the way it lies in the mesh at rest
REACH, LENGTH = 2.15, 2.25                              # from there to the middle of the hands and to the end of the sleeve
CHEST_AT, ARM = V(0, 1.38, .02), .557                   # between the shoulders, and how far from there long arms hold the hands
MID_Y, SIDE_Y, TURN = 1.585, 1.16, 58                   # hands at face height in front, at the waist at the sides, this far round
AWAY = FOOT[1], CHEST_AT[2] + np.sqrt(ARM ** 2 - (MID_Y - CHEST_AT[1]) ** 2) + np.sqrt(REACH ** 2 - (MID_Y - FOOT[1]) ** 2)      # height and distance of the foot of the bar
Q = V(0, *AWAY)
BALL = .163                                              # from the ankle to the ball of the foot
def swing(s):
    """Key at s: -1 beside one hip, 0 in front, 1 beside the other. The hands are those of a 1.82 m body."""
    a = abs(s); y = MID_Y + (SIDE_Y - MID_Y) * a ** 1.5; out = np.sqrt((ARM + .014 * max(0, s)) ** 2 - (y - CHEST_AT[1]) ** 2); turn = np.radians(TURN * s)
    d = unit(V(out * np.sin(turn), y, CHEST_AT[2] + out * np.cos(turn)) - Q)
    l, r = (Q + d * (REACH + k) for k in (.047, -.047))      # one fist above the other on the sleeve, thumbs to its end
    k = dict(hL=(-r[0], r[1], r[2]), hR=(l[0], l[1], l[2]), thL=(-d[0], d[1], d[2]), thR=(d[0], d[1], d[2]), twist=34 * s + 3 + 13 * max(0, -s) + 8 * (1 - a), pturn=26 * s, look=4 * s, drop=.022 + .024 * a * a, lean=3 + 6 * a * a)
    for n, side in (('L', s), ('R', -s)):      # the foot away from the swing pivots on its ball, the near one turns out a little
        t = max(0, side); fo = 12 - 46 * t + 16 * max(0, -side); r = np.radians(fo)
        # the engine turns a foot about the ankle: these move it so that the ball stays on its spot
        k.update({f'fo{n}': fo, f'fw{n}': .14 + BALL * (np.sin(np.radians(12)) - np.sin(r)) / 1.82, f'fz{n}': BALL * (np.cos(np.radians(12)) - np.cos(r)), f'fp{n}': 1.6 + 32 * t, f'kn{n}': (.14 - .42 * t, 0, 1)})
    return k
def landmine(g):
    foot = V(0, FOOT[1], AWAY[1] * g.S); P = Piece('landmine', at=(0, 0, foot[2] + .021)); M0 = P.group(1, pitch=0); pivot = P.T + FOOT - V(0, 0, .021); g.place(P, skip=(1,))
    d = lambda i: unit(g.mid(i) - pivot)
    def turned(i):
        a, b = unit(AXIS), d(i); c = np.cross(a, b); K = np.array([[0, -c[2], c[1]], [c[2], 0, -c[0]], [-c[1], c[0], 0]]); R = np.eye(3) + K + K @ K / (1 + a @ b)
        return R @ M0[:, :3], R @ (M0[:, 3] - pivot) + pivot
    g.carry(P.d['groups'][1]['mesh'], turned)
    g.move(0, .25, .25, RUBBER, lambda i: pivot + d(i) * (LENGTH - .36), lambda i: pivot + d(i) * (LENGTH - .32))      # a light plate on the sleeve
    g.move(0, .05, .05, STEEL, lambda i: pivot, lambda i: pivot + d(i) * .06)      # the sleeve of the foot, which also keeps the foot in the picture
S = [np.sin(2 * np.pi * j / 12) for j in range(12)]
ex('Landmine Rotation', 'ob co.8', [swing(s) for s in S], 4.4, [j / 12 for j in range(12)],
   {'kn': (.14, 0, 1), 'el': (.9, -.7, -.2), 'nod': 2}, arm='ik', hand='w', root='high', rig='grip', gear=landmine, flow=True, camera=(.65, .26, 1), id=forge('landmine-rotation'))
