"""Foam rolling of the back, the glutes and the upper arm, a roller stick on the neck and a massage ball under a buttock.

The mode `smrb` (wraps Flow.clear_run) solves every frame before the library runs: one value (hip height, or the tip of the
trunk) changes until the skin lies on the roller or ball, which travels half as far as the body (rolling without slipping);
where planted hands carry weight the trunk also leans so that the arms reach them. check.py does not know the roller:
FORGE_SMR=<folder> while building prints and saves what a measurement needs."""
import os
import numpy as np
from lib import *
from body import cross
import flow as flow_
import shapes
from gear import DARK, STEEL
from sets.forge_props import _roller, massage_ball, aim, saved, _sphere, ORANGE
from sets.forge_hands import floor_at, hand_rig, on

# hold the start, roll, stay on the tender point, roll to the end, roll back slowly
TIMES = [(0, 0), (.04, 0), (.24, 1), (.36, 1), (.50, 2), (.56, 2), (.94, 0), (1, 0)]
BALL_R = .035

def three(a, b, tender=.55):
    """Start, tender point and end of the way."""
    mid = {k: (tuple(np.array(a[k]) * (1 - tender) + np.array(b[k]) * tender) if isinstance(a[k], tuple) else a[k] * (1 - tender) + b[k] * tender) for k in a}
    return [a, mid, b]

def skin_of(b, keep):
    own = b.rig.weight.argmax(1); names = b.rig.joints
    return np.array([keep(names[o]) for o in own])

def to_axis(q, c, d, half):
    """Distance of points from the axis of a roller; points beyond its ends do not count. half = 0: from the middle of a ball."""
    v = q - c
    if not half: return np.linalg.norm(v, axis=1)
    along = v @ d; r = np.linalg.norm(v - along[:, None] * d, axis=1)
    return np.where(np.abs(along) < half, r, 9.)

def frame(f, i):
    p = f.P[i]; pose = f.pose(i, V(*p['hip']) * f.S); M, w = f.b.solve(pose)
    for k in 'LR': f.last[i, k] = unit(w['elbow' + k] - w['shoulder' + k])
    return pose, M, w

def solve(f):
    s = f.g['smrb']; S = f.S; b = f.b; f.last, f.girdle, f.miss = {}, {}, {}
    if s.get('stick'): return stick_path(f)
    r = s.get('r', .075); half = s.get('length', .45) / 2; d = unit(V(*s.get('axis', (1, 0, 0))))
    way = V(*s.get('way', (0, 0, 1))); mask = skin_of(b, s.get('on', lambda n: not n.startswith(('upper', 'fore', 'grip'))))
    var, scale = s.get('var', ('hip', 1)); reach = s.get('reach'); c0 = h0 = None
    names = [var] + (['lean'] if reach else []); scales = [scale] + ([100] if reach else [])
    def get(p): return np.array([p['hip'][1] if q == 'hip' else p[q] / k for q, k in zip(names, scales)], float)
    for i, p in enumerate(f.P):
        if i:      # start from the answer of the last frame
            last = get(f.P[i - 1])
        else: last = get(p)
        def put_(x):
            for q, k, v in zip(names, scales, x):
                if q == 'hip': h = np.array(p['hip'], float); h[1] = v; p['hip'] = h
                else: p[q] = v * k
        put_(last); p['hip'] = np.array(p['hip'], float)
        def posed(x):
            put_(x)
            if s.get('before'): s['before'](f, i)
            return frame(f, i)
        if c0 is None:
            _, M, w = posed(get(p)); c0 = s['start'](f, w); h0 = p['hip'].copy()
        c = c0 + way * (.5 * (p['hip'] - h0) * S); p['roll'] = c
        def miss(x):      # how far the skin is from the roller, and the shoulders from where the planted hands want them
            _, M, w = posed(x); q = b.rig.pose(M)[mask]; gap = to_axis(q, c, d, half).min() - r + s.get('sink', .008)
            if gap > 1: raise ValueError(f'frame {i}: no skin over the roller')
            if not reach: return np.array([gap])
            E, far = reach
            return np.array([gap, max(np.linalg.norm(w['shoulder' + k] - V((-1 if k == 'L' else 1) * E[0], E[1], E[2]) * S) for k in 'LR') - far * S])
        x = get(p); e = miss(x)
        for it in range(30):
            if np.abs(e).max() < 4e-4: break
            J = np.stack([(miss(x + .01 * u) - e) / .01 for u in np.eye(len(x))], 1); step = -np.linalg.lstsq(J, e, rcond=1e-3)[0]; step = step * min(1, .06 / max(1e-9, np.abs(step).max()))
            for share in (1, .5, .25, .1):
                y = x + share * step; ey = miss(y)
                if np.linalg.norm(ey) < np.linalg.norm(e): break
            x, e = y, ey
        _, M, w = posed(x); miss(x)
        if os.environ.get('FORGE_SMR'):
            q = b.rig.pose(M); deep = r - to_axis(q, c, d, half); at = deep.argmax()
            floor = skin_of(b, lambda n: not n.startswith(('foot', 'toe', 'ball', 'grip', 'fore')))
            f.__dict__.setdefault('seen', []).append((e[0], deep[at], b.rig.joints[b.rig.weight[at].argmax()], q[floor][:, 1].min(), abs(e[1]) if reach else 0, x[0] * scales[0]))

def report(f, Ms, Ws):
    s = f.g['smrb']; a = f.seen; n = len(a); deep = max(range(n), key=lambda i: a[i][1])
    feet = np.array([[w['ankle' + k] for k in 'LR'] for w in Ws]); hands = np.array([[w['grip' + k] for k in 'LR'] for w in Ws])
    knee = [np.degrees(np.arccos(np.clip(unit(w['kneeR'] - w['hipR']) @ unit(w['ankleR'] - w['kneeR']), -1, 1))) for w in Ws]
    r = s.get('r', .075); d = unit(V(*s.get('axis', (1, 0, 0)))); half = s.get('length', .45) / 2
    real = [(r - to_axis(f.b.rig.pose(Ms[i]), f.P[i]['roll'], d, half)).max() for i in range(n)]
    print('   in the built poses: deepest', round(max(real) * 100, 1), 'cm at frame', int(np.argmax(real)), 'shallowest', round(min(real) * 100, 1), 'hips moved by the run', round(max(np.linalg.norm(Ws[i]['hips'] - V(*f.P[i]['hip']) * f.S) for i in range(n)) * 1000, 1), 'mm')
    print(f"{s['id']} {f.b.sex}: gap {max(abs(v[0]) for v in a) * 1000:.1f} mm, deepest {a[deep][1] * 100:.1f} cm ({a[deep][2]}, frame {deep}), lowest body {min(v[3] for v in a) * 100:.1f} cm, reach {max(v[4] for v in a) * 1000:.0f} mm, "
          f"ankles move {np.ptp(feet, 0).max(1).round(3) * 100} cm, hands {np.ptp(hands, 0).max(1).round(3) * 100} cm, knee {min(knee):.0f}..{max(knee):.0f}, gripy L {hands[:, 0, 1].min():.2f}..{hands[:, 0, 1].max():.2f}, var {min(v[5] for v in a):.2f}..{max(v[5] for v in a):.2f}")

_clear = flow_.Flow.clear_run
def clear_run(self, *a, **k):
    if not self.g.get('smrb'): return _clear(self, *a, **k)
    solve(self); Ms, Ws, bars = _clear(self, *a, **k)
    if os.environ.get('FORGE_SMR') and not self.g['smrb'].get('stick'): report(self, Ms, Ws)
    return Ms, Ws, bars
flow_.Flow.clear_run = clear_run

def along(a, b_, t, off=(0, 0, 0)):
    """Where the roller starts: under the point t of the way from joint a to joint b_."""
    return lambda f, w: (w[a] * (1 - t) + w[b_] * t) * V(1, 0, 1) + V(*off)

def roller(axis=(1, 0, 0), r=.075, length=.45):
    """The shared roller mesh, turned forwards as it travels (forge_props.foam_roller turns it the other way)."""
    d = unit(V(*axis))
    def gear(g):
        ahead = unit(cross(d, Y)); R0 = aim(d, Y)
        def place(i):
            p = g.W[i % len(g.W)]['p']['roll']; way = (p - g.W[0]['p']['roll']) @ ahead
            return rot(d, np.degrees(way / r) * (1 if cross(d, Y) @ ahead > 0 else -1)) @ R0, p
        g.carry(saved(_roller(r, length)), place)
    return gear

def ball_draw(m):
    _sphere(BALL_R, lambda d: ORANGE, 2)(m)
    for axis in (X, Y, Z): shapes.torus(m, [0, 0, 0], axis, BALL_R - .001, .0022, DARK, 32, 4)

def ball(g):
    """The shared massage ball, turned by the way it has rolled."""
    turned = []
    def place(i):
        c = [w['p']['roll'] for w in g.W]
        if not turned:
            R = np.eye(3); turned.append(R)
            for a, b in zip(c, c[1:]):
                v = b - a; far = np.linalg.norm(v)
                if far > 1e-6: R = rot(unit(cross(Y, v)), np.degrees(far / BALL_R)) @ R
                turned.append(R)
        return turned[i % len(c)], c[i % len(c)]
    g.carry(saved(ball_draw), place)

def clip(id, name, m, keys, smr, seconds=9.0, times=TIMES, gear=None, **kw):
    start = smr['start']; y = smr.get('r', .075); mid = V(1, 0, 1) if smr.get('length', .45) == 0 else V(1, 0, 0) if smr.get('axis', (1, 0, 0))[0] == 0 else V(0, 0, 1)      # a roller lies centred under the body
    smr['start'] = lambda f, w: start(f, w) * mid + V(0, y, 0); smr['id'] = id
    ex(name, m, keys, seconds, times, keys[0], gear=gear or roller(smr.get('axis', (1, 0, 0)), y, smr.get('length', .45)), id=id, smrb=smr, **{'root': 'fix', **kw})

# --- on the back over the roller, feet planted, hips off the floor; pushing with the feet moves the body over it -----------------
BACK = dict(leg='plant', af='c', camera=(1, .28, .5))
def lying(hips_y, z, **more): return dict(hip=(0, hips_y, z), lean=-80, fw=.095, fo=8, fz=.56, kn=(.08, 1, .25), **more)

# upper back: hands at the head as in the library's crunches; from the lower edge of the shoulder blades to the top of the shoulders
A = lying(.19, .02, bend=16, nod=20, **HEAD)
clip('forge-foam-roll-upper-back', 'Foam Roll Upper Back', 'ub', three(A, {**A, 'hip': (0, .19, -.18)}), dict(start=along('hips', 'neck', .92), var=('lean', 100)),
     **BACK)

# rhomboids: arms crossed, shoulder blades pulled apart, the weight on one side, then on the other
CROSS = dict(uR=(-.2, -.6, .8), elR=(.15, -.8, .8), ebR=120, uL=(-.2, -.75, .6), elL=(.15, -1, .2), ebL=115, sh=(0, 0, .045))      # a hug: each hand on the other shoulder, one arm over the other
HUG = dict(R=on('chest', at=.90, x=-.14, fingers=(-.6, 1, 0), elbow=10, follow=False), L=on('chest', at=.80, x=-.13, fingers=(-1, .6, -.4), spin=0, elbow=10, follow=False))
A = lying(.19, .02, bend=22, nod=22, pturn=15, **CROSS); B = {**A, 'hip': (0, .19, -.15)}; C = {**A, 'pturn': -15}; D = {**B, 'pturn': -15}
clip('forge-kinetic-rhomboids-smr', 'Rhomboids-SMR', 'ub tr', [A, B, C, D], dict(start=along('hips', 'neck', .98), var=('lean', 100)), seconds=12.0,
     times=[(0, 0), (.04, 0), (.20, 1), (.26, 1), (.42, 0), (.50, 2), (.54, 2), (.70, 3), (.76, 3), (.92, 2), (1, 0)],
     rig=hand_rig('lay', overhead=True), hands=HUG, touch=True, **BACK)

# lower back: the trunk held a little up, arms crossed, the weight a little to one side of the spine
A = lying(.22, .02, bend=38, nod=10, pturn=16, **CROSS)
A.update(lean=-92)
clip('forge-kinetic-lower-back-smr', 'Lower Back-SMR', 'lb', three(A, {**A, 'hip': (0, .22, -.14)}), dict(start=along('hips', 'neck', .59)),
     rig=hand_rig('lay', overhead=True), hands=HUG, touch=True, **BACK)

# --- sitting on the roller or the ball, hands on the floor behind the hips -------------------------------------------------------
BACKH = dict(R=floor_at(.27, -.42, fingers=(.7, 0, -1), spin=40), L=floor_at(.27, -.42, fingers=(.7, 0, -1), spin=40))
HANDS = ((.27, .045, -.42), .515)
SIT = dict(rig=hand_rig('flat', overhead=True), hands=BACKH, camera=(1, .3, .55))
def sitting(y, z, **more): return dict(hip=(0, y, z), lean=-26, bend=10, nod=16, el=(.35, 0, -1), fw=.10, fo=10, fz=.52, kn=(.12, 1, .3), **more)

# whole body roll of the common kind: both buttocks on the roller, both feet planted, from the sit bones to the top of the hips
A = sitting(.24, -.06)
clip('forge-foam-rolling', 'Foam Rolling', 'g h.5', three(A, {**A, 'hip': (0, .24, .12), 'lean': -33}), dict(start=along('hips', 'kneeR', .10), reach=((.27, .045, -.50), .515)),
     **{**SIT, 'hands': {k: floor_at(.27, -.50, fingers=(.7, 0, -1), spin=40) for k in 'LR'}})

# piriformis: one ankle on the other knee, tipped towards the crossed leg
def figure_four(f, i):
    p = f.P[i]; _, _, w = frame(f, i); t = (w['kneeL'] + V(.02, .085, .015) * f.S - w['hips']) / f.S; p['ftR'] = t
A = sitting(.24, -.01, pside=-20, pturn=16, side=14, twist=-10, ftR=(0, .2, .4), knR=(1, .25, .15), arR=10, apR=5, fwL=.085, fzL=.50)
clip('forge-kinetic-piriformis-smr', 'Piriformis-SMR', 'g', three(A, {**A, 'hip': (0, .24, .10), 'lean': -34}),
     dict(start=along('hipR', 'kneeR', .10), reach=HANDS, before=figure_four, on=lambda n: n in ('pelvis', 'thighR')), legR='ik', **{**SIT, 'camera': (1, .35, .8), 'hands': {**BACKH, 'R': floor_at(.30, -.42, fingers=(1, 0, -.5), spin=25)}})

# massage ball under one buttock: small slow circles
A = sitting(.17, -.02, pside=-11, pturn=5)
ROUND = [{**A, 'hip': (x, .17, z)} for x, z in ((0, -.075), (.06, -.015), (0, .045), (-.06, -.015))]
clip('forge-massage-ball-glutes', 'Massage Ball Glute Release', 'g', ROUND, dict(start=lambda f, w: w['hipR'] + V(.01, 0, -.015), way=(1, 0, 1), r=BALL_R, length=0, sink=.008, reach=HANDS, on=lambda n: n in ('pelvis', 'thighR')),
     seconds=6.0, times=[0, .25, .5, .75], flow=True, gear=ball, **{**SIT, 'hands': {**BACKH, 'R': floor_at(.30, -.42, fingers=(1, 0, -.5), spin=25)}})

# --- on the side, head at -x; the arm under the body: brachialis along the trunk, lats long past the head ---------------------------
def on_side(hips_y, x, **more):
    return dict(hip=(x, hips_y, 0), pside=78, side=0, nod=4, tilt=-16, twR=120, ebR=75, uR=(.30, -.75, .1), elR=(.9, .2, -.2), hfL=0, haL=-86, kbL=6, apL=20, fwR=.11, fzR=.36, foR=20, knR=(.2, .9, .5), **more)
SIDE = dict(armL='flat', legL='fk', legR='plant', lf='w', af='c', camera=(.25, .42, 1), hands=dict(R=on('hip', spin=90)))

# brachialis: a side plank on the upper arm, which lies along the body; its outside on the roller, from above the elbow to below
# the shoulder. Hips off the floor; both feet stay where they are and the lower knee bends as the body moves over the roller
FOOT = (.80, .09, .0)
def lower_foot(f, i): f.P[i]['ftL'] = (V(*FOOT) - f.P[i]['hip']) * V(-1, 1, 1)
A = on_side(.30, 0, uL=(.20, -.94, .28), elL=(.84, .10, -.53), ebL=86, twL=90, ftL=(-.835, -.2, 0), knL=(0, .1, 1), arL=0); A['pside'] = 60      # the run finds the lean; it starts from above the roller
clip('forge-kinetic-brachialis-smr', 'Brachialis-SMR', 'bi', three(A, {**A, 'hip': (.08, .30, 0)}),
     dict(start=along('shoulderL', 'elbowL', .57), axis=(0, 0, 1), way=(1, 0, 0), var=('pside', 100), before=lower_foot, on=lambda n: n.endswith('L') and n.startswith('upper')),
     rig=hand_rig('lay', overhead=True), **{**SIDE, 'armL': 'fk', 'legL': 'follow', 'hands': dict(L=on('belly', x=-.06, elbow=8), R=on('hip', spin=90))})

# lats: the roller behind and below the armpit, the trunk turned a little back, the arm long and behind
A = on_side(.235, 0, hL=(.93, 0, -.27), hyL=-70, elL=(.1, .6, -.8), pturn=-22); A['haL'] = -85.3
clip('forge-kinetic-latissimus-dorsi-smr', 'Latissimus Dorsi-SMR', 'la', three(A, {**A, 'hip': (.14, .235, 0)}),
     dict(start=along('shoulderL', 'hips', .13), axis=(0, 0, 1), way=(1, 0, 0), var=('pside', 100), on=lambda n: n in ('chest', 'waist')), rig=hand_rig(L='flat', R='lay', overhead=True), **{**SIDE, 'camera': (-.26, .4, -.97)})

# --- a roller stick behind the neck, standing, a fist on each handle --------------------------------------------------------------
STICK_R, GRIPS = .024, .29

def stick_path(f):
    """Every frame: the stick lies on the skin of the neck, a little to one side, `along` of the way from the root of the neck
    to the skull; the fists take its ends."""
    S = f.S; b = f.b; mask = skin_of(b, lambda n: n in ('neck', 'head', 'chest'))
    for i, p in enumerate(f.P):
        p['hip'] = (0, b.p['hips'][1] / S - .006, b.p['hips'][2] / S)
        pose, M, w = frame(f, i); q = b.rig.pose(M)[mask]; bone = unit(w['head'] - w['neck']) if 'head' in w else unit(pose['head'] @ Y)
        out = pose['chest'] @ V(.05, 0, -1); out = unit(out - bone * (out @ bone)); d = unit(cross(bone, out)); d = d if d[0] > 0 else -d
        at = w['neck'] + bone * p['along'] * S; far = .12
        for _ in range(40):
            gap = to_axis(q, at + out * far, d, .10).min() - STICK_R + .006; far -= .6 * gap
            if abs(gap) < 3e-4: break
        c = at + out * far; p['stickc'] = c
        for sd, k in ((-1, 'L'), (1, 'R')): p['h' + k] = (c + d * sd * GRIPS * np.sqrt(1)) * V(sd, 1, 1) / S
        if os.environ.get('FORGE_SMR') and i % 24 == 0: print('neck', i, p['along'], 'gap', round(gap * 1000, 1), c.round(3), w['neck'].round(3))

def stick_draw(m):
    """Along y, as aim() wants it."""
    shapes.tube(m, [0, -.335, 0], [0, .335, 0], .008, STEEL)
    for y in np.arange(-.078, .079, .039):
        shapes.tube(m, [0, y - .017, 0], [0, y + .017, 0], STICK_R - .003, 0x3F5870)
        for a in np.arange(6) * np.pi / 3: x, z = (STICK_R - .0045) * np.cos(a), (STICK_R - .0045) * np.sin(a); shapes.tube(m, [x, y - .016, z], [x, y + .016, z], .0045, 0x6F93B8)
    for s in (-1, 1): shapes.tube(m, [0, s * .225, 0], [0, s * .338, 0], .0155, DARK)

def stick(g):
    # turned by its way over the neck, which it touches with its front
    c = np.array([(g.grip('L', i) + g.grip('R', i)) / 2 for i in range(len(g.W))]); step = np.diff(c, axis=0); way = np.r_[0, np.cumsum(np.sign(step[:, 1]) * np.linalg.norm(step, axis=1))]
    def place(i):
        i %= len(c); d = unit(g.grip('R', i) - g.grip('L', i)); return rot(d, np.degrees(way[i] / STICK_R)) @ aim(d), c[i]
    g.carry(saved(stick_draw), place)

A = dict(nod=16, along=.085, hL=(.215, 1.6, -.1), hR=(.215, 1.6, -.1), th=(-1, 0, 0), el=(1, -.3, .35))
ex('Neck-SMR', 'ne', three(A, {**A, 'along': .005, 'nod': 22}), 9.0, TIMES, A, id='forge-kinetic-neck-smr', rig='overhead', arm='ik', hand='w', touch=True, root='fix',
   smrb=dict(stick=True, id='forge-kinetic-neck-smr'), gear=stick, camera=(-.8, .25, -.7))
