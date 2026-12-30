"""Forge: the snatch family (shrug, from blocks, hang below the knees, split), snatch balances, overhead, olympic and Frankenstein squat.

The lifts are written in seconds. The key poses of the pull and the overhead position come from Forge's forge_power.py
(hang power snatch) and the bar racked on the upper back from forge_fixc.py (high-bar squat).
"""
import numpy as np
from lib import *

def forge(i): return 'forge-' + i
CAM = (1, .20, .62)
def heel(fp):
    """How far forward the ankle goes when the heel (+) or the toes (-) come up, so that the sole does not slide on the floor."""
    return .085 * float(np.sin(np.radians(fp)))

# --- barbell, snatch grip. Stance for the pull (hip width) and for the catch (feet just outside the hips): only the width changes, so no foot turns
OL = dict(arm='bar', barf='sh', rig='grip', load=.4, fast=170, prop='bar', stiff=True, touch=True)
SN = dict(fw=.070, fo=16, kn=(.36, 0, 1), th=(-1, 0, 0), gw=.285, el=(1, 0, -.3))
WIDE = .112
def lift(id, name, m, steps, sec, base=SN, **kw):
    """steps: (second, key pose) through which the movement flows; sec: length of the loop."""
    ex(name, m, [{'fz': heel(k.get('fp', 0)), **k} for _, k in steps], sec, [t / sec for t, _ in steps], base, id=id, flow=True, **{'camera': CAM, **OL, **kw})
def at(k, **more): return {**k, **more}

# the pull: the arms stay straight until the hips and knees are extended, the bar stays close to the leg
S_FLOOR = dict(drop=.228, lean=57, bar=(-.60, -.015), nod=-12, hip=(0, 0, 0))
S_LOW = dict(drop=.208, lean=58, bar=(-.60, -.005), nod=-11, hip=(0, 0, -.005))
S_SHIN = dict(drop=.140, lean=60, bar=(-.60, .0), nod=-10, hip=(0, 0, -.015))
S_KNEE = dict(drop=.085, lean=59, bar=(-.60, -.030), nod=-9, hip=(0, 0, -.012))
S_ABOVE = dict(drop=.050, lean=49, bar=(-.60, -.025), nod=-9)
S_THIGH = dict(drop=.042, lean=31, bar=(-.60, .050), nod=-5)
S_POWER = dict(drop=.045, lean=9, bar=(-.56, .175))
S_EXTEND = dict(drop=-.052, lean=1, fp=28, bar=(-.48, .19), el=(1, .3, -.3), sh=(0, .055, 0))
S_HIGH = dict(drop=-.004, lean=-1, fp=12, bar=(-.10, .23), el=(1, .8, -.1), sh=(0, .05, 0))
S_TURN = dict(drop=.035, lean=1, bar=(.26, .225), el=(1, 0, .2), sh=(0, .04, 0))      # past the face
S_DOWN = dict(drop=.02, lean=3, bar=(-.05, .24), el=(.9, -.1, -.4))
S_TALL = dict(drop=.004, lean=1, bar=(-.60, .205))
def soh(d=.004, lean=1, z=-.01, **more): return dict(drop=d, lean=lean, bar=(.55, z), el=(1, -.2, .3), sh=(0, .035, 0), **more)
def deep(d=.270, lean=22, **more): return soh(d, lean, -.060, nod=-8, **more)      # the bottom of the overhead squat

# after the lockout: down past the face to the thighs, then the feet step back under the hips one at a time
def lowered(t, fw=WIDE):
    keys = [(t, at(S_TURN, fw=fw)), (t + .24, at(S_DOWN, fw=fw)), (t + .62, at(S_TALL, fw=fw))]
    if fw > SN['fw']:
        n = SN['fw']      # each foot: up, across, down
        keys += [(t + .76, at(S_TALL, fwL=fw, fwR=fw, fyL=.035)), (t + .92, at(S_TALL, fwL=n, fwR=fw, fyL=.035)), (t + 1.04, at(S_TALL, fwL=n, fwR=fw)),
                 (t + 1.18, at(S_TALL, fwL=n, fwR=fw, fyR=.035)), (t + 1.34, at(S_TALL, fwL=n, fwR=n, fyR=.035)), (t + 1.46, at(S_TALL, fw=n))]
    return keys
def turnover(t):
    """From the floor side of the pull: hips extend on the toes, shrug, elbows high and out, the bar passes close to the face.
    The feet leave the floor before they move to the catching stance, so that they do not slide."""
    return [(t, S_EXTEND), (t + .17, at(S_HIGH, fy=.018))]

# --- the full snatch from blocks and from below the knees, caught in a deep overhead squat
def full_catch(t):
    """t: the moment of the full extension. Ends standing with the bar overhead."""
    return [*turnover(t), (t + .32, at(S_TURN, drop=.120, lean=8, bar=(.28, .23), fw=.098, fy=.050)), (t + .44, soh(.210, 14, .07, fw=WIDE, fy=.020)), (t + .60, deep(.283, 23, fw=WIDE)), (t + .84, deep(.289, 24, fw=WIDE)),
            (t + 1.20, deep(.282, 24, fw=WIDE)), (t + 1.80, soh(.085, 12, -.05, fw=WIDE)), (t + 2.25, soh(fw=WIDE)), (t + 2.90, soh(fw=WIDE))]
def power_catch(t):
    """The same, caught with the thighs above parallel."""
    return [*turnover(t), (t + .32, at(S_TURN, drop=.040, lean=2, fw=.098, fy=.050)), (t + .44, soh(.075, 7, .06, fw=WIDE, fy=.020)), (t + .58, soh(.092, 9, -.02, fw=WIDE)), (t + .80, soh(.092, 9, -.02, fw=WIDE)),
            (t + 1.30, soh(fw=WIDE)), (t + 2.00, soh(fw=WIDE))]

SM = 'q g.85 h.7 tp.85 sd.7 ub.6 tr.5 lb.55 ca.4 fa.35'

# blocks: the bar rests at knee height, the plates on two solid boxes
PLATE, PLATE_X = .225, .72
def blocks(g):
    b = g.bars[0]; top = b[1] - PLATE - .001
    for s in (-1, 1): g.box([s * PLATE_X, top / 2, b[2]], [.20, top, .52], 0xC9A67B, .015)
S_BLOCK = dict(drop=.120, lean=54, bar=(-.60, -.030), nod=-9, hip=(0, 0, -.012))
S_SET = at(S_BLOCK, drop=.108, lean=52)      # just off the blocks
def from_blocks(id, name, catch, top):
    UP = [(0, S_BLOCK), (.20, S_BLOCK), (.45, S_BLOCK), (.78, S_SET), (1.02, S_ABOVE), (1.20, S_THIGH), (1.38, S_POWER)]
    low = lowered(top + .15)
    t = low[-1][0]
    lift(forge(id), name, SM, [*UP, *catch(1.54), *low, (t + .38, S_THIGH), (t + .60, S_ABOVE), (t + .82, S_SET), (t + .98, S_BLOCK), (t + 1.14, S_BLOCK)], t + 1.30,
         fit={0: ('hands', .505), 1: ('hands', .505), 2: ('hands', .505), -1: ('hands', .505), -2: ('hands', .505), -3: ('hands', .515)}, gear=blocks, camera=(1, .22, .75))
from_blocks('kinetic-snatch-from-blocks', 'Snatch from Blocks', full_catch, 1.54 + 2.90)      # 'kinetic-snatch-from-blocks'
from_blocks('kinetic-power-snatch-from-blocks', 'Power Snatch from Blocks', power_catch, 1.54 + 2.00)      # 'kinetic-power-snatch-from-blocks'

# hang below the knees: from standing the bar goes down the thighs to just under the knees, then the full snatch
BELOW = dict(drop=.105, lean=61, bar=(-.60, -.015), nod=-10, hip=(0, 0, -.015))
def hang_below():
    low = lowered(1.90 + 2.90 + .15); t = low[-1][0]
    lift(forge('kinetic-hang-snatch-below-knees'), 'Hang Snatch - Below Knees', 'h g.9 q.7 lb.7 tp.8 sd.6 ub.5 co.45 ca.4 fa.4',
         [(0, S_TALL), (.30, S_TALL), (.62, S_THIGH), (.86, S_ABOVE), (1.14, BELOW), (1.40, BELOW), (1.60, S_ABOVE), (1.72, S_THIGH), (1.80, at(S_POWER)), *full_catch(1.95), *[(a + .05, k) for a, k in low]], t + .30,
         fit={4: ('hands', .480), 5: ('hands', .480)})
hang_below()

# --- split snatch: from the floor, caught with one foot forward and one back
STEP_F, STEP_B = .29, -.36
def split(d, **more): return soh(d, 2, -.02, fzR=STEP_F, fzL=STEP_B, fpL=40, knL=(.10, -.30, 1), fw=.095, **more)
UP = [(0, S_FLOOR), (.35, S_FLOOR), (.60, S_LOW), (.95, S_SHIN), (1.18, S_KNEE), (1.34, S_ABOVE), (1.50, S_THIGH), (1.68, S_POWER)]
def split_snatch():
    OUT = [(1.85, S_EXTEND), (2.02, at(S_HIGH, fyR=.035, fyL=.035, fpL=18)), (2.17, at(S_TURN, drop=.080, lean=2, fzR=.17, fzL=-.22, fyR=.070, fyL=.065, fpL=30, fw=.085)),
           (2.29, soh(.135, 2, .05, fzR=STEP_F, fzL=STEP_B, fyR=.030, fyL=.030, fpL=40, knL=(.10, -.30, 1), fw=.095)), (2.42, split(.190)), (2.66, split(.205)), (3.05, split(.195)),
           # up: the front foot comes half way back first, then the back foot joins it, then both are level under the hips
           (3.52, split(.075)), (3.66, soh(0.060, 1, -.01, fzR=STEP_F, fzL=STEP_B, fwR=0.095, fwL=0.095, fyR=0.045, fyL=0, fpL=40, knL=(.10, -.30, 1))),
           (3.86, soh(0.040, 1, -.01, fzR=0.13, fzL=STEP_B, fwR=0.085, fwL=0.095, fyR=0.045, fyL=0, fpL=40, knL=(.10, -.30, 1))),
           (4.00, soh(0.035, 1, -.01, fzR=0.13, fzL=STEP_B, fwR=0.085, fwL=0.095, fyR=0, fyL=0, fpL=40, knL=(.10, -.30, 1))),
           (4.18, soh(0.020, 1, -.01, fzR=0.13, fzL=STEP_B, fwR=0.085, fwL=0.095, fyR=0, fyL=0.055, fpL=34, knL=(.10, -.30, 1))),
           (4.42, soh(0.010, 1, -.01, fzR=0.13, fzL=0.0, fwR=0.085, fwL=0.07, fyR=0, fyL=0.05, fpL=4, knL=(.10, -.30, 1))),
           (4.56, soh(0.006, 1, -.01, fzR=0.13, fzL=0.0, fwR=0.085, fwL=0.07, fyR=0, fyL=0, fpL=0, knL=(.10, -.30, 1))),
           (4.70, soh(0.006, 1, -.01, fzR=0.13, fzL=0.0, fwR=0.085, fwL=0.07, fyR=0.04, fyL=0, fpL=0, knL=(.10, -.30, 1))),
           (4.88, soh(0.004, 1, -.01, fzR=0.0, fzL=0.0, fwR=0.07, fwL=0.07, fyR=0.04, fyL=0, fpL=0, knL=(.10, -.30, 1))),
           (5.02, soh(fz=0)), (5.45, soh(fz=0))]
    low = lowered(5.62, fw=SN['fw']); t = low[-1][0]
    lift(forge('kinetic-split-snatch'), 'Split Snatch', 'h g.9 q.85 tp.8 sd.7 tr.5 lb.5 ca.4 fa.35', [*UP, *OUT, *low, (t + .33, S_THIGH), (t + .55, S_ABOVE), (t + .75, S_KNEE), (t + 1.00, S_SHIN), (t + 1.34, S_LOW)], t + 1.56,
         fit={0: ('hands', .226), 1: ('hands', .226), 2: ('hands', .262), -1: ('hands', .262)}, camera=(1, .18, .28))
split_snatch()

# --- snatch shrug: the bar at mid thigh with straight arms, only the shoulders go up towards the ears
HOLD_ = dict(drop=.040, lean=21, bar=(-.60, .085), nod=-2)
SHRUGGED = at(HOLD_, sh=(0, .068, -.008), lean=20)
lift(forge('kinetic-snatch-shrug'), 'Snatch Shrug', 'tp fa.45 sd.3', [(0, HOLD_), (.45, HOLD_), (.75, SHRUGGED), (1.20, SHRUGGED), (1.95, HOLD_), (2.25, HOLD_)], 2.6, fast=False, load=.35)

# --- snatch balances: the bar starts on the upper back with the snatch grip and the lifter drops under it
def back(d=.004, lean=5, **more): return dict(drop=d, lean=lean, bar=(.048, -.096), el=(.55, -1, -.35), sh=(0, .012, -.012), nod=4, **more)
def rising(y, d, lean, el, **more): return dict(drop=d, lean=lean, bar=(y, -.095 + .06 * max(0, y - .3)), el=el, sh=(0, .03, -.006), nod=8, **more)
# snatch balance: the feet go from the pulling to the squat stance while the bar is punched up
B = dict(fw=.070)
lift(forge('kinetic-snatch-balance'), 'Snatch Balance', 'q g.85 h.4 sd.7 tr.6 ca.35',
     [(0, back(**B)), (.55, back(**B)), (.83, back(.050, 6, **B)), (1.00, back(-.012, 4, fp=16, **B)),
      (1.14, rising(.22, .060, 7, (.9, -.8, -.2), fw=.092, fy=.028)), (1.34, rising(.45, .180, 14, (1, -.4, .1), fw=WIDE)), (1.56, deep(.250, 21, fw=WIDE)), (1.90, deep(.270, 23, fw=WIDE)), (2.25, deep(.264, 23, fw=WIDE)),
      (2.90, soh(.090, 12, -.05, fw=WIDE)), (3.35, soh(fw=WIDE)), (3.90, soh(fw=WIDE)), (4.25, rising(.34, .012, 3, (1, -.7, -.1), fw=WIDE)), (4.55, back(.045, 7, fw=WIDE)), (4.90, back(fw=WIDE)),
      (5.15, back(fwL=.092, fwR=WIDE, fyL=.030)), (5.35, back(fwL=.070, fwR=WIDE)), (5.55, back(fwL=.070, fwR=.092, fyR=.030)), (5.75, back(**B))], 6.0)
# heaving snatch balance: a lighter bar, the feet stay in the squat stance; a small dip and drive, then down into the squat as the arms straighten
H = dict(fw=WIDE)
lift(forge('kinetic-heaving-snatch-balance'), 'Heaving Snatch Balance', 'q g.8 sd.7 tr.6 co.45 ab.35 h.35 fa.3',
     [(0, back(**H)), (.55, back(**H)), (.90, back(.052, 7, **H)), (1.14, back(-.006, 4, **H)), (1.42, rising(.26, .050, 7, (.9, -.8, -.2), **H)),
      (1.75, rising(.45, .130, 12, (1, -.4, .1), **H)), (2.10, deep(.230, 20, **H)), (2.45, deep(.270, 23, **H)), (2.80, deep(.264, 23, **H)),
      (3.55, soh(.090, 12, -.05, **H)), (4.00, soh(**H)), (4.55, soh(**H)), (4.90, rising(.34, .012, 3, (1, -.7, -.1), **H)), (5.20, back(.045, 7, **H)), (5.55, back(**H))], 5.8, prop='bar-light', load=.3)

# --- overhead squat: locked elbows, the bar over the middle of the foot all the way down and up
W = dict(fw=WIDE, fo=20, kn=(.42, 0, 1))
lift(forge('kinetic-overhead-squat'), 'Overhead Squat', 'q g.85 sd.6 co.55 h.4 ub.5 lb.4 ad.4 tr.35 ca.25',
     [(0, soh()), (.50, soh()), (1.20, soh(.105, 14, -.035)), (1.95, deep(.258, 23)), (2.20, deep(.266, 23)), (2.45, deep(.258, 23)), (3.20, soh(.105, 14, -.035)), (3.90, soh())], 4.3, {**SN, **W}, fast=False)

# --- olympic squat: high bar, hip-width stance, knees well forward, trunk upright, all the way down
HIGHBAR = dict(back_bar(.052, .030, .185), el=(.3, -1, -.35))
ex('Olympic Squat', 'q g.75 h.3 ca.3', [dict(drop=.004, lean=2), dict(drop=.324, lean=24, nod=-4)], 4.4, LOWER, {**dict(fw=.076, fo=20, kn=(.40, 0, 1)), **HIGHBAR}, prop='bar-heavy', arm='bar', barf='back', load=.7,
   id=forge('kinetic-olympic-squat'), camera=(1, .2, .35))

# --- Frankenstein squat: the bar lies on the front of the shoulders, the arms reach straight ahead and the hands hold nothing
def shelf_bar(g):
    def lie(i):
        w = g.W[i]; C = g.M[i][g.J.index('chest')][:, :3]
        return np.eye(3), (w['shoulderL'] + w['shoulderR']) / 2 + C @ V(0, .065, .034) * g.S
    g.carry('bar', lie)
ARMS = dict(u=(.03, .02, 1), el=(.2, -1, 0), eb=4, tw=180, sh=(-.004, .022, .040))
ex('Frankenstein Squat', 'q g.8 co.55 h.3 ca.25 ub.4', [dict(drop=.004, lean=0, nod=-6), dict(drop=.309, lean=20, nod=-13)], 4.6, LOWER, {**dict(fw=.098, fo=19, kn=(.36, 0, 1)), **ARMS},
   gear=shelf_bar, id=forge('kinetic-frankenstein-squat'), camera=(1, .2, .5))
