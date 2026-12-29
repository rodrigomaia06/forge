"""Forge core exercises: kneeling rollouts, ball crunch, windshield wiper, scissor kick, Pallof press, lower back curl.

Stomach Vacuum is left out: the body is skinned to rigid joints and has nothing that could draw the belly in."""
from lib import *
import numpy as np
import shapes
from rig import ROOT
from body import rot
from sets.i_raise import SW
from sets.l_pulls import rack
from sets.m_core import floor, LEGF, PALMS
from gear import FRAME, STEEL, DARK, RUBBER, BAND

# --- rollouts from the knees: the wheel stands on the floor, straight arms reach for it, hips and trunk open together
KNEE, HANDLE = .056, 'forge-ab-wheel'
def rolling(radius, gw):
    """Where a fist holds an axle at wheel height, so that the arm stays nearly straight. Found from the shoulder of this pose."""
    def hold(k, sw, p):
        b, S, sd = p['b'], p['S'], -1 if k == 'L' else 1
        lean, hf = float(p['lean']), float(p['hf' + k]); t = np.radians(lean - hf)          # tilt of the thigh, hips ahead of the knees
        P = pitch(lean); C = P @ pitch(float(p['bend']))
        hips = V(0, KNEE * S + b.thigh * np.cos(t), b.thigh * np.sin(t))
        sh = hips + P @ (b.p['waist'] - b.p['hips']) + C @ (b.p['shoulder' + k] - b.p['waist']) + V(0, -.009 * max(0., 1 - (lean - hf) / 60), (.006 + .00055 * (lean - hf))) * S      # and what the shoulder blades add as the arms rise
        x, y = sd * gw * S, radius; reach = (.996 - .06 * max(0., gw - .1)) * (b.arm + np.linalg.norm(b.grip[k]))
        return V(x, y, sh[2] + np.sqrt(max(0., reach ** 2 - (x - sh[0]) ** 2 - (y - sh[1]) ** 2))), V(-sd, 0, 0)
    return hold

def turning(mesh, radius):
    """A thing on the floor that turns as far as it has rolled."""
    def gear(g):
        g.mat(-.62, .16)
        z = lambda i: (g.grip('L', i)[2] + g.grip('R', i)[2]) / 2; start = z(0)
        g.carry(mesh, lambda i: (rot(X, np.degrees((z(i) - start) / radius)), V(0, radius, z(i))))
    return gear

def wheel_mesh(m):
    r = .095
    for x in (-.022, .022): shapes.torus(m, [x, 0, 0], X, r - .013, .013, RUBBER, 48, 12)
    shapes.lathe(m, np.zeros(3), X, [(-.03, r - .022), (-.03, r - .004), (.03, r - .004), (.03, r - .022), (-.03, r - .022)], DARK, 48)
    for a in np.radians((0, 120, 240)): shapes.beam(m, [0, 0, 0], [0, (r - .02) * np.cos(a), (r - .02) * np.sin(a)], .03, .02, 0xD9A441)
    shapes.lathe(m, np.zeros(3), X, [(-.036, 0), (-.036, .028), (.036, .028), (.036, 0)], FRAME, 24)
    shapes.tube(m, [-.17, 0, 0], [.17, 0, 0], .010, STEEL)
    for s in (-1, 1): shapes.tube(m, [s * .045, 0, 0], [s * .165, 0, 0], .0165, DARK)

PLATE = .14
def rollbar_mesh(m):
    """Olympic bar with one small plate a side. The grips in the plates show that it turns."""
    shapes.lathe(m, np.zeros(3), X, [(-.655, .014), (.655, .014)], STEEL, 24)
    for s in (-1, 1):
        shapes.lathe(m, np.zeros(3), [s, 0, 0], [(.655, .014), (.655, .036), (.668, .036), (.668, .025), (1.1, .025), (1.1, 0)], STEEL, 28)
        shapes.plate(m, [s * .695, 0, 0], [1, 0, 0], 2 * PLATE, .045)
        for a in np.radians((0, 120, 240)):
            c, d = np.array([0, np.cos(a), np.sin(a)]), np.array([0, -np.sin(a), np.cos(a)])
            for x in (.669, .721): shapes.tube(m, c * .09 - d * .035 + [s * x, 0, 0], c * .09 + d * .035 + [s * x, 0, 0], .013, FRAME)

for name, make in ((HANDLE, wheel_mesh), ('forge-rollout-bar', rollbar_mesh)):
    shapes.make(make).save(ROOT / 'data/equipment', name)

ROLL = [dict(lean=60, hf=56, kb=87, bend=16, nod=-6), dict(lean=74, hf=9, kb=26, bend=3, nod=-14)]
def rollout(id, name, mesh, radius, gw, camera):
    ex(name, 'co la.5 tr.3', ROLL, 4.4, (.08, .48, .58, .94), {'ha': 3, 'ap': 62, 'pin': (0, KNEE, 0), 'el': (.45, .3, -1)},
       id=id, root='pin', at='knees', leg='fk', arm='on', hold=rolling(radius, gw), rig='grip', gear=turning(mesh, radius), camera=camera)
rollout('forge-ab-wheel-rollout', 'Ab Wheel Rollout', HANDLE, .095, .060, (1, .26, .5))
rollout('forge-barbell-rollout', 'Barbell Rollout', 'forge-rollout-bar', PLATE, .20, (1, .28, .55))

# --- crunch on a stability ball: the lower back stays on the ball, the hips stay up, only the upper trunk curls
RX, RY = .32, .29
def stability_ball(g):
    z = g.at('waist')[2]; a = np.linspace(0, np.pi, 30)
    shapes.lathe(g.mesh, V(0, RY, z), Y, [(-RY * np.cos(t), max(RX * np.sin(t), 0)) for t in a], 0x6F93B8, 48)
# hands flat on the upper chest, set in the axes of the ribcage so that they ride on it
ONCHEST = dict(u=(.2264, -.9482, .223), el=(.2394, -.1677, -.9563), eb=151.6, tw=45.2, wr=36.1)
ex('Stability Ball Crunch', 'co ob.3', [dict(bend=-9, nod=6), dict(bend=34, nod=14)], 3.2, (.06, .42, .54, .94),
   {'lean': -91, 'hip': (0, .668, 0), 'fw': .095, 'fo': 8, 'fz': .50, 'kn': (.1, 1, .3), **ONCHEST},
   id='forge-stability-ball-crunch', root='fix', af='c', rig='palm-flat', touch=True, gear=stability_ball, camera=(1, .26, .45))

# --- hanging windshield wiper: trunk near level under the bar, straight legs up, the hips roll them from side to side
def wiper_bar(g): rack(g, w=1.16)
W = dict(pturn=62, twist=-56), dict(pturn=-62, twist=56)
ex('Hanging Windshield Wiper', 'co ob.8 fa.4', list(W), 4.0, [(0, 0), (.04, 0), (.48, 1), (.54, 1), (.98, 0), (1, 0)],
   {'pin': (0, 2.30, 0), 'bar': (.548, .318), 'lean': -84, 'bend': 6, 'nod': 22, 'hf': 92, 'kb': 4, 'ha': -3, 'ap': 30, 'gw': .17, 'th': (-1, 0, 0), 'el': (1, -.3, -.2)},
   id='forge-hanging-windshield-wiper', arm='bar', barf='sh', root='pin', at='hands', leg='fk', rig='grip', gear=wiper_bar, camera=(.55, .16, 1))

# --- scissor kick: on the back, palms down, the long legs pass each other between a few centimetres and 45 degrees
SC = dict(hfL=134, hfR=94), dict(hfL=94, hfR=134)
floor('Scissor Kick', 'co hf.6', list(SC), 2.4, [(0, 0), (.05, 0), (.47, 1), (.55, 1), (.97, 0), (1, 0)], {'kb': 7, 'ha': 1, 'ap': 30, 'nod': 8, **PALMS},
      id='forge-kinetic-scissor-kick', rig='palm-flat', gear=lambda g: g.mat(-.95, 1.0), **LEGF)

# --- Pallof press: the band pulls from the side at chest height, both hands press straight ahead, the trunk does not turn
def side_anchor(g):
    x = 1.25; y, z = (g.mid(0) + g.mid(g.n // 2))[1:] / 2
    g.beam([x + .04, 0, z], [x + .04, 1.9, z], .07); g.box([x + .04, .02, z], [.4, .04, .5]); g.tube([x - .02, y, z], [x + .04, y, z], .02, DARK)
    g.stretch(V(x, y, z), g.mid, .024); [g.handle(k, .045, BAND) for k in 'LR']
ex('Band Pallof Press', 'ob co.9', [dict(h=(-.150, -.15, .19), bend=0), dict(h=(-.150, -.13, .61), bend=.6)], 4.2, (.06, .34, .66, .92),
   {**SW, 'fw': .10, 'drop': .022, 'th': (0, 1, 0), 'el': (.8, -1, -.2)}, id='forge-band-pallof-press', arm='ik', rig='grip', gear=side_anchor, camera=(-.35, .24, 1))

# --- lower back curl: face down, legs and hands rest on the mat, the back lifts the chest without help from the arms
ex('Lower Back Curl', 'lb co.3', [dict(bend=0, nod=-4, uL=(1, .05, .20), uR=(1, .05, .20)), dict(bend=-30, nod=-10, uL=(1, -.05, -.08), uR=(1, -.05, -.08))], 3.6, (.08, .42, .58, .92),
   {'lean': 90, 'el': (0, -1, -.2), 'eb': 10, 'tw': 90, 'ha': 3, 'hf': 7.6, 'kb': 2, 'ap': 73, 'floor': .012}, id='forge-kinetic-lower-back-curl', root='rest', on=('pelvis', 'thigh', 'chest', 'shin', 'foot'), rig='palm-flat', leg='fk', af='c',
   gear=lambda g: g.mat(-1.15, .85, .75), camera=(1, .32, .55))
