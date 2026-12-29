"""Forge's corrected squats, step-up, hip thrust and Jefferson curl: new takes on clips that were judged wrong."""
from lib import *
import numpy as np
from body import V, X, unit, rot
from sets.b_lunge import stepup
from sets.d_hinge import thrust, th, LAPD, ID, LAPS, UP_

def forge(i): return 'forge-' + i
FEET = dict(fw=.098, fo=17, kn=(.32, 0, 1))
WIDE = dict(fw=.118, fo=25, kn=(.48, 0, 1))      # room for the elbows, or the load, between the knees
UP = dict(drop=.004, lean=2)

# --- barbell squats
# high bar: the bar lies on top of the traps, under the neck, 12 cm higher than in the low-bar squat, so the trunk stays more upright
HIGHBAR = dict(back_bar(.052, .030, .185), el=(.3, -1, -.35))
ex('Barbell Back Squat', 'q g.85 h.45 co.3', [UP, dict(drop=.250, lean=34, nod=-4)], 4.2, LOWER, {**FEET, **HIGHBAR}, prop='bar-heavy', arm='bar', barf='back', load=.7,
   id=forge('barbell-squat'))
# front rack: elbows high and in front of the bar, wrists bent back, the bar on the front delts
RACKED = dict(u=(-.003, -.272, .962), el=(-.77, -.64, .66), eb=134, tw=-1, wr=83, sh=(0, .012, .02))
ex('Barbell Front Squat', 'q g.8 co.45 ub.4', [dict(drop=.004, lean=0), dict(drop=.250, lean=18)], 4.2, LOWER, {**FEET, **RACKED}, prop='bar', af='c', load=.6, rig='grip',
   id=forge('barbell-front-squat'))

# Zercher: the bar lies in the crooks of the elbows, the forearms go up and the fists stay in front of the chest
def crook_bar(g):
    def at(i):
        w = g.W[i]; q = [w['elbow' + k] + unit(unit(w['shoulder' + k] - w['elbow' + k]) + unit(w['wrist' + k] - w['elbow' + k])) * .08 * g.S for k in 'LR']
        return np.eye(3), (q[0] + q[1]) / 2 + g.M[i][g.J.index('chest')][:, :3] @ V(0, .018, .006) * g.S      # on the skin of both arms
    g.carry('bar', at)
ex('Zercher Squat', 'q g.85 h.4 ub.55 co.6', [dict(drop=.004, lean=2), dict(drop=.250, lean=28)], 4.2, LOWER,
   {**WIDE, 'u': (.067, -.608, .791), 'el': (-.092, -.793, -.602), 'eb': 87, 'tw': 70}, af='c', load=.5, rig='grip', gear=crook_bar, id=forge('zercher-squat'))

# --- goblet squats: the weight rests against the chest under the collarbones, the elbows point down and come between the thighs
CUP = dict(u=(.003, -.796, .605), el=(.421, -.300, -.907), eb=142, tw=7, wr=-50, sh=(0, -.010, .013))      # open palms up, wrists bent back: the top head of a dumbbell lies on them
HORNS = dict(u=(-.105, -.917, .385), el=(.093, -.395, -.914), eb=124, tw=95, wr=57)    # on the horns of a kettlebell
# The bell is drawn as equipment, not as a held prop: the engine moves a held prop well clear of the chest, and here it has to rest on it.
def held_at_chest(mesh, tilt, low, out):
    """The bell turns with the chest, its top `tilt` degrees towards it. low: height of the hands on it, from the middle of the mesh. out: how far it stands from them."""
    def g_(g):
        def at(i):
            C = g.M[i][g.J.index('chest')][:, :3]; T = rot(X, -tilt); return C @ T, g.mid(i) + C @ (V(0, 0, out * g.S) - T @ V(0, low, 0))
        g.carry(mesh, at)
    return g_
for name, bell, arms, hold_, rig in (('Dumbbell', 'dumbbell', CUP, (18, .022, -.032), 'palm'), ('Kettlebell', 'kettlebell', HORNS, (30, -.012, -.040), 'grip')):
    ex(f'{name} Goblet Squat', 'q g.85 co.4', [UP, dict(drop=.258, lean=24)], 4.0, LOWER, {**FEET, **WIDE, **arms}, af='c', load=.3, rig=rig, gear=held_at_chest('goblet-' + bell, *hold_),
       id=forge({'dumbbell': 'dumbbell-goblet-squat', 'kettlebell': 'kettlebell-goblet-squat'}[bell]))

# --- dumbbell front squat: the rear head of each dumbbell lies on the front of the shoulder, the handle points forward
ON_SHOULDERS = dict(u=(-.198, -.643, .74), el=(-.655, -.455, -.303), eb=137, tw=55, wr=61, sh=(0, .012, .02))
ex('Dumbbell Front Squat', 'q g.8 co.45 ub.4', [dict(drop=.004, lean=0), dict(drop=.250, lean=20)], 4.2, LOWER, {**FEET, **ON_SHOULDERS}, prop='dumbbell', held='LR', af='c', load=.3,
   rig='grip', id=forge('dumbbell-front-squat'))

# --- step-up: the back foot comes to stand on the box, then steps down first
stepup('Barbell Step-Up', 'q g.9 h.45', HIGHBAR, h=.36, prop='bar', arm='bar', barf='back', id=forge('barbell-step-up'))
# it starts a step further back than the other step-ups, so that the foot comes over the edge of the box and not through it
for key, (foot, hips) in zip(ALL[-1]['spec']['keys'], ((dict(fz=-.09), -.09), (dict(fzL=-.09), -.05), (dict(fzL=-.15), -.03), (dict(fzL=-.14), -.02))):
    key.update(foot, hip=(0, 0, key['hip'][2] + hips))

# --- hip thrust: a dumbbell across the hips, held at its two heads
def lap_dumbbell(g):
    c = g.lay(lambda i: g.at('hips', i) + V(0, .10, .045), UP_, LAPS, .125, .075, press=.006)
    g.carry('dumbbell', lambda i: (np.eye(3), c(i)))
thrust('Dumbbell Hip Thrust', 'g h.6 q.35', {**LAPD, 'th': (0, .3, -1), 'el': (1, -.2, -.3), 'pin': (0, .388, -.955)}, keys=[th(-28, h=(.140, .250, .050)), th(0, h=(.140, .180, .045))], gear=lap_dumbbell, **ID,
       id=forge('dumbbell-hip-thrust'))

# --- Jefferson curl: chin first, then the back rounds from the top down, the hips bend last; up in the opposite order
BOX = .30
def curl(lean, bend, nod): return dict(drop=.006 - BOX / 1.82, lean=lean, bend=bend, nod=nod)
DOWN = [curl(0, 0, 0), curl(0, 3, 40), curl(3, 28, 38), curl(20, 46, 32), curl(80, 46, 24)]
ex('Jefferson Curl', 'lb h.8 g.4', DOWN + [DOWN[4], DOWN[3], DOWN[2], DOWN[1], DOWN[0]], 8.0, [0, .12, .22, .33, .48, .55, .68, .79, .89, .97], {**FEET, 'fw': .055, 'fo': 8, 'fy': BOX, 'kn': (.12, 0, 1)},
   prop='bar-light', arm='hang', load=.2, flow=True, camera=(1, .22, .5), gear=lambda g: g.box([0, BOX * g.S / 2, -.03], [.55, BOX * g.S, .36], 0xC9A67B, .015), id=forge('jefferson-curl'))
