"""Forge's chest, biceps and front-shoulder stretches: a wall, a chair, a ball, a stick, the floor, and arm swings."""
import numpy as np
from lib import *
from gear import WOOD
from sets.forge_hands import on, floor_at, forearm_at, clasp, hand_rig
from sets.forge_props import wall, chair, stability_ball


def stretch(id, name, m, keys, sec=7.0, base={}, **kw):
    """Ease in, hold with one slight breath, ease out. keys: start, held, held at the top of the breath."""
    ex(name, m, keys, sec, [(0, 0), (.06, 0), (.32, 1), (.52, 2), (.72, 1), (.94, 0), (1, 0)], base, id=id, **kw)

def smooth(t): return t * t * (3 - 2 * t)
def track(points, t):
    """Value at t of a loop through (time, value) points, at rest in each of them."""
    for (a, x), (b, y) in zip(points, points[1:]):
        if a <= t <= b: return x + (y - x) * smooth((t - a) / (b - a))
    return points[-1][1]
def sampled(id, name, m, sec, key, base, n=40, **kw): ex(name, m, [key(j / n) for j in range(n)], sec, [j / n for j in range(n)], base, id=id, flow=True, **kw)

# --- at a wall: forearm on it, elbow at shoulder height, the trunk turns away
WALL = .47
def side_wall(g): wall(g, x=WALL + .012, h=2.0, w=.55, mid=-.28)
stretch('forge-chest-stretch', 'Chest Stretch', 'ch', [dict(twist=-2, hip=(.0, 0, 0)), dict(twist=-24, hip=(.0, 0, .035), sh=(0, -.01, -.015)), dict(twist=-27, hip=(.0, 0, .038), sh=(0, -.006, -.017), bend=-3)], 7.0,
        {'fw': .058, 'fo': 6, 'fzR': .13, 'fzL': -.11, 'drop': .012, 'turn': -6, 'u': (.22, -1, .06), 'el': (.3, 0, -1), 'eb': 10, 'tw': 86, 'uR': (1, .02, -.28), 'elR': (0, -1, -.1), 'ebR': 90, 'twR': 90},
        root='high', af='c', rig=hand_rig(L='lay', R='flat'), hands=dict(R=forearm_at((WALL, 1.45, -.14), (-1, 0, 0), (0, 1, 0))), gear=side_wall, camera=(-.75, .22, 1))

# --- on a chair: fists round the lower slat of the backrest behind, the chest goes forward
CH = -.28
GRIPX, GRIPY, GRIPZ = .125, .65, CH - .185
stretch('forge-kinetic-chair-upper-body-stretch', 'Chair Upper Body Stretch', 'sd bi.6 ch.7',
        [dict(hip=(0, .575, -.05), lean=6, bend=4, nod=0), dict(hip=(0, .575, 0), lean=27, bend=-13, nod=-9, sh=(0, -.01, -.025)), dict(hip=(0, .577, .002), lean=28, bend=-15, nod=-9, sh=(0, -.006, -.028))], 7.0,
        {'fw': .10, 'fo': 10, 'fz': .32, 'kn': (.2, .4, 1), 'h': (GRIPX, GRIPY, GRIPZ), 'th': (1, 0, 0), 'el': (.3, 0, -1)},
        root='fix', arm='ik', hand='w', rig='grip', gear=lambda g: chair(g, 0, CH), camera=(1, .25, .55))

# --- with a stick: a wide grip that stays, straight arms. t: angle of the arms from hanging (0) over the front (90) and the top (180) to behind
def arc(t, r=.75): a = np.radians(t); return (-r * np.cos(a), r * np.sin(a))
def stick(g): g.bar(.20, .012, WOOD)
STICK = dict(fw=.04, fo=6, drop=.004, gw=.262, el=(1, 0, 0), th=(-1, 0, 0))
def front_lift(s):
    t = track([(0, 24), (.05, 24), (.42, 201), (.50, 205), (.58, 201), (.95, 24), (1, 24)], s); up = np.clip((t - 120) / 100, 0, 1)
    return dict(bar=arc(t), bend=-7 * up, nod=4 * up)
sampled('forge-kinetic-chest-and-front-of-shoulder-stretch', 'Chest And Front Of Shoulder Stretch', 'ch sd.6', 6.4, front_lift, STICK,
        arm='bar', barf='sh', rig='overhead', gear=stick, camera=(.9, .2, 1))
def swing_pole(d, rest=(.30, -1, 0), pole=(0, 0, -1), roll=0):
    """The elbow direction the upper arm has when it swings from hanging to d by the shortest way, so that the shoulder never wrings."""
    u = lambda v: np.asarray(v, float) / np.linalg.norm(v)
    a, d = u(rest), u(d); v = np.cross(a, d); c = a @ d; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); R = np.eye(3) + K + K @ K / (1 + c)
    p = R @ u(np.asarray(pole, float) - (np.asarray(pole, float) @ a) * a); r = np.radians(roll); return tuple(p * np.cos(r) + np.cross(d, p) * np.sin(r))
def world(s):
    """From behind the hips up behind the back to over the head, and the same way back."""
    t = track([(0, -34), (.08, -34), (.42, -195), (.56, -195), (.92, -34), (1, -34)], s); y, z = arc(t)
    return dict(bar=(y, z), bend=-6 * np.clip(1 - abs(t + 180) / 100, 0, 1), el=swing_pole((.42, y, z), roll=-30))
sampled('forge-kinetic-round-the-world-shoulder-stretch', 'Round The World Shoulder Stretch', 'sd bi.6 ch.7', 7.0, world, {**STICK, 'gw': .275, 'th': (1, 0, 0)},
        arm='bar', barf='sh', rig='overhead', gear=stick, camera=(.9, .2, 1))

# --- on all fours beside the ball: one elbow on top of it, the chest sinks
BALL_R = .265
stretch('forge-kinetic-chest-stretch-on-stability-ball', 'Chest Stretch on Stability Ball', 'ch',
        [dict(lean=88, hf=88, uR=(1, .15, .0), nod=-8), dict(lean=101, hf=101, uR=(1, .64, .0), nod=-14, twist=-4), dict(lean=102, hf=102, uR=(1, .67, .0), nod=-14, twist=-4)], 7.5,
        {'hf': 90, 'kb': 90, 'ap': 62, 'ha': 1, 'h': (.19, 0, .54), 'el': (.5, 0, -1), 'pin': (0, .056, 0), 'elR': (0, .25, -1), 'ebR': 90, 'twR': 165},
        root='pin', at='kneeR', axes=(0, 1, 1), leg='fk', arm='fk', armL='flat', af='w', rig=hand_rig('flat', overhead=True), gear=lambda g: stability_ball(g, (.56, BALL_R, .54), BALL_R), camera=(-.35, .6, 1))

# --- standing, hands on the lower back, the elbows are drawn towards each other
stretch('forge-kinetic-elbows-back', 'Elbows Back', 'ch sd.6',
        [dict(el=(1, 0, -.5), bend=2, sh=(0, 0, 0)), dict(el=(.25, 0, -1), bend=-10, sh=(0, -.012, -.04), nod=3), dict(el=(.2, 0, -1), bend=-12, sh=(0, -.008, -.044), nod=3)], 7.0,
        {'fw': .06, 'fo': 8, 'u': (.45, -1, -.35), 'eb': 85, 'tw': 90}, root='high', af='c', rig=hand_rig('lay'),
        hands=dict(R=on('back', at=.30, x=.07, fingers=(-.35, -1, 0), elbow=8), L=on('back', at=.30, x=.07, fingers=(-.35, -1, 0), elbow=8)), camera=(-.8, .25, -.75))

# --- sitting on the floor, hands behind, the hips slide towards the feet
SIT = dict(fw=.085, fo=8, fz=.45, kn=(.12, 1, .25))
stretch('forge-kinetic-seated-biceps', 'Seated Biceps', 'bi ch.6 sd.6',
        [dict(hip=(0, .115, -.045), lean=-28, bend=7, nod=8), dict(hip=(0, .115, .085), lean=-24, bend=-6, nod=8, sh=(0, -.004, -.022)), dict(hip=(0, .115, .09), lean=-24, bend=-8, nod=8, sh=(0, 0, -.024))], 7.5,
        {**SIT, 'u': (.2, -.8, -.6), 'el': (.2, 0, -1), 'eb': 8}, root='fix', rig=hand_rig('flat'),
        hands=dict(R=floor_at(.25, -.60, fingers=(.45, 0, -1)), L=floor_at(.25, -.60, fingers=(.45, 0, -1))), gear=lambda g: g.mat(-.75, .72), camera=(1, .25, .35))

# --- sitting on the floor, straight arms out to the sides, drawn back
stretch('forge-kinetic-seated-front-deltoid', 'Seated Front Deltoid', 'sd ch.6',
        [dict(uR=(1, -.03, .10), uL=(1, -.03, .10), bend=3), dict(uR=(1, -.05, -.48), uL=(1, -.05, -.48), bend=-8, sh=(0, -.012, -.035)), dict(uR=(1, -.05, -.52), uL=(1, -.05, -.52), bend=-9, sh=(0, -.008, -.038))], 7.0,
        {**SIT, 'fz': .40, 'hip': (0, .115, -.05), 'lean': -4, 'eb': 5, 'tw': 110, 'el': (0, -.3, -1)}, root='fix', af='c', rig=hand_rig('flat', overhead=True), gear=lambda g: g.mat(-.55, .65), camera=(.45, .5, 1))

# --- hands clasped behind the back, the straight arms rise
stretch('forge-kinetic-standing-biceps-stretch', 'Standing Biceps Stretch', 'bi ch.6 sd.6',
        [dict(h=(-.19, -.55, -.23), bend=1), dict(h=(-.19, -.40, -.465), bend=-9, lean=7, sh=(0, -.012, -.035), nod=2), dict(h=(-.19, -.39, -.473), bend=-10, lean=7, sh=(0, -.008, -.038), nod=2)], 7.0,
        {'fw': .06, 'fo': 8, 'el': (.6, 0, -1)}, root='high', arm='ik', af='c', far=.999, rig=hand_rig('hook'), hands=dict(both=clasp((0, -1, -.3))), camera=(1, .22, -.25))

# --- swings
def swing_up(s):
    t = track([(0, -12), (.04, -12), (.17, 95), (.31, -18), (.46, 140), (.61, -22), (.79, 176), (.83, 176), (.99, -12), (1, -12)], s); up = np.clip((t - 90) / 90, 0, 1); a = np.radians(t)
    return dict(u=(.17, -float(np.cos(a)), float(np.sin(a))), bend=-4 * up, nod=-2 * up, drop=.004 + .012 * np.clip(1 - abs(t) / 60, 0, 1))
def swing_wide(s):
    """swing_up with the arms a little out to the sides while they pass the thighs."""
    k = swing_up(s); u = k['u']; return {**k, 'u': (.17 + .15 * float(np.clip(1 - np.degrees(np.arccos(np.clip(-u[1], -1, 1))) / 60, 0, 1)), u[1], u[2])}
sampled('forge-kinetic-dynamic-back-stretch', 'Dynamic Back Stretch', 'la', 5.6, swing_wide, dict(fw=.075, fo=9, eb=5, tw=95, el=(1, 0, -.15)), 48, rig=hand_rig('flat', overhead=True), camera=(1, .18, .55))
def clap(s):
    """Twice: from the hands together in front, wide open, crossed in front, the second time quicker and with the other arm on top."""
    top = .13 if s < .29 or s > .78 else -.13      # which arm is above when they cross
    az = track([(0, -11), (.29, 108), (.56, -15), (.78, 108), (1, -11)], s); a = np.radians(az); c = np.clip((20 - az) / 35, 0, 1); w = np.clip((az - 20) / 88, 0, 1)
    z, x = float(np.cos(a)), float(np.sin(a))
    return dict(uL=(x, top * c, z), uR=(x, -top * c, z), bend=2 - 9 * w, sh=(0, -.008 * w, -.035 * w + .012 * c), nod=2 * w)
sampled('forge-kinetic-dynamic-chest-stretch', 'Dynamic Chest Stretch', 'ch ub.6', 3.6, clap, dict(fw=.075, fo=9, eb=6, tw=90, el=(.2, -1, -.3)), 48, af='c', rig='palm', camera=(.75, .55, 1))
