"""Forge: quadriceps and hip flexor stretches, standing, kneeling, on all fours and lying.

Hands come from sets.forge_hands. The strap round a foot is the hull of that foot's skin, so that it lies on it.
"""
from lib import *
import numpy as np
from body import X, Y, Z, V, unit
from sets.forge_hands import on, floor_at, fist, hand_rig
from sets.forge_props import bench as seat_plank      # not "bench": s_machines would swap the gear for a machine

def q(i, name, muscle, keys, seconds, times, base, **kw):
    ex(name, muscle, keys, seconds, times, base, id='forge-' + i, **{'rig': 'grip', **kw})

SLOW = [(0, 0), (.05, 0), (.28, 1), (.76, 1), (.95, 0), (1, 0)]

# --- standing on the left leg of the picture, the other heel pulled to the buttock
OUT = dict(uL=(.42, -1, .12), elL=(.3, 0, -1), ebL=24, twL=75)
q('quad-stretch', 'Quadriceps Stretch', 'q hf.6',
  [dict(hfR=2, kbR=148, apR=0, lean=-2, shR=(0, -.06, -.06), twist=16, drop=.010), dict(hfR=-5, kbR=159, apR=4, lean=-1, shR=(0, -.02, -.02), twist=7, drop=.006)], 7.0, SLOW,
  {**OUT, 'fwL': .045, 'foL': 4, 'knL': (.02, 0, 1), 'haR': -1, 'arR': -6, 'hrR': 6, 'elR': (1, 0, -.7)},
  root='bal', stand='L', legR='fk', lf='w', rig=hand_rig('lay', R='cup'), hands=dict(R=on('foot', at=.6)), camera=(1, .14, .4))

# --- lying face down, holding the own foot (no partner)
PRONE = dict(lean=90, hip=(0, 0, 0), hf=6, kb=3, ha=3, ap=66, nod=-12)
q('kinetic-lying-prone-quadriceps', 'Lying Prone Quadriceps', 'q hf.6',
  [dict(kbR=152, apR=2, bend=-17, shR=(0, -.04, -.04)), dict(kbR=156, apR=0, bend=-11)], 7.0, SLOW,
  {**PRONE, 'hL': (.14, 0, .66), 'hyL': 80, 'elL': (1, .5, -.2), 'elR': (1, .3, 0), 'hrR': 15, 'twist': 10, 'shR': (0, -.03, -.03), 'floor': .006},
  root='rest', on=('pelvis', 'thigh', 'chest'), leg='fk', armL='flat', af='c', gear=lambda g: g.mat(-1.15, .75), rig=hand_rig('flat', R='cup'), hands=dict(R=on('foot', at=.6), L=floor_at(.16, .66, y=.012, fingers=(-.5, 0, 1))), camera=(1, .3, .35))

# --- lying on the right side: the top leg ('R') is stretched, its own hand holds the instep
SIDE_ = dict(pside=84, uL=(.07, 1, .18), elL=(.2, .3, 1), ebL=112, twL=90, haL=0, floor=.012)
LAY = dict(root='rest', on=('pelvis', 'upperL', 'chest', 'thigh'), leg='fk', gear=lambda g: g.box([0, .006, .10], [2.1, .012, 1.0], 0x6F93B8, .005), camera=(.25, .9, -1))
q('kinetic-on-your-side-quad-stretch', 'On Your Side Quad Stretch', 'q hf.6',
  [dict(hfR=1, kbR=157, lean=-1, twist=14, shR=(0, -.06, -.06)), dict(hfR=-8, kbR=158, lean=-3, twist=8, shR=(0, -.02, -.02))], 7.0, SLOW,
  {**SIDE_, 'uL': (0, 1, .12), 'shL': (0, .03, 0), 'elL': (0, 1, .4), 'ebL': 95, 'twL': 90, 'tilt': 14, 'hfL': 82, 'kbL': 88, 'apL': 20, 'apR': -12, 'arR': -12, 'hrR': 12, 'haR': 0, 'elR': (1, 0, -.7), 'nod': 4}, af='c', rig=hand_rig('flat', R='cup'), hands=dict(R=on('foot', at=.6), L=floor_at(.84, .27, y=.012, fingers=(0, 0, 1))), **LAY)

# --- on all fours: the knees stay where they are, the hip opens as the trunk lifts, one hand holds the foot.
# hfR = lean - 41.5 and hfL = lean + 41.5 in the hold keep the left knee from sliding
FOUR = dict(lean=74, hfL=108, kbL=122, hfR=40, kbR=150, apL=80, apR=-8, haL=3, haR=2, uL=(.12, -.08, .99), elL=(.3, 0, -1), ebL=30, twL=90, nod=-14, pin=(0, .050, 0))
q('kinetic-all-fours-quad-stretch', 'All Fours Quad Stretch', 'q hf.6',
  [dict(hfR=34, kbR=156, hfL=114, kbL=130, side=-9, twist=6, apR=-8, arR=3, haR=14.5, shR=(0, -.065, -.05)), dict(hfR=29, kbR=157, hfL=119, kbL=135, side=-8, twist=4, apR=-1, arR=-16, haR=9)], 7.0, SLOW,
  {**FOUR, 'hrR': -20, 'elR': (1, 0, -.6), 'shR': (0, -.06, -.06), 'bend': -12}, root='pin', at='kneeR', axes=(0, 1, 1), leg='fk', armL='fk', af='c',
  gear=lambda g: g.mat(-.75, 1.0, .80), rig=hand_rig('flat', R='wrap'), hands=dict(R=on('foot', at=.75), L=floor_at(.17, .50, y=.012)), camera=(1, .25, .4))

# --- half locust: the own hand lifts the foot, chest and thigh come off the floor
q('kinetic-one-half-locust', 'One Half Locust', 'q co.3 bi.3 ch.3',
  [dict(kbL=133, hfL=-14, bend=-29, twist=-8, shL=(0, -.032, -.031), apL=1, arL=-10, hrL=11, nod=-12), dict(kbL=122, hfL=-18, bend=-32, twist=-11, shL=(0, -.032, -.05), apL=10, arL=-10, hrL=5, nod=-20)], 7.0, SLOW,
  {**PRONE, 'haL': 3, 'elL': (1, .3, 0), 'hR': (.19, 0, .03), 'hyR': 84, 'elR': (1, .6, 0), 'floor': .006},
  root='rest', on=('pelvis', 'thigh', 'chest'), leg='fk', armR='flat', af='c', gear=lambda g: g.mat(-1.15, .75), rig=hand_rig('flat', L='wrap'), hands=dict(L=on('ankle'), R=floor_at(.24, .02, y=.012, fingers=(0, 0, -1))), camera=(-1, .3, .35))

# --- on the back on a bench: one leg and its arm hang over the side
def long_bench(g): seat_plank(g, 0, -.22, h=.44, length=1.25, face=90)
q('kinetic-on-your-back-quad-stretch', 'On-Your-Back Quad Stretch', 'q hf.6',
  [dict(hfR=-30, kbR=122, haR=31, apR=0, arR=12, hrR=-19, shR=(0, -.05, -.01), twist=5, bend=-5), dict(hfR=-36, kbR=132, haR=29, apR=-10, arR=0, hrR=-18, shR=(0, -.03, 0), twist=0, bend=0)], 7.0, SLOW,
  {'hip': (.05, .578, 0), 'lean': -90, 'nod': 6, 'side': -1, 'ftL': (.06, -.06, .30), 'knL': (.15, 1, .2), 'elR': (1, 0, -.4),
   'uL': (.2, -1, .12), 'elL': (1, 0, -.4), 'ebL': 20, 'twL': 40}, root='fix', leg='fk', legL='ik', af='c', gear=long_bench, rig=hand_rig('lay', R='cup'), hands=dict(R=on('foot', at=.6), L=on('belly', x=.03)), camera=(1, .3, .45))

# --- straps
def foot_frame(g, k, i):
    """Turn and ankle of a foot at frame i."""
    return g.M[i][g.J.index('foot' + k)][:, :3], g.at('ankle' + k, i)
def on_foot(g, k, at):
    """A point given in the axes of the foot (metres from the ankle), at frame i."""
    def f(i): F, a = foot_frame(g, k, i); return a + F @ (V(*at) * g.S)
    return f
def hull_round(g, k, z, gap=.008):
    """The outline of the foot's skin where a strap crosses it z metres before the ankle, a little outside it, in the foot's axes."""
    r = g.b.rig; m = r.weight[:, r.joints.index('foot' + k)] > .6; v = r.rest[m] - g.b.p['ankle' + k]; v = v[np.abs(v[:, 2] - z * g.S) < .018]
    P = sorted(map(tuple, v[:, :2].round(5))); hull = []
    for run in (P, P[::-1]):
        h = []
        for p in run:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) <= 0: h.pop()
            h.append(p)
        hull += h[:-1]
    H = np.array(hull); c = (H.max(0) + H.min(0)) / 2; H = H + gap * (H - c) / np.linalg.norm(H - c, axis=1)[:, None]; H = np.concatenate([H, H[:1]])
    return [V(x, y, z * g.S) for x, y in H]
def foot_loop(g, k, to, z=.105, color=0x5A7391):
    """The strap round the middle of the foot. Returns the point of it nearest to to(i), where the free lengths leave it."""
    ring = hull_round(g, k, z); at = lambda p: (lambda i: (lambda F, a: a + F @ p)(*foot_frame(g, k, i)))
    for a, b in zip(ring, ring[1:]): g.move(1, .030, .007, color, at(a), at(b))
    pts = [at(p) for p in ring]
    return lambda i: min((f(i) for f in pts), key=lambda p: np.linalg.norm(p - to(i)))
def strap_line(g, pts, color=0x5A7391):
    for a, b in zip(pts, pts[1:]): g.move(1, .030, .007, color, a, b)
def tail(g, k, end, color=0x5A7391, length=.09):
    """The free end that comes out of the fist on the side away from the foot."""
    a = lambda i: g.grip(k, i); strap_line(g, [a, lambda i: a(i) + unit(a(i) - end(i) + V(0, -.5, 0) * np.linalg.norm(a(i) - end(i))) * length], color)

# lying on the right side, the strap round the top foot goes over the top shoulder to both fists, one behind the other before the chest
def side_strap(g):
    g.box([0, .006, .10], [2.1, .012, 1.0], 0x6F93B8, .005); top = lambda i: g.M[i][g.J.index('chest')][:, :3] @ V(-.041, .128, -.065) * g.S + g.at('shoulderR', i); foot = foot_loop(g, 'R', top)
    strap_line(g, [foot, top, lambda i: g.grip('R', i), lambda i: g.grip('L', i)]); tail(g, 'L', lambda i: g.grip('R', i))
q('kinetic-quad-stretch', 'Quad Stretch', 'q hf.6',
  [dict(hfR=2, kbR=118), dict(hfR=-14, kbR=146)], 7.0, SLOW,
  {**SIDE_, 'haL': -3, 'hfL': 30, 'kbL': 40, 'apL': 20, 'apR': 0, 'haR': 0, 'nod': 8, 'hR': (-.13, .03, .29), 'hL': (-.3, .02, .47), 'thR': (-.15, .2, .9), 'thL': (.15, -.35, .9), 'elR': (.5, -1, .1), 'elL': (0, -1, .2)},
  root='rest', on=('pelvis', 'upperL', 'chest', 'thigh'), leg='fk', arm='ik', af='c', gear=side_strap, rig='grip', hands=dict(R=fist(), L=fist()), camera=(.35, .9, 1))

# lying face down, the strap round one foot, both hands pull it over the shoulders; knee and hip come off the floor
def prone_strap(g):
    g.mat(-1.15, .75); foot = foot_loop(g, 'R', lambda i: g.mid(i) + V(0, .15, 0))
    for k in 'RL': strap_line(g, [foot, lambda i, k=k: g.grip(k, i)]); tail(g, k, foot)
q('kinetic-intermediate-hip-flexor-and-quad-stretch', 'Intermediate Hip Flexor and Quad Stretch', 'q hf.7',
  [dict(kbR=105, hfR=0, bend=-12, nod=-10), dict(kbR=128, hfR=-13, bend=-24, nod=-16)], 7.0, SLOW,
  {**PRONE, 'apR': 10, 'h': (.12, .17, .0), 'th': (-.49, .75, -.7), 'el': (1, -.3, .5), 'floor': .006},
  root='rest', on=('pelvis', 'thigh', 'chest'), leg='fk', arm='ik', af='c', gear=prone_strap, rig='grip', hands=dict(R=fist(), L=fist()), camera=(1, .32, .35))

# --- rear foot raised on a bench behind, trunk upright
def rear_bench(g): seat_plank(g, 0, -.66, h=.44, length=1.1)
q('kinetic-standing-elevated-quad-stretch', 'Standing Elevated Quad Stretch', 'q hf.6',
  [dict(drop=.020, hip=(0, 0, -.08), ftR=(.10, -.41, -.60)), dict(drop=.052, hip=(0, 0, -.14), ftR=(.10, -.352, -.54))], 7.0, SLOW,
  {'fwL': .058, 'fzL': .06, 'foL': 4, 'knR': (.02, -1, .1), 'fpR': 150, 'foR': 0, 'lean': 2, **HIPS},
  root='bal', stand='L', legR='ik', gear=rear_bench, rig=hand_rig('lay'), hands=dict(R=on('hip'), L=on('hip')), camera=(1, .16, .35))

# --- couch stretch: back knee on the mat at the foot of the bench, shin up against it
def couch(g): g.mat(-.55, .75); seat_plank(g, 0, -.385, h=.41, length=1.1)
q('couch-stretch', 'Couch Stretch', 'g.3 ad.4 hf',
  [dict(hip=(0, .446, -.12), lean=22, hfR=-4), dict(hip=(0, .444, -.07), lean=0, hfR=-10)], 7.5, SLOW,
  {'fzL': .40, 'fwL': .065, 'foL': 3, 'knL': (.1, .2, 1), 'hfR': -8, 'kbR': 156, 'apR': 25, **HIPS},
  root='fix', leg='plant', legR='fk', lf='w', gear=couch, rig=hand_rig('lay'), hands=dict(R=on('hip'), L=on('hip')), camera=(1, .18, .45))

# --- camel: kneeling, hands on the heels, hips forward, head back
q('kinetic-looking-at-ceiling', 'Looking At Ceiling', 'q hf.6 co.4',
  [dict(hf=20, kb=135, lean=-8, bend=-20, nod=-8), dict(hf=0, kb=115, lean=-22, bend=-32, nod=-36)], 7.5, SLOW,
  {'ap': -14, 'ha': 4, 'pin': (0, .050, 0), 'fl': 1, 'hw': (.12, .33, -.42), 'th': (1, 0, 0), 'el': (.2, 0, -1)},
  root='pin', at='knees', leg='fk', lf='w', af='c', gear=lambda g: g.mat(-.75, .45), rig=hand_rig('flat'), hands=dict(R=on('sole', at=.15, fingers=(0, 0, 1)), L=on('sole', at=.15, fingers=(0, 0, 1))), camera=(1, .2, .4))

# --- numbers found by search, so that the hands reach their places with straight wrists ----------------------------------------------
def tune(i, j, d):
    """d: {name: value}; 'a.1' sets one part of a tuple, 'R.at' and 'R.wy1' (the way out of the limb) or 'R.pt0' belong to the hand's contact."""
    e = next(e for e in ALL if e['id'] == 'forge-' + i); spec = e['spec']; key = spec['keys'][j]; hands = spec['modes']['hands']
    for n, v in d.items():
        a, _, c = n.partition('.')
        if a in ('R', 'L') and c:
            h = hands[a] = dict(hands[a])
            if c == 'at': h['at'] = v; continue
            from sets.forge_hands import PLACES
            name, default = ('way', h.get('way') or PLACES[h['place']][4]) if c[:2] == 'wy' else ('point', h.get('point'))
            t = list(default); t[int(c[2])] = v; h[name] = tuple(t)
        elif c: t = list(key.get(a, spec['base'].get(a, spec['base'].get(a[:-1], (0, 0, 0))))); t[int(c)] = v; key[a] = tuple(t)
        else: key[n] = v
TUNED = {
    'couch-stretch': {0: {'kbR': 158, 'apR': 31}},
    'kinetic-all-fours-quad-stretch': {1: {'kbR': 150, 'hfR': 20.5, 'hfL': 103.5, 'kbL': 133, 'lean': 62, 'side': -3.916, 'twist': 26.0, 'bend': 2, 'shR.1': -0.057, 'shR.2': -0.043, 'L.pt0': 0.202, 'L.pt2': 0.85, 'apR': -0.45, 'elR.0': 0.674, 'elR.2': -1.0, 'arR': 18.4, 'hrR': -20.0}, 0: {'hfL': 117, 'kbL': 133, 'kbR': 153.576, 'hfR': 34.0, 'lean': 75.544, 'side': -3.916, 'twist': 24.0, 'shR.1': -0.057, 'shR.2': -0.045, 'apR': -0.895, 'arR': 15.863, 'hrR': -20.0, 'elR.0': 0.071, 'elR.2': -0.647}},
    'kinetic-one-half-locust': {1: {'kbL': 124.046, 'hfL': -12.315, 'bend': -30.819, 'twist': -2.291, 'shL.1': -0.045, 'shL.2': -0.07, 'apL': 3.439, 'R.pt0': 0.23, 'R.pt2': -0.004, 'L.at': 0.866, 'L.wy0': 0.926, 'L.wy1': 0.096, 'L.wy2': 0.721, 'elL.0': 1.0, 'elL.2': -0.067}, 0: {'kbL': 137, 'hfL': -4, 'bend': -22.8, 'elL.0': 1.0, 'elL.2': -.237, 'nod': -10, 'twist': 0.0, 'shL.1': -0.037, 'shL.2': -0.03, 'apL': 1.0}},
    'kinetic-lying-prone-quadriceps': {1: {'kbR': 155, 'hfR': -6, 'bend': -22.0, 'twist': 1.46, 'apR': 25.0, 'arR': -3.032, 'hrR': 19.259, 'shR.1': -0.07, 'shR.2': -0.028, 'elR.0': 1.0, 'elR.2': 1.0}, 0: {'kbR': 151.929, 'hfR': 1.3, 'bend': -19.516, 'twist': 0.0, 'apR': 29.35, 'arR': -12.663, 'hrR': 15.094, 'shR.1': -0.035, 'shR.2': -0.052, 'elR.0': 0.843, 'elR.2': 0.229}},
    'kinetic-on-your-side-quad-stretch': {1: {'kbR': 150.0, 'hfR': -12, 'lean': -3.282, 'twist': 13.447, 'apR': 21.684, 'arR': 0.0, 'hrR': 12.194, 'shR.1': -0.02, 'shR.2': -.026, 'elR.0': 0.742, 'elR.2': -1.0}, 0: {'kbR': 154.0, 'hfR': 0.884, 'lean': -6.776, 'twist': 0.0, 'apR': 27.679, 'arR': -17.78, 'hrR': 20.0, 'shR.1': -0.07, 'shR.2': -0.051, 'elR.0': 0.285, 'elR.2': -0.7}},
    'quad-stretch': {1: {'kbR': 152, 'hfR': -9.0, 'lean': 0, 'twist': 8.516, 'shR.1': -0.02, 'shR.2': -0.003, 'apR': 30.0, 'arR': 12.106, 'hrR': -2.981, 'elR.0': 0.889, 'elR.2': -0.953}, 0: {'kbR': 155.737, 'hfR': 2.732, 'lean': 0.749, 'twist': 10.076, 'shR.1': -0.066, 'shR.2': -0.07, 'apR': 30.0, 'arR': -13.017, 'hrR': 14.267, 'elR.0': 0.804, 'elR.2': -0.05}},
    'kinetic-looking-at-ceiling': {1: {'hf': 0.202, 'kb': 102.5, 'lean': -22.018, 'bend': -33.835, 'sh.2': -0.008, 'sh.1': -0.001, 'ap': 36, 'R.at': 0.155}, 0: {'hf': 17, 'kb': 119, 'lean': -20, 'bend': -32, 'sh.1': -.03, 'sh.2': -.03, 'ap': 36}},
    'kinetic-on-your-back-quad-stretch': {1: {'hfR': -32.3, 'kbR': 132.0, 'haR': 29.7, 'apR': -10, 'arR': 0.0, 'hrR': -25.0, 'shR.1': -0.03, 'shR.2': -0.028, 'side': -1.0, 'twist': 1.4, 'bend': 6, 'elR.0': 0.697, 'elR.2': -0.969}, 0: {'hfR': -31.7, 'kbR': 126.0, 'haR': 28.9, 'apR': 3, 'arR': 12, 'hrR': -14.2, 'shR.1': -0.07, 'shR.2': .03, 'elR.0': 1.0, 'elR.2': -0.4, 'side': 1.8, 'twist': 12, 'bend': 4}},
}
for i, per_key in TUNED.items():
    for j, d in per_key.items(): tune(i, j, d)
