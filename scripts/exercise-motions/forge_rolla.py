"""Foam rolling of the legs, roller stick on the shin and roller under the foot.

The mode `smr` (wraps Flow.clear_run) solves every frame before the library runs: the hips (or one foot) go up or down until
the skin lies on the roller, the roller travels half as far as the body (rolling without slipping), and where an elbow or a
hand carries weight the trunk tilts so that the arm reaches from its place on the floor. `python3 motions/check...` does not
know the roller: FORGE_SMR=<folder> while building saves what a measurement needs."""
import os
import numpy as np
from lib import *
from body import cross
import flow as flow_
import shapes
from gear import DARK, STEEL
from sets.forge_props import foam_roller, chair, aim, saved
from sets.forge_hands import floor_at, hand_rig, on

SD = dict(L=-1, R=1)
ARMS = ('upper', 'fore', 'grip')
# hold the start, roll, stay on the tender point, roll to the end, roll back slowly
TIMES = [(0, 0), (.04, 0), (.24, 1), (.36, 1), (.50, 2), (.56, 2), (.94, 0), (1, 0)]
def three(a, b, tender=.55):
    """Start, tender point and end of the way."""
    mid = {k: (tuple(np.array(a[k]) * (1 - tender) + np.array(b[k]) * tender) if isinstance(a[k], tuple) else a[k] * (1 - tender) + b[k] * tender) for k in a}
    return [a, mid, b]

def skin_of(b, keep):
    own = b.rig.weight.argmax(1); names = b.rig.joints
    return np.array([keep(names[o]) for o in own])

def to_axis(q, c, d, half):
    """Distance of points from the axis of a roller; points beyond its ends do not count."""
    v = q - c; along = v @ d; r = np.linalg.norm(v - along[:, None] * d, axis=1)
    return np.where(np.abs(along) < half, r, 9.)

def frame(f, i):
    p = f.P[i]; hips = V(*p['hip']) * f.S; pose = f.pose(i, hips); M, w = f.b.solve(pose)
    for k in 'LR': f.last[i, k] = unit(w['elbow' + k] - w['shoulder' + k])
    return pose, M, w

def elbow_arm(f, i, k, E, w_):
    """The upper arm from the shoulder to the planted elbow E, the forearm on the floor towards w_."""
    p = f.P[i]; b = f.b
    for _ in range(3):
        _, _, w = frame(f, i); u = unit(E - w['shoulder' + k]); d = unit(w_); c = float(np.clip(u @ d, -.999, .999)); el = (c * u - d) / np.sqrt(1 - c * c)
        m = V(SD[k], 1, 1); p['u' + k] = u * m; p['el' + k] = el * m; p['eb' + k] = np.degrees(np.arccos(c))

def solve(f):
    s = f.g['smr']; S = f.S; b = f.b; f.last, f.girdle, f.miss = {}, {}, {}
    d = unit(V(*s.get('axis', (1, 0, 0)))); way = unit(V(*s.get('way', (0, 0, 1)))); r = s.get('r', .075); half = s.get('length', .45) / 2
    mask = skin_of(b, s.get('on', lambda n: not n.startswith(ARMS))); key, at = s.get('lift', ('hip', 1))
    if s.get('stick'): return stick_path(f)
    c0 = None; h0 = None; tilt = s.get('tilt')
    for i, p in enumerate(f.P):
        if i:      # start from the answer of the last frame
            for q in ([key] if key != 'hip' else []) + ([tilt[0]] if tilt else []): p[q] = f.P[i - 1][q]
            if key == 'hip': h = np.array(p['hip'], float); h[1] = f.P[i - 1]['hip'][1]; p['hip'] = h
        move = V(*p[s.get('move', 'hip')]) if s.get('move', 'hip') == 'hip' else V(0, 0, p[s['move']])
        if c0 is None:
            _, M, w = frame(f, i); c0 = s['start'](f, w); h0 = move
        c = c0 + way * (.5 * ((move - h0) * S) @ way); p['roll'] = c
        def get(): return np.array([p['hip'][1] if key == 'hip' else p[key]] + ([p[tilt[0]] / 100] if tilt else []), float)
        def put_(x):
            if key == 'hip': h = np.array(p['hip'], float); h[1] = x[0]; p['hip'] = h
            else: p[key] = x[0]
            if tilt: p[tilt[0]] = x[1] * 100
        def miss(x):      # how far the skin is from the roller, and the shoulder from where the arm wants it
            put_(x)
            if s.get('arms'):
                for k, E, to in s['arms']: elbow_arm(f, i, k, V(*E) * S, V(*to))
            _, M, w = frame(f, i); q = b.rig.pose(M)[mask]; gap = to_axis(q, c, d, half).min() - r + s.get('sink', .003)
            if gap > 1: raise ValueError(f'frame {i}: no skin over the roller')
            out = [gap]
            if tilt:
                _, k, E, far = tilt; out.append(np.linalg.norm(w['shoulder' + k] - V(*E) * S) - (far(b) if callable(far) else far * S))
            return np.array(out)
        x = get(); e = miss(x)
        for it in range(25):
            if np.abs(e).max() < 5e-4: break
            J = np.stack([(miss(x + .01 * u) - e) / .01 for u in np.eye(len(x))], 1); step = -np.linalg.lstsq(J, e, rcond=1e-3)[0]; step = step * min(1, .06 / max(1e-9, np.abs(step).max()))
            for share in (1, .5, .25, .1):
                y = x + share * step; ey = miss(y)
                if np.linalg.norm(ey) < np.linalg.norm(e): break
            x, e = y, ey
        miss(x); gap = e[0]; err = abs(e[1]) if tilt else 0
        if os.environ.get('FORGE_SMR') and (abs(gap) > 2e-3 or err > 8e-3): print(f"smr frame {i}: gap {gap * 1000:.1f} mm, reach {err * 1000:.0f} mm")

_clear = flow_.Flow.clear_run
def clear_run(self, *a, **k):
    if not self.g.get('smr'): return _clear(self, *a, **k)
    solve(self); Ms, Ws, bars = _clear(self, *a, **k)
    if os.environ.get('FORGE_SMR') and not self.g['smr'].get('stick'):
        s = self.g['smr']; np.savez(f"{os.environ['FORGE_SMR']}/{s['id']}-{self.b.sex}.npz", roll=np.array([p['roll'] for p in self.P]), hips=np.array([w['hips'] for w in Ws]), r=s.get('r', .075), half=s.get('length', .45) / 2, d=unit(V(*s.get('axis', (1, 0, 0)))))
    return Ms, Ws, bars
flow_.Flow.clear_run = clear_run

def along(a, b_, t, off=(0, 0, 0)):
    """Where the roller starts: under the point t of the way from joint a to joint b_."""
    return lambda f, w: V(0, .075, 0) * V(0, 1, 0) + (w[a] * (1 - t) + w[b_] * t) * V(1, 0, 1) + V(*off)
def roller(axis=(1, 0, 0), r=.075, length=.45):
    return lambda g: foam_roller(g, lambda i: g.W[i % len(g.W)]['p']['roll'], axis=axis, r=r, length=length)
def both(*gears): return lambda g: [x(g) for x in gears]

def clip(id, name, m, keys, smr, seconds=9.0, gear=None, **kw):
    start = smr['start']; y = smr.get('r', .075); smr['start'] = lambda f, w: start(f, w) * V(1, 0, 1) + V(0, y, 0); smr['id'] = id
    ex(name, m, keys, seconds, TIMES, keys[0], gear=gear or roller(smr.get('axis', (1, 0, 0)), y, smr.get('length', .45)), id=id, smr=smr, **{'root': 'fix', **kw})

# --- sitting, hands on the floor behind the hips -------------------------------------------------------------------------------
SIT = dict(leg='fk', lf='w', rig=hand_rig('flat', overhead=True), camera=(1, .24, .5))
BACKH = dict(R=floor_at(.27, -.40, fingers=(.7, 0, -1), spin=40), L=floor_at(.27, -.40, fingers=(.7, 0, -1), spin=40))
def behind(z): return ('lean', 'R', (.27, .045, z), .525)

# calves: the right leg of the picture on the roller, the other ankle crossed on top; hips forward, the roller goes from above the ankle to below the knee
A = dict(hip=(0, .22, 0), lean=-24, bend=6, nod=14, el=(.35, 0, -1), hfR=92, haR=1, kbR=5, apR=8, hfL=109.3, haL=-12, hrL=0, kbL=16, apL=10)
clip('forge-foam-roll-calves', 'Foam Roll Calves', 'ca', three(A, {**A, 'hip': (0, .22, .36), 'lean': -46}),
     dict(start=along('kneeR', 'ankleR', .78), tilt=behind(-.42)), hands=dict(R=floor_at(.27, -.42, fingers=(.7, 0, -1), spin=40), L=floor_at(.27, -.42, fingers=(.7, 0, -1), spin=40)), **SIT)

# hamstrings: both thighs across the roller, feet in the air, legs together
A = dict(hip=(0, .22, 0), lean=-22, bend=6, nod=14, el=(.35, 0, -1), hf=97, ha=1, kb=10, ap=0)
clip('forge-foam-roll-hamstrings', 'Foam Roll Hamstrings', 'h g.3', three(A, {**A, 'hip': (0, .22, .36), 'lean': -46}),
     dict(start=lambda f, w: along('hipR', 'kneeR', .80)(f, w) * V(0, 1, 1), tilt=behind(-.42)), hands=dict(R=floor_at(.27, -.42, fingers=(.7, 0, -1), spin=40), L=floor_at(.27, -.42, fingers=(.7, 0, -1), spin=40)), **SIT)

# --- face down on the forearms ---------------------------------------------------------------------------------------------------
# quads: both thighs on the roller, knees a little bent, feet in the air
A = dict(hip=(0, .22, -.13), lean=90, bend=-6, nod=-24, hf=-91, ha=2, kb=28, ap=25, tw=180)
ELB = [(k, (SD[k] * .20, .075, .46), (-SD[k] * .12, -.16, 1)) for k in 'LR']
clip('forge-foam-roll-quads', 'Foam Roll Quads', 'q', three(A, {**A, 'hip': (0, .22, .15)}),
     dict(start=lambda f, w: along('hipR', 'kneeR', .38)(f, w) * V(0, 1, 1), arms=ELB, tilt=('lean', 'R', (.20, .075, .46), lambda b: b.upper)), lf='w', leg='fk', rig=hand_rig('flat', overhead=True), hands={k: floor_at(.159, .802, fingers=(-.12, 0, 1), spin=0, elbow=6) for k in 'LR'}, camera=(1, .26, .45))

# adductor: face down, the leg of the picture's right out to the side with the knee bent, the roller along the body under its inner thigh; the body shifts sideways
A = dict(hip=(.13, .20, 0), lean=88, bend=-6, nod=-22, ftR=(.52, -.07, -.30), knR=(1, -.05, .42), apR=30, ftL=(.10, -.13, -.83), knL=(0, -1, .1), apL=40, tw=180)
ELBS = [('L', (-.188, .075, .50), (.20, -.16, 1)), ('R', (.188, .075, .50), (-.20, -.16, 1))]
clip('forge-kinetic-adductor', 'Adductor', 'ad', three(A, {**A, 'hip': (-.13, .20, 0)}),
     dict(start=along('hipR', 'kneeR', .36), axis=(0, 0, 1), way=(1, 0, 0), arms=ELBS, tilt=('lean', 'R', (.188, .075, .50), lambda b: b.upper)), leg='ik', rig=hand_rig('flat', overhead=True), hands={k: floor_at(.121, .837, fingers=(-.20, 0, 1), spin=0, elbow=6) for k in 'LR'}, camera=(.35, .75, -1))

# --- on the side, on one forearm: head to the left of the picture, face to the camera ------------------------------------------
SIDE = dict(leg='fk', lf='w', rig=hand_rig(L='flat', R='lay'), camera=(.25, .24, 1))
def on_side(id, name, m, hip0, hip1, f0, elbow, top, legs, **kw):
    A = dict(hip=(hip0, .24, 0), pside=78, side=0, nod=0, tilt=0, uR=(.30, -.75, .1), elR=(.9, .2, -.2), ebR=75, twR=120, twL=180, **legs, **top)
    clip(id, name, m, three(A, {**A, 'hip': (hip1, .24, 0)}),
         dict(start=f0, axis=(0, 0, 1), way=(1, 0, 0), arms=[('L', (elbow, .075, 0), (0, -.16, 1))], tilt=('pside', 'L', (elbow, .075, 0), lambda b: b.upper)), legR='plant', armR='fk', hands=dict(L=floor_at(-elbow, .344, fingers=(0, 0, 1), spin=0, elbow=6), R=on('thigh', at=.18, way=(1, 0, .4), fingers=(-.2, -1, .3), spin=60)), **SIDE, **kw)

# outer thigh: the lower thigh on the roller from below the hip to above the knee, the other foot planted in front
on_side('forge-kinetic-iliotibial-tract-smr', 'Iliotibial Tract-SMR', 'ab q.3', -.10, .20, along('hipL', 'kneeL', .80), -.455,
        dict(fwR=.11, fzR=.36, foR=20, knR=(.2, .9, .5)), dict(hfL=0, haL=-89, kbL=6, apL=20))
# side of the lower leg: the lower leg on the roller from below the knee to above the ankle, the other leg crossed in front
on_side('forge-kinetic-peroneals-smr', 'Peroneals-SMR', 'ca', -.14, .16, along('kneeL', 'ankleL', .78), -.50,
        dict(fwR=.15, fzR=.34, foR=10, knR=(.2, .9, .5)), dict(hfL=0, haL=-90, kbL=6, apL=5))

# --- roller stick along the outside of the shin: seated, feet on the floor, a fist on each handle ---------------------------------
STICK_R, GRIPS = .026, .185

def stick_path(f):
    """Every frame: the axis of the stick lies on the skin of the shin, `along` of the way from the knee to the ankle; the fists take its ends."""
    S = f.S; b = f.b; mask = skin_of(b, lambda n: n in ('shinR', 'kneeR'))
    for i, p in enumerate(f.P):
        _, M, w = frame(f, i); q = b.rig.pose(M)[mask]; bone = unit(w['ankleR'] - w['kneeR'])
        out = V(.6, .25, 1.); out = unit(out - bone * (out @ bone)); d = unit(cross(out, bone)); d = d if d[0] > 0 else -d
        at = w['kneeR'] + (w['ankleR'] - w['kneeR']) * p['along']; far = .09
        for _ in range(30):
            gap = to_axis(q, at + out * far, d, .11).min() - STICK_R + .003; far -= .8 * gap
            if abs(gap) < 3e-4: break
        c = at + out * far
        for sd, k in ((-1, 'L'), (1, 'R')): p['h' + k] = (c + d * sd * GRIPS) * V(sd, 1, 1) / S

def stick_draw(m):
    """Along y, as aim() wants it."""
    shapes.tube(m, [0, -.235, 0], [0, .235, 0], .008, STEEL)
    for y in np.arange(-.0975, .098, .039):
        shapes.tube(m, [0, y - .017, 0], [0, y + .017, 0], STICK_R - .003, 0x3F5870)
        for a in np.arange(6) * np.pi / 3: x, z = (STICK_R - .0045) * np.cos(a), (STICK_R - .0045) * np.sin(a); shapes.tube(m, [x, y - .016, z], [x, y + .016, z], .0045, 0x6F93B8)
    for s in (-1, 1): shapes.tube(m, [0, s * .135, 0], [0, s * .238, 0], .0155, DARK)

def stick(g):
    first = []
    def place(i):
        l, r = g.grip('L', i), g.grip('R', i); d = unit(r - l); c = (l + r) / 2; w = g.W[i]
        bone = unit(w['ankleR'] - w['kneeR']); way = (c - w['kneeR']) @ bone; first.append(way)
        return rot(d, -np.degrees((way - first[0]) / STICK_R)) @ aim(d), c
    g.carry(saved(stick_draw), place)

A = dict(hip=(0, .112, 0), lean=8, bend=24, nod=10, fwL=.16, fwR=.05, knL=(.6, 1, .2), fzL=.56, fzR=.60, fo=6, fpR=0, kn=(.12, 1, .2), along=.18, hL=(.0, .4, .4), hR=(.3, .4, .4), th=(-1, 0, 0), el=(1, -.7, -.3))
ex('Anterior Tibialis-SMR', 'ca', three(A, {**A, 'along': .72, 'lean': 20, 'bend': 32}), 9.0, TIMES, A, id='forge-kinetic-anterior-tibialis-smr', rig='grip', arm='ik', hand='w', touch=True, root='fix',
   smr=dict(stick=True, id='forge-kinetic-anterior-tibialis-smr'), gear=stick, camera=(1, .3, .5))

# --- a small roller under the arch of the foot, sitting on a chair --------------------------------------------------------------
FOOT_R = .032
A = dict(hip=(0, .56, 0), lean=8, bend=14, nod=22, fw=.085, fo=5, fzL=.40, fzR=.36, kn=(.12, .4, 1), fyR=.06, u=(.14, -1, .3), el=(.6, 0, -1), eb=50, tw=150)
ex('Foot-SMR', 'ca', three(A, {**A, 'fzR': .52}), 9.0, TIMES, A, id='forge-kinetic-foot-smr', root='fix', rig=hand_rig('lay'), hands=dict(R=on('thigh', at=.62), L=on('thigh', at=.62)), camera=(1, .28, .55),
   smr=dict(id='forge-kinetic-foot-smr', r=FOOT_R, length=.22, on=lambda n: n.endswith('R') and n.startswith(('foot', 'toe', 'ball')), lift=('fyR', 1), move='fzR', sink=.002,
            start=lambda f, w: V(w['ankleR'][0], FOOT_R, w['ankleR'][2] + .125)),
   gear=both(roller((1, 0, 0), FOOT_R, .22), lambda g: chair(g, 0, g.W[0]['hips'][2] - .08)))
