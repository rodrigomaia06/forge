"""Forge: corrected versions of seven upstream clips (Pallof hold, one-arm kettlebell clean and press, crunch,
medicine-ball Russian twist, plate sit-up, suspension push-up, breaststroke)."""
from lib import *
import numpy as np
import shapes
from sets.i_raise import SW
from sets.m_core import floor, side_cable, matf, FEET
from sets.g_push import gripped
from sets.p_straps import straps
from sets.r_cardio import swim, arm, track, BR, YW

# --- Pallof press, held: cable from the side, arms straight in front of the chest, nothing moves but the breath
def loaded(gear):
    def g_(g):
        gear(g); keep = g.keep      # a held load: the stack hangs 8 cm above its base, so the rope counts as pulled 16 cm further
        g.keep = lambda key, make: keep(key, lambda: make() - (.16 if key[0] == 'rope' else 0))
    return g_
PH = dict(h=(-.150, -.17, .60))
ex('Pallof Press Hold', 'ob co.9', [PH, dict(PH, h=(-.150, -.163, .598), bend=.8)], 4.0, HOLD,
   {**SW, 'fw': .11, 'fo': 10, 'drop': .025, 'lean': 4, 'kn': (.18, 0, 1), 'th': (0, 1, 0), 'el': (.8, -1, -.2)}, id='forge-pallof-press-hold', arm='ik', rig='grip', gear=loaded(side_cable(1.22)), camera=(-.35, .24, 1))

# --- one kettlebell, right hand: swing clean to the rack, strict press, back to the rack, drop into the next hike
FLIP = 119      # the bell's angle about its handle when it lies on the back of the forearm; 0 hangs in line with it
def bell(g):
    """The bell turns about its handle, round the back of the hand and never through it."""
    def at(i):
        a = np.radians(np.clip(g.W[i]['p']['swL'], -60, FLIP)); R = g.M[i][g.J.index('gripL')][:, :3]
        out = V(0, np.cos(a), -np.sin(a)); return R @ np.stack([X, -out, np.cross(X, -out)], 1), g.grip('L', i)
    g.carry('gym-held-kettlebell', at)
def one(k): return {(n + 'L' if n in ('h', 'el', 'th', 'sh', 'sw') else n): v for n, v in k.items()}
HIKE = dict(drop=.070, lean=64, h=(-.20, -.50, -.34), el=(1, 0, -.3), th=(-1, 0, 0), sw=0, nod=-16, uR=(.45, -.8, -.55))
RISE = dict(drop=.016, lean=14, h=(-.13, -.60, .12), el=(1, 0, -.6), th=(-1, 0, 0), sw=0, uR=(.40, -1, -.1))
PULL = dict(drop=.002, lean=-3, h=(-.10, -.41, .20), el=(.6, .1, -1), th=(-.9, 0, -.3), sw=-22)
ROLL = dict(h=(-.02, -.17, .27), el=(.45, -.8, -.4), th=(-.65, .7, -.25), sw=50)      # the hand goes round the bell
RACK = dict(h=(-.02, .08, .25), el=(.3, -1, .4), th=(-.7, .1, -.7), sw=FLIP)
MID = dict(h=(.035, .34, .13), el=(.8, -1, .15), th=(-.9, .05, -.45), sw=FLIP, sh=(0, .012, 0))
LOCK = dict(h=(.0, .63, .0), el=(1, -.4, .3), th=(-.9, 0, -.45), sh=(0, .03, 0), sw=FLIP)
CP = [(0, HIKE), (.36, RISE), (.54, PULL), (.69, {**ROLL, 'drop': .004, 'lean': -2}),
      (.85, {**RACK, 'drop': .022}), (1.05, {**RACK, 'drop': .006}), (1.55, {**RACK, 'drop': .004}),
      (2.10, {**MID, 'drop': .004}), (2.60, {**LOCK, 'drop': .004}), (3.05, {**LOCK, 'drop': .004}),
      (3.60, {**MID, 'drop': .004}), (4.15, {**RACK, 'drop': .006}), (4.55, {**RACK, 'drop': .004}),
      (4.76, {**ROLL, 'drop': .008}), (4.96, {**PULL, 'lean': 4, 'drop': .012, 'sw': -12}), (5.18, {**RISE, 'lean': 22, 'drop': .024})]
SEC = 5.6
ex('Kettlebell Clean and Press', 'g h.9 lb.6 fd.8 tr.6 q.5 co.6', [one(k) for _, k in CP], SEC, [t / SEC for t, _ in CP],
   dict(fw=.140, fo=22, kn=(.48, 0, 1), th=(-1, 0, 0), el=(.8, -.4, -.4), elR=(.4, 0, -1), ebR=16, twR=80, uR=(.40, -1, .05)),
   id='forge-kettlebell-clean-and-press', flow=True, arm='fk', armL='ik', rig='grip', load=.12, root='bal', camera=(-.75, .20, 1), gear=bell)

# --- crunch: only the shoulder blades leave the mat, the lower back and hips stay
floor('Crunch', 'co ob.5', [dict(bend=0, lean=-89), dict(bend=25, lean=-89.5, nod=9)], 3.0, (.06, .40, .54, .94), {**FEET, **HEAD}, id='forge-crunch')

# --- Russian twist with a medicine ball held between both palms, taken down beside each hip
BALL = .11
HELD['medball-small'] = lambda: shapes.make(lambda m: (shapes.ball(m, [0, 0, 0], BALL, 0x4A5560), shapes.torus(m, [0, 0, 0], [1, 0, 0], BALL - .002, .006, 0xD9A441)))
def side(s, y=-.36, z=.31, out=.145):
    """Trunk turned to one side, the ball carried over to it. s: +1 or -1, between them on the way, where it passes above the knees."""
    return dict(twist=36 * s, look=-14 * s, hL=(-.085 - out * s, y, z), hR=(-.085 + out * s, y, z))
def over(s): return side(s, -.235, .35, .13)      # outside the thigh already, still high
MIDT = side(0, -.175, .35)
ex('Weighted Russian Twist', 'ob co.9 hf.4', [side(1), side(1), over(.6), MIDT, over(-.6), side(-1), side(-1), over(-.6), MIDT, over(.6), side(1)], 3.2, [0, .06, .16, .26, .36, .46, .56, .66, .76, .86, .96],
   {'lean': -42, 'bend': 22, 'nod': 8, 'hf': 129, 'kb': 66, 'ha': 3, 'ap': 6, 'th': (0, .45, 1), 'el': (1, -.7, -.1)},
   id='forge-weighted-russian-twist', flow=True, root='rest', on=('pelvis',), af='c', arm='ik', prop='medball-small', rig='palm', leg='fk', lf='w', gear=matf(-.9, .7), camera=(.9, .26, .9))

# --- sit-up with a plate held flat against the chest
def chest_plate(g):
    """The plate lies on the chest and turns with it; the hands hold its rim."""
    q = g.b.rig.rest; s = g.b.p['shoulderR']; y = s[1] - .055 * g.S
    front = q[(np.abs(q[:, 1] - y) < .10) & (np.abs(q[:, 0]) < .14) & (q[:, 2] > 0), 2].max()
    c = V(0, y, front + .007)
    g.carry('gym-held-plate', lambda i: (g.M[i][g.J.index('chest')][:, :3], g.bone('chest', c, i)[:3]))
UPS = [dict(bend=0, lean=-87), dict(bend=34, lean=-74, nod=8), dict(bend=14, lean=-23, nod=2)]
floor('Weighted Sit-Up', 'co hf.5 ob.4', UPS, 3.6, [(0, 0), (.05, 0), (.22, 1), (.46, 2), (.54, 2), (.76, 1), (.95, 0), (1, 0)],
      {**FEET, 'fz': .12, 'h': (-.010, -.065, .175), 'th': (-.25, 1, 0), 'el': (.8, -.9, -.15)}, id='forge-weighted-sit-up', arm='ik', rig='grip', gear=lambda g: (matf()(g), chest_plate(g)))

# --- suspension push-up: hands in straps that hang just off the floor, body in one line down to the toes
gripped('Suspension Push-Up', 'ch tr.8 fd.7 co.6', .25, .17, (-.2, .6, 1), (.7, .1, -1), low=.27, prop=None, held=None,
        gear=straps(0), id='forge-suspension-push-up', stiff=True, camera=(.8, .25, 1), sec=3.2)

# --- breaststroke: at the breath only the head and shoulders clear the water
breath = lambda p: track(p, [(.20, 0), (.46, 1), (.70, 0)])
swim('Breaststroke Swimming', lambda p: {**arm(p, BR), 'lean': 87 - 9 * breath(p), 'hip': (0, YW - .075 + .012 * breath(p), 0), 'nod': -14 - 22 * breath(p),
     'hf': track(p, [(.38, 2), (.60, 58), (.74, 36), (.86, 2)]), 'kb': track(p, [(.36, 4), (.60, 100), (.74, 50), (.86, 4)]), 'ha': track(p, [(.40, 2), (.60, 24), (.73, 34), (.88, 2)]),
     'hr': track(p, [(.40, 0), (.62, -18), (.86, 0)]), 'ap': track(p, [(.40, 34), (.60, -8), (.76, 6), (.90, 34)])}, 2.3, 'ch la.8 ad.8 q.7 g.6 tr.5 co.4')
ALL[-1]['id'] = 'forge-swimming-breaststroke'
