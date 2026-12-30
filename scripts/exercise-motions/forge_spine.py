"""Forge spine mobility: child's pose, cat stretch, spinal twists, side bends, overhead reaches and stretches over a gym ball.

A hand that rests on the body, the floor or the seat is laid there by forge_hands (mode `hands`). What it does not do (laced
fingers, palms on a turning ball, a forearm against a knee, soles together) a hook of this file (mode `spine`) does after a pose
is made; for a laid hand that hook only gives the way the elbow looks.
Side 'L' is the right side of the person, 'R' the left one, as everywhere in the library."""
from lib import *
import numpy as np
import flow as flow_
from body import roll, two_bone, unit, cross, V, X, Y, Z
from sets.forge_props import chair, stability_ball, mat
from sets.forge_hands import on, seat_at, floor_at, clasp, hand_rig, turn_hand, hand_of, lay
from sets.m_core import matf

if not getattr(flow_.Flow, '_forge_spine', False):
    _pose = flow_.Flow.pose
    def _patched(self, i, hips):
        out = _pose(self, i, hips); f = self.g.get('spine')
        if f:
            f(self, i, out); b = self.b
            for k in 'LR':
                if self.arm[k] == 'on': self.miss[i, k] = max(0., float(np.linalg.norm(out['hands'][k][0] - shoulder(b, out, k))) - (b.arm + float(np.linalg.norm(b.grip[k]))) * .997)
        return out
    flow_.Flow.pose = _patched; flow_.Flow._forge_spine = True

SD = dict(L=-1, R=1)
ON = dict(arm='on', hold=lambda k, sw, p: (V(0, 1.2, .2), V(0, 1, 0)))

# --- hands
def hand_turn(b, k, along, palm):
    """Open hand: fingers towards `along`, the palm looking towards `palm`."""
    R0 = b.p['gripR' + k]; a0 = unit(R0[:, 1]); t0 = X * SD[k]; t0 = unit(t0 - a0 * (t0 @ a0))
    a = unit(along); p = unit(palm - a * (palm @ a)); t = SD[k] * cross(p, a)
    return np.stack([a, t, cross(a, t)], 1) @ np.stack([a0, t0, cross(a0, t0)], 1).T

def reach_of(b, k, Q, d, part=.97):
    """How far the palm goes beyond the middle of the hand in the direction d."""
    if not hasattr(b, 'palms'): b.palms = {}
    if k not in b.palms:
        m = b.rig.weight[:, b.rig.joints.index('grip' + k)] > .9; b.palms[k] = b.rig.rest[m] - b.p['grip' + k]
    return float(np.sort(b.palms[k] @ Q.T @ d)[int(len(b.palms[k]) * part)])

def shoulder(b, out, k): return out['hips'] + out['pelvis'] @ (b.p['waist'] - b.p['hips']) + out['chest'] @ (b.p['shoulder' + k] - b.p['waist'] + out['shoulders'][k])
def set_hand(out, k, at, Q, el): out['hands'][k] = (at, (lambda Q: lambda a: Q)(Q), unit(el))

def head_at(b, out, v):
    """A place beside the head: v in the head's axes, from the base of the neck."""
    return out['hips'] + out['pelvis'] @ (b.p['waist'] - b.p['hips']) + out['chest'] @ (b.p['neck'] - b.p['waist']) + out['head'] @ v

def behind_head(self, out, k, el):
    """The hand cups the back of the head, its fingers reaching across to the other hand's."""
    b, S, sd = self.b, self.S, SD[k]
    at = head_at(b, out, V(sd * .045, .135 + (.008 if k == 'R' else -.008), -.118) * S)
    Q = hand_turn(b, k, out['head'] @ V(-sd, .12, .12), out['head'] @ V(0, 0, 1))
    set_hand(out, k, at, Q, out['chest'] @ V(sd * el[0], el[1], el[2]))

def on_hip(self, out, k):
    """The hand on the top of the hip bone, fingers to the front."""
    b, S, sd = self.b, self.S, SD[k]; P = out['pelvis']
    at = out['hips'] + P @ (V(sd * .262, .122, .0) * S)
    Q = hand_turn(b, k, P @ V(-sd * .25, -.45, 1), P @ V(-sd, -.35, 0))
    set_hand(out, k, at, Q, out['chest'] @ V(sd, .05, -.45))

def flat_at(self, out, k, x, z, along, el):
    """The open hand flat on the floor, its middle at x, z."""
    b, S = self.b, self.S; Q = hand_turn(b, k, along, -Y)
    set_hand(out, k, V(x * S, reach_of(b, k, Q, -Y) + .004, z * S), Q, el)

# --- soles of the feet, legs
def knee_of(b, out, k):
    hip = out['hips'] + out['pelvis'] @ (b.p['hip' + k] - b.p['hips']); ankle, _, pole = out['feet'][k]
    return two_bone(hip, ankle, b.thigh, b.shin, pole)[0]

def ex_(id, name, m, keys, sec, times, base, **kw): ex(name, m, keys, sec, times, base, id='forge-' + id, **{'root': 'fix', 'rig': 'palm', **kw})
# ease in, hold with slight breathing (keys 1 and 2), ease out
BREATHE = [(0, 0), (.05, 0), (.28, 1), (.42, 2), (.56, 1), (.70, 2), (.92, 0), (1, 0)]

# ---------------------------------------------------------------- on hands and knees
KNEES = dict(root='pin', at='kneeR', axes=(0, 1, 1), leg='fk', lf='w', arm='flat', rig='palm-flat')
QB = {**QUAD, 'hf': 0, 'h': (.185, 0, .50)}

# child's pose: from hands and knees the hips go back onto the heels, the arms stay long, the forehead comes down
CH = {'h': (.17, 0, .65), 'el': (1, .35, 0), 'ha': 7, 'ap': 74}
ex_('childs-pose', "Child's Pose", 'lb co ob.6',
    [dict(lean=88, bend=4, nod=-12, hf=8, kb=98),
     dict(lean=78, bend=15, nod=18, hf=69, kb=157),
     dict(lean=78.5, bend=16, nod=18, hf=70, kb=158)], 8.4, BREATHE,
    {**QB, **CH}, **{**KNEES, 'rig': hand_rig('flat')}, hands={k: floor_at(.175, .64, elbow=12) for k in 'LR'}, gear=matf(-.75, .95), camera=(1, .28, .35))

# cat stretch: only the round back, held
ex_('kinetic-cat-stretch', 'Cat Stretch', 'lb ub.8 tp.5',
    [dict(lean=82, bend=0, nod=-8), dict(lean=40, bend=52, nod=42), dict(lean=39, bend=53, nod=43)], 8.0, BREATHE,
    {**QB, 'h': (.185, 0, .49)}, **KNEES, gear=matf(-.75, .85), camera=(1, .2, .2))

# ---------------------------------------------------------------- sitting on the floor
def dancer(self, i, out):
    b, S = self.b, self.S; u = float(np.clip(self.P[i]['go'], 0, 1.05))
    flat_at(self, out, 'L', -.22, -.25, V(-.5, 0, -1), V(-.5, .2, -1))
    # the left arm nearly straight, its forearm against the outer side of the raised right knee
    sh = shoulder(b, out, 'R'); d = unit(knee_of(b, out, 'L') + V(float(self.P[i]['kx']), .015, 0) * S - sh)
    Q = hand_turn(b, 'R', unit(d + V(0, -.5, 0)), V(1, -.2, .2))
    set_hand(out, 'R', sh + d * (b.upper + b.fore) * .985 + Q @ b.grip['R'], Q, V(-.5, -1, 0))

ex_('kinetic-dancer-s-stretch', "Dancer's Stretch", 'lb ab.7 g.7',
    [dict(twist=-20, pturn=-4, look=-14, go=0), dict(twist=-45, pturn=-14, look=-38, go=1), dict(twist=-47, pturn=-15, look=-40, go=1)], 8.0, BREATHE,
    {'hip': (0, .112, 0), 'lean': -13, 'bend': 8, 'go': 0, 'kx': -.085,
     'ftR': (.13, -.040, .84), 'knR': (.05, 1, .1), 'foR': 6, 'fpR': -62,
     'ftL': (-.235, -.030, .40), 'knL': (-.12, 1, .12), 'foL': -4, 'fpL': 0},
    leg='ik', **ON, spine=dancer, rig=hand_rig(L='flat', R='lay'), hands=dict(L=floor_at(.27, -.36, fingers=(.5, 0, -1))), gear=matf(-.6, 1.05), camera=(.95, .42, .7))

# butterfly, one hand on the floor, one behind the head, the elbow to the ceiling
def soles_together(self, i, out):
    for k in 'LR':
        ankle, F, pole = out['feet'][k]; out['feet'][k] = (ankle, F @ roll(-SD[k] * 78), pole)
def seated_over(self, i, out):
    soles_together(self, i, out); u = float(np.clip(self.P[i]['go'], 0, 1.05))
    flat_at(self, out, 'L', -.36, -.02, V(-1, 0, .3), V(-.6, .3, -1))
    behind_head(self, out, 'R', (1, .25 + .9 * u, .05))
ex_('kinetic-seated-overhead-stretch', 'Seated Overhead Stretch', 'co',
    [dict(side=10, pside=1, go=0, tilt=1), dict(side=24, pside=6, go=1, tilt=4), dict(side=26, pside=6, go=1, tilt=4)], 8.0, BREATHE,
    {'hip': (0, .112, 0), 'lean': -3, 'bend': 2, 'go': 0,
     'ft': (.048, -.010, .37), 'kn': (1, .10, .15), 'fo': 8, 'fp': 6},
    leg='ik', **ON, spine=seated_over, rig=hand_rig(L='flat', R='lay', overhead=True), hands=dict(L=floor_at(.40, -.02, fingers=(1, 0, .3)), R=on('nape')), gear=lambda g: mat(g, -.6, .75, 1.0), camera=(.25, .24, 1))

# ---------------------------------------------------------------- sitting on a chair
SEAT = dict(hip=(0, .578, -.30), lean=0, fw=.085, fo=8, fz=.11, kn=(.14, .4, 1), bend=2)
def seat(g): chair(g, 0, -.355, h=.45); mat(g, -.7, .35, .7)
# the free palm flat on the back corner of the seat, beside the hip
on_seat = seat_at(.19, -.42, y=.45, fingers=(.8, 0, -.6), spin=60)

def chair_side(self, i, out):
    b, S = self.b, self.S; u = float(np.clip(self.P[i]['go'], 0, 1.05))
    # the free hand holds the side of the seat
    Q = hand_turn(b, 'L', V(-.1, -1, .15), V(1, 0, 0))
    set_hand(out, 'L', V(-.252, .435, -.27) * S, Q, V(-1, .1, -.6))
    sh = shoulder(b, out, 'R'); C = out['chest']
    d = unit(C @ unit(V(.38 - .70 * u, 1, .02))); at = sh + d * (b.arm + .06) * .985
    Q = hand_turn(b, 'R', d + C @ V(-.45 * u, -.1, 0), C @ V(-.2, -1, .25))
    set_hand(out, 'R', at, Q, C @ V(1, .3, -.1))
ex_('kinetic-chair-lower-back-stretch', 'Chair Lower Back Stretch', 'la lb.7',
    [dict(side=9, pside=2, go=0), dict(side=25, pside=3, go=1), dict(side=27, pside=3, go=1)], 8.0, BREATHE,
    {**SEAT, 'hip': (0, .569, -.30), 'go': 0, 'look': 0, 'shL': (0, -.028, 0)}, **ON, spine=chair_side, rig=hand_rig(L='flat', R='lay', overhead=True), hands=dict(L=on_seat), gear=seat, camera=(.2, .16, 1))

# both hands on the back of the head; in the bend the elbows turn down, one of them to the floor inside the knee
def spinal(self, i, out):
    u = float(self.P[i]['fold'])
    for k in 'LR': behind_head(self, out, k, (1 - .3 * u, -.2 * u, .25 + .6 * u))
def fold(s): return dict(lean=85, bend=25, twist=s * 38, pturn=s * 4, look=s * 6, nod=0, fold=1)
def turned(s): return dict(lean=0, bend=4, twist=s * 40, pturn=s * 6, look=s * 8, nod=14, fold=0)
UPR = dict(lean=0, bend=2, twist=0, pturn=0, look=0, nod=14, fold=0)
ex_('kinetic-spinal-stretch', 'Spinal Stretch', 'ub la.6 lb.6 ne.4 tp.4',
    [UPR, turned(-1), fold(-1), UPR, turned(1), fold(1)], 12.0,
    [(0, 0), (.03, 0), (.12, 1), (.16, 1), (.27, 2), (.33, 2), (.47, 3), (.53, 3), (.62, 4), (.66, 4), (.77, 5), (.83, 5), (.97, 0), (1, 0)],
    {**SEAT, 'fw': .21, 'fo': 18, 'kn': (.45, .4, 1)}, **ON, spine=spinal, rig=hand_rig('lay', overhead=True), hands={k: on('nape', elbow=12, x=.055, spin=15) for k in 'LR'}, gear=seat, camera=(.45, .2, 1))

# ---------------------------------------------------------------- standing
STAND = dict(fw=.105, fo=9, drop=.008)

def waist_twist(self, i, out):
    for k in 'LR': on_hip(self, out, k)
def tw(s): return dict(twist=s * 40, pturn=s * 8, look=s * 14)
ex_('kinetic-middle-back-stretch', 'Middle Back Stretch', 'ub co.7 la.6 lb.6',
    [tw(0), tw(-1), tw(-1.05), tw(1), tw(1.05)], 10.0,
    [(0, 0), (.03, 0), (.18, 1), (.40, 2), (.45, 2), (.64, 3), (.86, 4), (.90, 4), (1, 0)],
    STAND, **ON, root='high', spine=waist_twist, rig=hand_rig('flat'), hands={k: on('hip', at=.95, fingers=(0, -.4, 1)) for k in 'LR'}, gear=matf(-.45, .45), camera=(.35, .22, 1))

def lateral(self, i, out):
    u = float(np.clip(self.P[i]['go'], 0, 1.05)); on_hip(self, out, 'L')
    behind_head(self, out, 'R', (.55 - .25 * u, 1, -.05))
ex_('kinetic-standing-lateral-stretch', 'Standing Lateral Stretch', 'co',
    [dict(side=0, pside=0, go=0), dict(side=27, pside=4, go=1), dict(side=29, pside=4, go=1)], 8.0, BREATHE,
    {'fw': .125, 'fo': 11, 'drop': .022, 'go': 0}, **ON, root='high', spine=lateral, rig=hand_rig(L='flat', R='lay', overhead=True), hands=dict(L=on('hip', at=.95, fingers=(0, -.4, 1), spin=60), R=on('nape')), gear=matf(-.45, .45), camera=(.12, .16, 1))

# torso rotation: the gym ball held out in front, the eyes on it
BR = .23
def ball_middle(b, out): return (shoulder(b, out, 'L') + shoulder(b, out, 'R')) / 2 + out['chest'] @ (V(0, -.07, .575) * (b.h / 1.82))
def pressed(b, out, k, at, side, up, dist):
    """The flat hand with palm and fingers on a surface near `at` that looks towards `side`: (grip, turn from the resting hand)."""
    R = turn_hand(b, k, up, side); R, t = lay(b, k, R, at - R @ hand_of(b, k)['o'], side, dist)
    return t, R @ b.p['gripR' + k].T
def ball_hands(self, i, out):
    """A palm on each side of the ball, the fingers to the front."""
    b = self.b; C = out['chest']; c = ball_middle(b, out)
    def ball(x): d = x - c; n = np.linalg.norm(d, axis=1); return n - BR, d / n[:, None]
    for k in 'LR':
        side = C @ V(SD[k], 0, 0); t, Q = pressed(b, out, k, c + side * BR, side, C @ V(-SD[k] * .25, -.05, 1), ball)
        set_hand(out, k, t, Q, C @ V(SD[k] * .6, -1, -.1))
def held_ball(g):
    def mid(i): return (g.at('shoulderL', i) + g.at('shoulderR', i)) / 2 + g.M[i][g.J.index('chest')][:, :3] @ (V(0, -.07, .575) * g.S)
    stability_ball(g, mid, r=BR); mat(g, -.45, .45)
def rt(s): return dict(twist=s * 42, pturn=s * 13, look=s * 3)
ex_('kinetic-torso-rotation', 'Torso Rotation', 'co',
    [rt(-1), rt(1)], 4.4, [(0, 0), (.07, 0), (.43, 1), (.57, 1), (.93, 0), (1, 0)],
    {**STAND, 'nod': 4}, **ON, root='high', spine=ball_hands, rig=hand_rig('flat'), gear=held_ball, camera=(.3, .34, 1))

# fingers laced all the way; from the chest the arms press forward and up, the palms turning from the front to the ceiling
def turn_palms(self, i, out):
    a = np.radians(float(self.P[i]['wa']))
    self.g['hands']['both'] = {**self.g['hands']['both'], 'way': (0, float(np.sin(a)), float(np.cos(a)))}
def press(y, z, wa, **more): return dict(h=(-.19, y, z), wa=wa, **more)
ex_('kinetic-overhead-stretch', 'Overhead Stretch', 'co ch.6 fa.5 la.6 tr.5',
    [press(-.17, .36, 0, bend=1, nod=0), press(.15, .45, 25, bend=0, nod=-1), press(.38, .34, 55, bend=-1, nod=-2), press(.53, .0, 90, bend=-2, nod=-3), press(.54, -.02, 92, bend=-3, nod=-4)], 8.0,
    [(0, 0), (.04, 0), (.15, 1), (.23, 2), (.34, 3), (.46, 4), (.58, 3), (.70, 4), (.76, 3), (.85, 2), (.91, 1), (.98, 0), (1, 0)],
    {**STAND, 'fw': .085, 'lean': -1, 'el': (1, -.2, 0), 'wa': 0}, root='high', arm='ik', spine=turn_palms, hands=dict(both=clasp((0, 1, 0), angle=75)), rig=hand_rig('hook', overhead=True), gear=matf(-.45, .45), camera=(.4, .14, 1))

def palms_together(self, i, out):
    b, S = self.b, self.S; u = float(np.clip(self.P[i]['go'], 0, 1.02)); back = float(self.P[i]['back'])
    C = out['chest']; mid = (shoulder(b, out, 'L') + shoulder(b, out, 'R')) / 2
    at_mid = mid + C @ (((1 - u) ** 2 * V(0, -.12, .28) + 2 * u * (1 - u) * V(0, .22, .48) + u * u * V(0, .585, .02 - .13 * back)) * S)
    up = C @ unit(V(0, 1, -.22 * back * u))
    for k in 'LR':
        sd = SD[k]; side = C @ V(sd, 0, 0)
        def middle(x, side=side): return (x - at_mid) @ side - .001, np.tile(side, (len(x), 1))
        t, Q = pressed(b, out, k, at_mid, side, up, middle)
        set_hand(out, k, t, Q, C @ V(sd * (1 + .8 * (1 - min(u, 1)) ** 2), -.9 * (1 - u) - .1, -.1 - .2 * u))
ex_('kinetic-upward-stretch', 'Upward Stretch', 'sd ch.6 la.6',
    [dict(go=0, back=0, bend=0, nod=0), dict(go=1, back=.7, bend=-6, nod=-5), dict(go=1, back=1, bend=-8, nod=-7)], 7.6,
    [(0, 0), (.05, 0), (.30, 1), (.48, 2), (.60, 2), (.70, 1), (.94, 0), (1, 0)],
    {**STAND, 'fw': .085, 'go': 0, 'back': 0}, **ON, root='high', spine=palms_together, rig=hand_rig('flat', overhead=True), gear=matf(-.45, .45), camera=(1, .14, .7))

# ---------------------------------------------------------------- pyramid: belly down, the hips on top of the ball
def under(g, z, r):
    """A gym ball on the floor, its middle z before the hips, rolling with them."""
    stability_ball(g, lambda i: V(0, r, z + float(g.at('hips', i)[2])), r=r)
def rock(y, z, **more): return dict(hip=(0, y, z), **more)
ex_('kinetic-pyramid', 'Pyramid', 'lb sd.6',
    [rock(.695, -.02, bend=27, nod=-14), rock(.68, .01, bend=30, nod=-10)], 6.0, [(0, 0), (.08, 0), (.48, 1), (.58, 1), (.96, 0), (1, 0)],
    {'lean': 97, 'fz': -.78, 'fw': .085, 'fo': 3, 'fp': 62, 'kn': (.05, -1, .4)}, arm='flat', rig=hand_rig('flat'), hands={k: floor_at(.21, .62) for k in 'LR'},
    gear=lambda g: (under(g, .01, .26), mat(g, -1.15, .95)), camera=(1, .2, .3))

# ---------------------------------------------------------------- lying on the left side, the right arm pulled long overhead
def side_reach(self, i, out):
    b, S = self.b, self.S; u = float(np.clip(self.P[i]['go'], 0, 1.05)); C = out['chest']
    # top (right) arm from bent over the head to long; the left hand, from below, takes its wrist
    sh = shoulder(b, out, 'L'); d = unit(C @ unit(V(.16, 1, .04 + .30 * (1 - u))) + V(0, -.05 - .05 * u, 0))
    wrist = sh + d * (b.upper + b.fore) * (.87 + .126 * min(u, 1))
    Q = hand_turn(b, 'L', d, V(0, -.3, 1))
    set_hand(out, 'L', wrist + Q @ b.grip['L'], Q, C @ V(1, 0, .5))
    across = unit(cross(Y, d)); across = across if across[2] > 0 else -across
    Q2 = hand_turn(b, 'R', unit(across + d * .1), V(0, 1, 0))
    at = wrist - d * .015 * S - Y * .050 * S - across * .012 * S
    set_hand(out, 'R', at, Q2, V(.2, -.4, 1))
ex_('kinetic-side-lying-floor-stretch', 'Side-Lying Floor Stretch', 'la',
    [dict(side=-7, pside=-80, go=0), dict(side=-8.5, pside=-80, go=1), dict(side=-9, pside=-80, go=1)], 8.0, BREATHE,
    {'hip': (0, .16, 0), 'go': 0, 'nod': 0, 'tilt': -40, 'hfR': 62, 'kbR': 78, 'haR': -7, 'hfL': -10, 'kbL': 4, 'haL': -3, 'floor': .018, 'apL': 14, 'apR': 10},
    leg='fk', root='rest', on=('pelvis', 'chest', 'thigh'), **ON, spine=side_reach, rig=hand_rig(L='lay', R='wrap', overhead=True), hands=dict(R=on('wrist', spin=90, at=.8, way=(-1, 0, 0))),
    gear=lambda g: mat(g, -.6, .75, 2.2), camera=(.15, .55, 1))
