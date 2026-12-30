"""Forge calf, shin and hamstring stretches: against a wall, on a step, standing, seated with a strap and lying.

Hands on walls, limbs and straps are laid by forge_hands. One thing the library's modes do not have is added here (mode
`forge`): a foot rolled about its own length (key `sw`, degrees: + the sole turns inwards). Side 'L' is the right side of
the body, as everywhere in the library; a hand's `h` counts outwards from the middle on its own side."""
from lib import *
import numpy as np
import flow as flow_
from body import roll
from gear import STRAP, BLUE
from sets.forge_props import TEAL
from sets.forge_props import wall, step
from sets.m_core import matf
from sets.forge_hands import on, wall_at as hands_wall, forearm_wall, fist, hand_rig

if not getattr(flow_.Flow, '_forge_calf', False):
    _pose = flow_.Flow.pose
    def _patched(self, i, hips):
        out = _pose(self, i, hips); f = self.g.get('forge')
        if f: f(self, i, out)
        return out
    flow_.Flow.pose = _patched; flow_.Flow._forge_calf = True

# --- wall stretches. Feet stay flat: the ankle bends as far as the shin leans over it
def calf(id, name, m, keys, sec, base, **kw): ex(name, m, keys, sec, SLOW, base, id='forge-' + id, **{'root': 'fix', 'rig': 'palm', **kw})
SLOW = [(0, 0), (.06, 0), (.34, 1), (.68, 1), (.94, 0), (1, 0)]
def wall_at(z): return lambda g: (wall(g, z=z, h=1.85, w=.9), g.mat(-1.0, z - .02))
def side_cam(a=.16, b=.3): return (1, a, b)

WZ = .53
calf('kinetic-calf-stretch-hands-against-wall', 'Calf Stretch Hands Against Wall', 'ca',
     [dict(hip=(0, .852, -.160), lean=29), dict(hip=(0, .818, -.095), lean=33), dict(hip=(0, .813, -.092), lean=34)], 7.6,
     {'fzL': -.555, 'fzR': .02, 'fwL': .066, 'fwR': .066, 'foL': 3, 'foR': 5, 'knL': (.04, 0, 1), 'knR': (.06, 0, 1), 'nod': -14, 'u': (.3, -.5, 1), 'el': (.6, -1, -.3), 'eb': 60},
     rig=hand_rig('flat'), hands=dict(L=hands_wall(WZ, x=.22, y=1.37), R=hands_wall(WZ, x=.22, y=1.37)), gear=wall_at(WZ), camera=side_cam(.16, -.1))
# hold breathes between the two end keys
ALL[-1]['spec']['times'] = [(0, 0), (.06, 0), (.34, 1), (.51, 2), (.68, 1), (.94, 0), (1, 0)]

WE = .345
calf('kinetic-calf-stretch-elbows-against-wall', 'Calf Stretch Elbows Against Wall', 'ca',
     [dict(hip=(0, .893, -.338), lean=48, bend=2, nod=-32), dict(hip=(0, .824, -.204), lean=31, bend=0, nod=-18), dict(hip=(0, .821, -.200), lean=31.5, bend=-1, nod=-18)], 7.6,
     {'fzL': -.60, 'fzR': -.60, 'fwL': .062, 'fwR': .062, 'foL': 4, 'foR': 4, 'knL': (.04, 0, 1), 'knR': (.04, 0, 1)},
     rig=hand_rig('flat'), hands=dict(L=forearm_wall(WE, x=.19, y=1.19), R=forearm_wall(WE, x=.19, y=1.19)), gear=wall_at(WE + .008), camera=side_cam(.16, -.10))
ALL[-1]['spec']['times'] = [(0, 0), (.06, 0), (.34, 1), (.51, 2), (.68, 1), (.94, 0), (1, 0)]

# --- free standing split stance, hands on the front thigh, back leg straight
calf('calf-stretch', 'Calf Stretch', 'ca ti.5',
     [dict(hip=(0, .875, -.29), lean=38, bend=8), dict(hip=(0, .790, -.130), lean=47, bend=10), dict(hip=(0, .786, -.126), lean=48, bend=10)], 7.4,
     {'fzL': -.60, 'fzR': .14, 'fwL': .065, 'fwR': .07, 'foL': 3, 'foR': 5, 'knL': (.04, 0, 1), 'knR': (.06, 0, 1), 'nod': -18, 'el': (1, -.2, -.6)},
     rig=hand_rig('lay'), hands=dict(R=on('thigh', at=.70), L=on('hand', spin=60, elbow=85)), gear=lambda g: g.mat(-.85, .45), camera=side_cam())
ALL[-1]['spec']['times'] = [(0, 0), (.06, 0), (.34, 1), (.51, 2), (.68, 1), (.94, 0), (1, 0)]

# --- soleus: both knees bent, both heels down, the back shin leaning far over the foot
calf('kinetic-standing-soleus-and-achilles-stretch', 'Standing Soleus And Achilles Stretch', 'ca',
     [dict(hip=(0, .925, -.05), lean=3), dict(hip=(0, .775, -.125), lean=10), dict(hip=(0, .768, -.125), lean=10.5)], 7.0,
     {'fzR': .14, 'fzL': -.14, 'fwL': .062, 'fwR': .062, 'foL': 3, 'foR': 5, 'knL': (.03, 0, 1), 'knR': (.05, 0, 1), 'nod': -4, **HIPS},
     rig=hand_rig('lay'), hands=dict(L=on('hip'), R=on('hip')),
     gear=lambda g: g.mat(-.55, .5), camera=(1, .16, .45))
ALL[-1]['spec']['times'] = [(0, 0), (.06, 0), (.34, 1), (.51, 2), (.68, 1), (.94, 0), (1, 0)]

# --- heel on a step, toes pulled with the hand of the same side
calf('kinetic-standing-gastrocnemius-calf-stretch', 'Standing Gastrocnemius Calf Stretch', 'ca h.5',
     [dict(hip=(0, .866, -.235), lean=76, fpL=-48, bend=10), dict(hip=(0, .835, -.262), lean=82, fpL=-64, bend=11), dict(hip=(0, .833, -.264), lean=83, fpL=-66, bend=11)], 7.6,
     {'fzL': .535, 'fzR': -.24, 'fyL': .220, 'fpR': 0, 'fwL': .062, 'fwR': .072, 'foL': 0, 'foR': 9, 'knL': (.0, 1, .5), 'knR': (.1, 0, 1), 'nod': -34, 'shL': (0, -.02, .06), 'twist': 16},
     rig=hand_rig(L='cup', R='lay'), hands=dict(L=on('toes', at=.62, elbow=80, fingers=(0, 0, 1), spin=60), R=on('thigh', at=.7)), gear=lambda g: (step(g, -.07, .565, h=.22, w=.50, d=.30), g.mat(-.55, .30)), camera=(-1, .18, .35))
ALL[-1]['spec']['times'] = [(0, 0), (.06, 0), (.34, 1), (.51, 2), (.68, 1), (.94, 0), (1, 0)]

# --- hamstring and calf with a strap round the front foot
def around_foot(g, k, color=STRAP, hands=('L', 'R'), w=.030):
    """A strap under the ball of the foot k, each end led to a hand."""
    y, z = -g.b.p['ankle' + k][1] - .008, g.b.ball[2] - g.b.p['ankle' + k][2] - .02
    def at(x, dy): return lambda i: g.bone('foot' + k, g.b.p['ankle' + k] + V(x, dy, z), i)
    lo, hi = at(-.064, y), at(.052, y); mid = at(0, y - .008); side = (at(-.070, y + .055), at(.056, y + .055))
    for a, b_ in ((side[0], lo), (lo, mid), (mid, hi), (hi, side[1])): g.move(1, w, .007, color, a, b_)
    for h, s in zip(hands, side):
        g.move(1, w, .007, color, lambda i, h=h: g.grip(h, i), s)
        g.move(1, w, .007, color, lambda i, h=h: g.grip(h, i), lambda i, h=h: g.grip(h, i) + V(.012 if h == 'R' else -.012, -.11, -.015))
BK = dict(th=(-1, .1, 0), el=(1, -.5, -.25))
calf('kinetic-standing-hamstring-and-calf-stretch', 'Standing Hamstring and Calf Stretch', 'h ca.5',
     [dict(hip=(0, .835, -.135), lean=32, fpL=-6, hL=(.19, .84, .22), hR=(-.02, .84, .22)), dict(hip=(0, .795, -.185), lean=47, fpL=-34, hL=(.20, .84, .19), hR=(-.02, .84, .19)), dict(hip=(0, .793, -.187), lean=48, fpL=-35, hL=(.20, .842, .187), hR=(-.02, .842, .187))], 7.6,
     {'fzL': .43, 'fzR': -.17, 'fwL': .058, 'fwR': .072, 'foL': 0, 'foR': 12, 'knL': (0, 1, .25), 'knR': (.12, 0, 1), 'nod': -20, **BK}, arm='ik', hand='w', soft=True, rig='grip', hands=dict(L=fist(apart=.14), R=fist(apart=.14)),
     gear=lambda g: (around_foot(g, 'L'), g.mat(-.5, .7)), camera=(-1, .18, .4))
ALL[-1]['spec']['times'] = [(0, 0), (.06, 0), (.34, 1), (.51, 2), (.68, 1), (.94, 0), (1, 0)]

# --- sitting, right leg long with the heel off the floor, a strap round the foot turns it
def towel_roll(g):
    a = g.at('kneeL') * .2 + g.at('ankleL') * .8; y = .045 * g.S
    g.fix(0, 2 * y, 2 * y, TEAL, [a[0] - .15, y, a[2]], [a[0] + .15, y, a[2]])
SEAT = {'hip': (0, .112, -.30), 'lean': -8, 'bend': 10, 'nod': 8, 'hfL': 95.5, 'kbL': 3, 'haL': 3, 'apL': -4, 'arL': 0,
        'fzR': .08, 'fwR': .215, 'foR': 24, 'knR': (.8, 1, .1), 'fpR': 0, 'th': (0, .3, 1), 'el': (.8, -.4, -.5)}
def foot_strap(id, name, roll_, hl0, hr0, hl1, hr1, ar):
    calf(id, name, 'ca', [dict(swL=0, hL=hl0, hR=hr0, arL=0, lean=-7), dict(swL=roll_, hL=hl1, hR=hr1, arL=ar, lean=-12), dict(swL=roll_ * 1.06, hL=hl1, hR=hr1, arL=ar, lean=-12.5)], 7.6, SEAT,
         leg='plant', legL='fk', lf='w', arm='ik', hand='w', soft=True, rig='grip', forge=foot_roll, hands=dict(L=fist(apart=.14), R=fist(apart=.14)),
         gear=lambda g: (towel_roll(g), around_foot(g, 'L', BLUE), g.mat(-.75, 1.0)), camera=(.42, .50, 1))
    ALL[-1]['spec']['times'] = [(0, 0), (.06, 0), (.34, 1), (.51, 2), (.68, 1), (.94, 0), (1, 0)]
def foot_roll(self, i, out):
    ankle, F, pole = out['feet']['L']; out['feet']['L'] = (ankle, F @ roll(float(self.P[i]['swL'])), pole)
# posterior tibialis: the right hand draws the outer end back and out, the foot everts
foot_strap('kinetic-posterior-tibialis-stretch', 'Posterior Tibialis Stretch', -34, (.26, .36, .02), (.0, .36, .02), (.42, .36, -.18), (.0, .35, .02), 8)
# peroneals: the left hand draws the inner end back and across, the foot inverts
foot_strap('kinetic-peroneals-stretch', 'Peroneals Stretch', 34, (.16, .37, .04), (.06, .37, .04), (.14, .36, .02), (.31, .37, -.16), -8)

# --- lying, the right leg up, both hands behind its thigh
LIE = {'hip': (0, .108, .0), 'lean': -90, 'nod': 0, 'hfR': 166, 'kbR': 98, 'bend': 10, 'haR': 2, 'apR': 6, 'hfL': 138, 'kbL': 95, 'haL': 27, 'apL': 40}
ex('Leg-Up Hamstring Stretch', 'h ca.3', [dict(), dict(hfR=170, kbR=10, apR=-2), dict(hfR=188, kbR=6, apR=-10), dict(hfR=190, kbR=5, apR=-11)], 8.0,
   [(0, 0), (.06, 0), (.28, 1), (.46, 2), (.60, 3), (.74, 2), (.95, 0), (1, 0)], LIE, id='forge-kinetic-leg-up-hamstring-stretch',
   root='rest', on=('pelvis', 'chest'), leg='fk', lf='w', af='c', rig=hand_rig('wrap'), hands=dict(R=on('hamstring', at=.42, way=(.6, 0, -1), spin=60), L=on('hamstring', 'R', at=.36, way=(-.6, 0, -1), fingers=(1, 0, 0))), gear=matf(-1.0, .75), camera=(1, .22, .35))

# --- runner's stretch: from the low lunge the hips go up over straightening front leg, hands stay on the floor
LOW = dict(hip=(0, .385, -.20), lean=66, bend=2, nod=-20, knL=(.3, .5, 1))
UP = dict(hip=(0, .72, -.28), lean=108, bend=10, nod=-6, knL=(.05, .6, 1))
ex('Runner\'s Stretch', 'h ca.6', [LOW, UP, {**UP, 'hip': (0, .727, -.285), 'lean': 110}], 8.0,
   [(0, 0), (.08, 0), (.36, 1), (.51, 2), (.66, 1), (.92, 0), (1, 0)],
   {'fzL': .34, 'fwL': .085, 'foL': 4, 'fzR': -1.04, 'fwR': .07, 'foR': 4, 'fpR': 60, 'knR': (.04, -.3, 1), 'fl': 1, 'h': (.19, 0, .3), 'hwL': (.34, 0, .44), 'hwR': (.09, 0, .44), 'th': (0, .2, 1), 'el': (.6, .1, -.8)},
   id='forge-kinetic-runner-s-stretch', root='fix', arm='mix', palm=True, rig='palm-flat', gear=matf(-1.3, .65), camera=(-1, .15, .06))
