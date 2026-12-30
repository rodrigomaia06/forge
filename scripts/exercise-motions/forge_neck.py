"""Forge stretches for the neck, lats, triceps, shoulders and forearms. Hands lie on the body, a wall or the floor by forge_hands."""
from lib import *
import numpy as np
from sets.forge_hands import on, floor_at, forearm_wall, plane, clasp, free, hand_rig, PLACES, BACK
from sets.forge_props import wall, chair
from sets.m_core import matf

# upper back between the shoulder blades, for the hand that reaches down behind the head
PLACES['blades'] = ('waist', 'neck', 'chest', .80, BACK, (-.35, -1, 0))

PLACES['farshoulder'] = ('waist', 'neck', 'chest', .60, (0, 1, -.2), (.6, -.2, -1))
SLOW = [(0, 0), (.06, 0), (.36, 1), (.66, 1), (.94, 0), (1, 0)]
ST = dict(fw=.08, fo=8)
HANG_ = dict(u=(.16, -1, .04), el=(.3, 0, -1), eb=12, tw=86)
def side(k, d): return {n + k: v for n, v in d.items()}
def stretch(id, name, m, keys, base, hands, rig, sec=7.0, times=SLOW, **kw):
    ex(name, m, keys, sec, times, base, id='forge-' + id, rig=rig, hands=hands, **{'root': 'bal', 'camera': (.7, .22, 1), **kw})
# cross-legged on the floor
CROSS = dict(hip=(0, .11, 0), ftL=(-.09, -.008, .36), ftR=(-.07, .025, .27), knL=(1, .10, .45), knR=(1, .10, .45))
SIT = dict(root='fix', leg='follow', gear=matf(-.6, .75))

# --- lats ------------------------------------------------------------------------------------------------------------------------
# kneeling, the hands stay on the floor far ahead, the hips sit back to the heels and the chest sinks between the arms
KNEE = dict(ha=5, ap=80, pin=(0, .056, 0), fw=.1)
PALMS = dict(L=floor_at(.17, .705, fingers=(-.05, 0, 1), spin=0, elbow=20), R=floor_at(.17, .705, fingers=(-.05, 0, 1), spin=0, elbow=20))
stretch('lat-stretch', 'Lat Stretch', 'la', [dict(lean=85, hf=74, kb=79, bend=0, nod=-10), dict(lean=92, hf=157, kb=154, bend=-4, nod=-20)],
        {**KNEE, 'el': (.5, 1, 0), 'h': (.0, -.2, .45)}, PALMS, hand_rig('flat', overhead=True), root='pin', at='knees', leg='fk', arm='ik', camera=(1, .3, .35), gear=matf(-.75, .95))

# seated, one elbow up beside the head, the other hand holds it and the trunk bends away from that arm
def overhead(k, o, up=(.02, .10, -.10)):
    return {**side(k, dict(h=up, el=(.05, 1, .15), th=(0, 0, 1))), **side(o, dict(h=(-.22, .30, .02), el=(.6, .3, 1), th=(0, 1, 0)))}
stretch('kinetic-overhead-lat', 'Overhead Lat', 'la tr.6', [dict(side=0, pside=0), dict(side=-20, pside=-4)],
        {**CROSS, **overhead('L', 'R'), 'nod': 4}, dict(L=on('blades', x=.03, elbow=12, spin=90), R=on('elbow')), hand_rig(L='lay', R='wrap', overhead=True), arm='ik', camera=(.3, .2, 1), **SIT)

# forearm high on the wall, the hips go back and away from that side
stretch('kinetic-one-arm-against-wall', 'One Arm Against Wall', 'la', [dict(hip=(0, .88, -.14), lean=14.5, side=0, nod=0), dict(hip=(-.08, .835, -.25), lean=31, side=-12, nod=-3)],
        {'fzL': -.42, 'fzR': -.08, 'fw': .07, 'fo': 6, 'elR': (1, -.1, -.3), 'elL': (.3, -.3, 1), 'uR': (.55, -1, .02), 'ebR': 80, 'twR': 60}, dict(L=forearm_wall(.26, x=.20, y=1.52), R=on('hip')), hand_rig(L='flat', R='lay', overhead=True),
        root='fix', arm='fk', gear=lambda g: wall(g, z=.272, h=2.15, w=.9), camera=(.9, .2, -.45))

# --- triceps ---------------------------------------------------------------------------------------------------------------------
# standing tall: the elbow is drawn in behind the head
stretch('triceps-stretch', 'Triceps Stretch', 'tr', [{**side('R', dict(h=(.07, .07, -.10), el=(1, .7, .9))), 'nod': 0, 'side': 0, 'pside': 0}, {**side('R', dict(h=(-.04, .08, -.12), el=(-.6, 1, -.3))), 'nod': 5, 'side': 13, 'pside': 3}],
        {**ST, **overhead('R', 'L')}, dict(R=on('blades', x=.02, elbow=12, spin=90), L=on('elbow')), hand_rig(R='lay', L='wrap', overhead=True), arm='ik', camera=(.55, .2, 1))

# the bent arm goes across the body, hand over the other shoulder, and the other hand presses the elbow in
ACR = dict(uL=(-.40, -.10, .92), elL=(.6, -.35, .7), ebL=75, twL=110)

stretch('kinetic-tricep-side-stretch', 'Tricep Side Stretch', 'tr sd.6', [ACR, {**ACR, 'uL': (-.66, .06, .75), 'ebL': 90, 'elL': (.3, -.2, 1)}],
        {**ST, 'elR': (1, -.6, -.6), 'hR': (-.25, -.10, .28), 'thR': (0, 1, 0)}, dict(L=on('farshoulder', 'R', x=.16, spin=45, elbow=10, when=free(.06, .34, .68, .94)), R=on('elbow', spin=90)), hand_rig('wrap'), armL='fk', armR='ik')

# --- neck ------------------------------------------------------------------------------------------------------------------------
TILT = [(0, 0), (.08, 0), (.40, 1), (.68, 1), (.94, 0), (1, 0)]
def seat(g): chair(g, 0, -.30, h=.47)
# sitting: one hand holds the side of the seat so that the shoulder stays down, the other one lies over the head
stretch('upper-trap-stretch', 'Upper Trap Stretch', 'tp', [dict(tilt=0, nod=0), dict(tilt=-30, nod=10, look=6, side=-3)],
        {'hip': (0, .585, -.30), 'fw': .11, 'fo': 10, 'fz': .12, 'kn': (.3, .4, 1), 'lean': 0, 'uL': (.20, -1, -.02), 'elL': (.3, 0, -1), 'ebL': 8, 'twL': 86, 'uR': (.45, .85, .15), 'elR': (1, .6, .1), 'ebR': 125},
        dict(R=on('head', 'L', at=.74, way=(1, .55, 0), fingers=(0, -1, 0), spin=45, elbow=25), L=on('thigh', at=.62)), hand_rig('lay', overhead=True), times=TILT, root='fix', gear=seat, camera=(.3, .16, 1))

# standing: the head goes to the shoulder, the hand on it only guides
stretch('kinetic-side-neck-stretch', 'Side Neck Stretch', 'ne', [dict(tilt=0), dict(tilt=33)],
        {**ST, **side('R', dict(u=(.2, -1, -.02), el=(.3, 0, -1), eb=10, tw=86)), 'uL': (.45, .85, .15), 'elL': (1, .6, .1), 'ebL': 125},
        dict(L=on('head', 'R', at=.74, way=(1, .55, 0), fingers=(0, -1, 0), spin=45, elbow=25)), hand_rig('lay', overhead=True), times=TILT, camera=(.25, .14, 1))

# sitting on the floor, both hands on the back of the head, elbows ahead: the chin goes to the chest
stretch('kinetic-chin-to-chest-stretch', 'Chin To Chest Stretch', 'ne tp.8', [dict(nod=0, bend=2, el=(.12, 0, 1)), dict(nod=40, bend=12, el=(.05, -.45, 1))],
        {**CROSS, 'lean': -2, 'h': (-.11, .19, -.02), 'th': (0, -1, 0)}, dict(L=on('nape', at=.76, x=.042, elbow=14), R=on('nape', at=.68, x=.015, elbow=14)), hand_rig('lay', overhead=True), arm='ik', times=TILT, camera=(1, .2, .55), **SIT)

# --- upper back and shoulders ----------------------------------------------------------------------------------------------------
def ahead(t):
    """The palms' place in front of the chest, going forward and back with the slow timing."""
    u = np.interp(t, [a for a, _ in SLOW], [b for _, b in SLOW]); u = u * u * (3 - 2 * u)
    return .045, 1.36 - .05 * u, .36 + .215 * u
PUSH = plane(ahead, (0, 0, -1), (-1, 0, 0), spin=0)
stretch('kinetic-upper-back-stretch', 'Upper Back Stretch', 'ub', [dict(bend=2, nod=0, sh=(0, 0, 0)), dict(bend=20, nod=22, sh=(-.012, 0, .05))],
        {**ST, 'el': (1, -.25, 0), 'h': (-.14, -.1, .40), 'th': (0, -1, 0)}, dict(L=PUSH, R=PUSH), hand_rig('flat'), arm='ik', camera=(1, .2, .7))

# the straight arm goes across the chest, the other hand holds it above the elbow
ARM_ = dict(uR=(-.52, -.38, .76), elR=(.3, -1, -.2), ebR=8, twR=80)
stretch('kinetic-shoulder-stretch', 'Shoulder Stretch', 'sd', [ARM_, {**ARM_, 'uR': (-.82, -.08, .57)}],
        {**ST, 'elL': (.15, -1, .25), 'hL': (-.2, -.2, .3), 'thL': (0, 1, 0)}, dict(L=on('upperarm', 'R', at=.8, way=(1, 0, .2))), hand_rig('wrap', overhead=True), armR='fk', armL='ik', camera=(.35, .2, 1))

# the wrist is pulled across, from a bent arm at the hip to a straight arm at shoulder height
stretch('kinetic-side-wrist-pull', 'Side Wrist Pull', 'sd fa la', [dict(uR=(-.05, -1, .5), elR=(.5, 0, -1), ebR=50, twR=70, twist=0), dict(uR=(-.80, .02, .60), elR=(.3, -1, -.2), ebR=8, twR=95, twist=-8)],
        {**ST, 'elL': (.6, -1, -.4), 'hL': (-.2, -.35, .28), 'thL': (0, 1, 0)}, dict(L=on('wrist', 'R', way=(-1, 0, 0), fingers=(0, 0, -1), elbow=25)), hand_rig('cup'), armR='fk', armL='ik', camera=(.35, .2, 1))

# --- forearms --------------------------------------------------------------------------------------------------------------------
# kneeling, palms flat with the fingers towards the knees, then the weight goes back

P = floor_at(.16, .40, fingers=(0, 0, -1), spin=0, elbow=12)
stretch('kinetic-kneeling-forearm-stretch', 'Kneeling Forearm Stretch', 'fa', [dict(lean=84, hf=68, kb=74, nod=-18), dict(lean=81.5, hf=103.5, kb=112, nod=-18)],
        {**KNEE, 'el': (.3, 0, -1), 'h': (.0, -.45, .1)}, dict(L=P, R=P), hand_rig('flat', overhead=True), root='pin', at='knees', leg='fk', arm='ik', camera=(1, .25, .3), gear=matf(-.75, .75))
