"""Medicine ball chest pushes and supine throws, the drop push, the push-up depth jump and the heavy bag thrust.
Every frame is keyed here (see throw); the wrapper round Flow.pose lays open palms on the ball or bag (mode `tb`) and keeps a
pivoting foot in place. The ball and bag follow the hands or fly on their own."""
from lib import *
import numpy as np
from flow import Flow, blend, spread, SIDED, ONE
from gear import WOOD, BLUE, FRAME
from body import rot, X, unit, yaw, cross
from sets.forge_props import _bag, saved

BALL, WALL, R = 0x3F5870, 0xDDE2E6, .15
TB = 'ch tr.8 fd.7 sd.5 co.6'
OFF = (.070, .047, .163)      # ball centre from the middle of an open palm: to the little finger, along the fingers, out of the palm
# bw: how far the open palms lie on the ball; fing: where the fingers point; cup: palms turned up; beh: hands turned behind the ball;
# lift: ball centre above the middle of the two hand targets; bag: the right palm lies on the bag, which leans by that angle
# ex: how far the elbow is held at the inside angle `angle` (the hand moves along its line from the shoulder, along aim = (up,
# forward) if given; on the bag only forwards or back, so that the hand keeps its height)
PALMS = dict(bw=1, fing=(0, .5, .85), cup=0, beh=22, lift=0, ex=0, angle=163, aim=(0, 0))

def hand_frame(at, n, a, sd, b, k):
    a = unit(a - n * (a @ n)); side = cross(n, a); return side, a, np.stack([side, a, -n], 1) @ b.p['gripR' + k].T

_pose = Flow.pose
def elbow(self, out, i, k, at, q, on_bag=False):
    """The hand target `at` moved so that the arm has the inside angle `angle` of the key."""
    p, b, S = self.P[i], self.b, self.S; w = float(np.clip(p['ex'], 0, 1))
    if w <= 0: return at
    sh = out['hips'] + out['pelvis'] @ (b.p['waist'] - b.p['hips']) + out['chest'] @ (b.p['shoulder' + k] - b.p['waist'] + out['shoulders'][k])
    off = q(unit(at - sh)) @ b.grip[k]; d = at - off - sh; reach = np.sqrt(b.upper ** 2 + b.fore ** 2 - 2 * b.upper * b.fore * np.cos(np.radians(p['angle'])))
    if on_bag: to = V(d[0], d[1], np.sqrt(max(.01, reach ** 2 - d[0] ** 2 - d[1] ** 2)))
    else:
        u = V(0, *p['aim']) if np.any(np.abs(p['aim']) > 1e-3) else d * V(0, 1, 1)
        to = V(d[0], 0, 0) + unit(u) * np.sqrt(max(.01, reach ** 2 - d[0] ** 2))
    return at + (to - d) * w

def _tb_pose(self, i, hips):
    out = _pose(self, i, hips)
    if not self.g.get('tb'): return out
    p, b, S = self.P[i], self.b, self.S
    for sd, k in ((-1, 'L'), (1, 'R')):      # a raised heel goes round the ball of the foot, which stays where it is
        if self.leg[k] == 'plant':
            ankle, F, pole = out['feet'][k]; flat = V(0, 0, b.ball[2] - b.p['ankle' + k][2])
            out['feet'][k] = (ankle - (F @ V(0, -b.p['ankle' + k][1], 0)) * V(1, 0, 1) + flat - yaw(sd * p['fo' + k]) @ flat, F, pole)
    if 'bag' in p:
        at, q, el = out['hands']['L']; f = np.radians(p['bag']); n = V(0, np.sin(f), np.cos(f))
        Q = hand_frame(at, n, unit(V(-.65, np.cos(f), -np.sin(f))), -1, b, 'L')[2]      # fingers turned outwards
        out['hands']['L'] = (elbow(self, out, i, 'L', at, lambda axis: Q, True), lambda axis: Q, el)
        return out
    w = float(np.clip(p.get('bw', 0), 0, 1))
    if w > 0:
        C = (out['hands']['L'][0] + out['hands']['R'][0]) / 2 + V(0, p['lift'] * S, 0); c, h = np.radians(p['cup']), np.radians(p['beh'])
        for sd, k in ((-1, 'L'), (1, 'R')):
            at, q, el = out['hands'][k]; n = V(-sd * np.cos(c) * np.cos(h), np.sin(c), np.cos(c) * np.sin(h))
            side, a, Q = hand_frame(at, n, np.array(p['fing'], float), sd, b, k); to = C + side * (sd * OFF[0]) - a * OFF[1] - n * OFF[2]
            out['hands'][k] = (at + (to - at) * w, (lambda q, Q: lambda axis: blend(q(axis), Q, w))(q, Q), el)
    for k in 'LR':
        at, q, el = out['hands'][k]; out['hands'][k] = (elbow(self, out, i, k, at, q), q, el)
    return out
Flow.pose = _tb_pose

def centre(g, i):
    """Where the ball lies in the two hands."""
    out = []
    for sd, k in ((-1, 'L'), (1, 'R')):
        side, a, back = g.M[i][g.J.index('grip' + k)][:, :3].T; out.append(g.grip(k, i) - side * (sd * OFF[0]) + a * OFF[1] - back * OFF[2])
    return (out[0] + out[1]) / 2

def travel(t, speed):
    """Way of the ground at t, for a speed that runs straight between the (second, m/s) knots."""
    T, v = np.array(speed, float).T; x = np.linspace(0, T[-1], 2000); y = np.interp(x, T, v); d = np.concatenate([[0], np.cumsum((y[1:] + y[:-1]) / 2 * np.diff(x))])
    return np.interp(t, x, d)


def throw(name, id, m, sec, steps, base, gear, feet=None, speed=None, **kw):
    """steps: (seconds, key pose). Every frame is made here by a monotone cubic through the keys, so that the movement
    flows through them and a foot or hand that two keys leave in place stays there."""
    full = [{**{k + s: v for k, v in SIDED.items() for s in 'LR'}, **ONE, **spread(base), **spread(k)} for _, k in steps]
    T = np.array([t for t, _ in steps], float); n = round(sec * 30); at = np.arange(n) / 30
    T3 = np.concatenate([T - sec, T, T + sec]); curves = {}
    for q in full[0]:
        if full[0][q] is None or isinstance(full[0][q], (bool, str)): continue
        v = np.array([k[q] for k in full], float); v3 = np.concatenate([v, v, v]); h = np.diff(T3).reshape(-1, *[1] * (v.ndim - 1)); d = np.diff(v3, axis=0) / h
        a, b = d[:-1], d[1:]; slope = np.zeros_like(v3); slope[1:-1] = np.where(a * b > 0, 2 * a * b / np.where(a + b == 0, 1, a + b), 0)
        i = np.searchsorted(T3, at, 'right') - 1; w = (T3[i + 1] - T3[i]).reshape(-1, *[1] * (v.ndim - 1)); x = (at - T3[i]).reshape(w.shape) / w
        curves[q] = (2 * x ** 3 - 3 * x ** 2 + 1) * v3[i] + (x ** 3 - 2 * x ** 2 + x) * w * slope[i] + (3 * x ** 2 - 2 * x ** 3) * v3[i + 1] + (x ** 3 - x ** 2) * w * slope[i + 1]
    for k, (z, moves) in (feet or {}).items():      # moves: (leaves, lands, where to, how high)
        way = travel(at, speed) if speed else 0 * at; fz = np.zeros(n); fy = np.zeros(n); fp = curves['fp' + k].copy()
        t0, z0 = 0, z
        for a, b, to, high in moves + [(sec, sec, None, 0)]:
            down = (at >= t0) & (at < a); fz[down] = z0 - (way[down] - np.interp(t0, at, way))
            if to is None: break
            here = z0 - (np.interp(a, at, way) - np.interp(t0, at, way)); air = (at >= a) & (at < b); u = (at[air] - a) / (b - a)
            fz[air] = here + (to - here) * u * u * (3 - 2 * u); fy[air] = high * np.sin(np.pi * u) ** .8; fp[air] = np.maximum(fp[air], 22 * np.sin(np.pi * u)); t0, z0 = b, to
        curves['fz' + k], curves['fy' + k], curves['fp' + k] = fz, fy, fp
    keys = [{q: (float(c[j]) if c.ndim == 1 else tuple(c[j])) for q, c in curves.items()} for j in range(n)]
    ex(name, m, keys, sec, [j / n for j in range(n)], base, flow=True, gear=gear, id=id, **kw)

def ball(sec, flights, wall=None, held=None, wide=1.2, high=2.0):
    """A medicine ball that is in the hands except during `flights`: (leaves, [(second, point, 'air' or 'roll'), ...]).
    The last point of a flight is None: the hands, at that second. A flight may run past the end of the loop."""
    def g_(g):
        n = g.n - 1
        def hands(i): return held(g, i, i / n * sec) if held else centre(g, i)
        grid = lambda t: round(t / sec * n) * sec / n      # a bounce falls on a stored pose
        def at(i):
            t = i / n * sec
            for t0, legs in flights:
                t0 = grid(t0); legs = [(grid(b), B, kind) for b, B, kind in legs]; end = legs[-1][0]; u = t if t > t0 else t + sec
                if not t0 < u < end: continue
                a, A = t0, hands(round(t0 / sec * n) % n)
                for b, B, kind in legs:
                    B = hands(round(b / sec * n) % n) if B is None else np.array(B, float) * g.S
                    if u <= b:
                        s = (u - a) / (b - a); p = A + (B - A) * s
                        if kind == 'air': p = p + V(0, 4.905 * (b - a) ** 2 * s * (1 - s), 0)
                        elif kind == 'roll': p = A + (B - A) * (1 - (1 - s) ** 1.7)
                        return p
                    a, A = b, B
            return hands(i)
        g.move(2, 2 * R, 2 * R, BALL, lambda i: at(i) - V(0, R, 0), lambda i: at(i) + V(0, R, 0))
        if wall is not None: g.box([0, high * g.S / 2, wall * g.S + .03], [wide, high * g.S, .05], WALL)
    return g_

# --- kneeling chest pushes. The knees stay put; th: how far the hips are in front of them, in degrees
def kneel(th, lean, **m): return dict(lean=lean, hf=lean - th, kb=90 - th, **m)
def two(h, **m): return dict(h=h, fl=0, **m)
CHESTH = two((-.075, -.13, .30), bw=1); OUT = two((-.075, .03, .60), bw=1); READY = two((-.07, -.02, .48), bw=1)
FLOORH = dict(h=(.02, -.45, .25), fl=1, bw=0, el=(.8, .1, -.6), th=(-1, 0, 0))
def hands_at(z, x=.25): return {**FLOORH, 'hw': (x, 0, z)}
KNEEL = dict(PALMS, pin=(0, .056, 0), ha=0, ap=75, th=(-.35, 1, 0), el=(.75, -.75, -.25), hw=(.25, 0, .78), nod=-8)
KN = dict(tb=True, root='pin', at='knees', leg='fk', arm='mix', palm=True, rig='palm-flat', fast=True, camera=(1, .2, .24))
TALL = {**kneel(-2, 4), **CHESTH}
LOAD = {**kneel(-30, 28), **two((-.075, -.15, .29), bw=1), 'nod': -18}
GO = {**kneel(12, 24), **two((-.075, .02, .48), bw=1), 'nod': -14}
REL = {**kneel(28, 36), **OUT, 'nod': -16, 'ex': 1, 'angle': 161}
LONG = {**kneel(36, 42), **OUT, 'nod': -18, 'ex': 1, 'angle': 168}
FALL = {**kneel(46, 50), **hands_at(.82), 'fl': .6, 'nod': -20}
LAND = {**kneel(57, 60), **hands_at(.82), 'nod': -22}
LOWEST = {**kneel(74, 76), **hands_at(.82), 'nod': -26}
PUSH = {**kneel(55, 58), **hands_at(.82), 'nod': -20}

# single response: one full effort, caught on the hands, up again; the ball has rolled back and is picked up
REACH = {**kneel(-38, 68), **two((-.075, -.43, .29), bw=1, fing=(0, -.6, .8)), 'nod': -20, 'el': (.8, -.3, -.5)}
Z = 2.1
throw('Chest Push (single response)', 'forge-kinetic-chest-push-single-response', TB, 6.0, [
    (0, TALL), (.35, TALL), (.85, LOAD), (1.08, GO), (1.22, REL), (1.32, LONG), (1.46, FALL), (1.58, LAND), (1.85, LOWEST), (2.2, LOWEST),
    (2.65, PUSH), (3.0, {**kneel(5, 25), **two((-.04, -.30, .30), bw=0), 'nod': -10}), (3.45, {**kneel(-20, 45), **two((-.05, -.38, .34), bw=.5, fing=(0, -.6, .8))}),
    (4.0, REACH), (4.3, REACH), (5.0, {**kneel(-12, 20), **two((-.075, -.22, .30), bw=1)}), (5.55, TALL)], KNEEL,
    ball(6.0, [(1.22, [(1.47, (0, .95, Z - R), 'air'), (1.92, (0, R, 1.85), 'air'), (2.3, (0, R, 1.70), 'air'), (4.0, (0, R, .46), 'roll'), (4.15, None, 'roll')])], wall=Z), **KN)

# multiple response: up again at once, the rebound comes back into the hands
throw('Chest Push (multiple response)', 'forge-kinetic-chest-push-multiple-response', TB, 2.6, [
    (0, {**kneel(-4, 6), **READY}), (.22, TALL), (.45, LOAD), (.64, GO), (.76, REL), (.86, LONG), (.97, FALL), (1.07, LAND), (1.27, LOWEST), (1.50, PUSH),
    (1.80, {**kneel(12, 22), **two((-.05, -.14, .42), bw=1)}), (2.07, {**kneel(-6, 8), **READY}), (2.35, {**kneel(-6, 7), **READY})], KNEEL,
    ball(2.6, [(.76, [(1.05, (0, 1.40, Z - R), 'air'), (1.60, (0, R, 1.50), 'air'), (2.07, None, 'air')])], wall=Z), **KN)

# --- standing chest pushes. Hips at hip=(0, height, forward), the feet where fz and fy put them
def shoulder(hip, lean): return np.array([0, hip[1] + .49 * np.cos(np.radians(lean)), hip[2] + .49 * np.sin(np.radians(lean))])
def reach(hip, lean, p, x=.075, **m):
    """Both hands `x` inwards of the shoulders, at the height and place (p: up, forward) of the room."""
    s = shoulder(hip, lean); return dict(h=(-x, p[0] - s[1], p[1] - s[2]), fl=0, **m)
def st(z, y, lean, hands, L=None, R_=None, **m):
    """A standing pose. L, R_: (fz, fy, fp) of the feet."""
    out = dict(hip=(0, y, z), lean=lean, **hands, **m)
    for k, f in (('L', L), ('R', R_)):
        if f: out.update({f'fz{k}': f[0], f'fy{k}': f[1], f'fp{k}': f[2]})
    return out

def both(*a, **k): r = reach(*a, **k); h = r.pop('h'); return dict(r, hL=h, hR=h)
# from a three point stance: the ball lies in front, one hand on the floor, two steps and the release
B0 = .34
SP = (0, .62, -.42)
rest_hand = dict(hL=(.0, -.40, .10), flL=1, bw=0, hwL=(.20, 0, .06), elL=(.6, .2, -1), thL=(-1, 0, 0))
free_hand = dict(hR=(.09, -.12, -.36), flR=0, elR=(.6, .7, -.6), thR=(-.3, -.3, 1))
STANCE = st(SP[2], SP[1], 93, {**rest_hand, **free_hand}, L=(-.66, 0, 46), R_=(-.24, 0, 4), nod=-32)
GRAB = st(-.34, .60, 84, reach((0, .60, -.34), 84, (.19, B0), x=.07, th=(-.6, .1, 1), el=(.9, -.1, -.4)), bw=1, fing=(0, -.7, .7), beh=0, L=(-.66, 0, 46), R_=(-.24, 0, 4), nod=-30)
def chest(z, y, lean, fwd=.27, down=.14, **k): s = shoulder((0, y, z), lean); return st(z, y, lean, both((0, y, z), lean, (s[1] - down, s[2] + fwd), th=(-.35, 1, 0), el=(.8, -.7, -.2)), **k)
def push(z, y, lean, up, fwd, **k): s = shoulder((0, y, z), lean); return st(z, y, lean, both((0, y, z), lean, (s[1] + up, s[2] + fwd), th=(-.35, 1, 0), el=(.8, -.6, 0)), **k)
def relaxed(z, y, lean, **k): s = shoulder((0, y, z), lean); return st(z, y, lean, reach((0, y, z), lean, (s[1] - .40, s[2] + .22), x=.02, th=(-.3, .4, 1), el=(.6, -.2, -1)), bw=0, **k)
ST = dict(PALMS, fw=.085, fo=8, kn=(.2, 0, 1), th=(-.35, 1, 0), el=(.8, -.7, -.2), hw=(.20, 0, 0), fl=0, nod=-6)
SK = dict(tb=True, root='fix', arm='mix', palm=True, rig='palm-flat', fast=True, camera=(1, .18, .24))
W3 = 2.3
throw('Chest Push from 3 point stance', 'forge-kinetic-chest-push-from-3-point-stance', TB + ' q.6 g.6', 5.6, [
    (0, STANCE), (.75, STANCE), (1.02, GRAB),
    (1.20, chest(-.26, .72, 52, fwd=.34, down=.20, L=(-.42, .12, 25), R_=(-.24, 0, 8))),
    (1.38, chest(-.10, .80, 34, L=(.02, 0, 0), R_=(-.24, 0, 30))),
    (1.55, chest(.02, .85, 24, L=(.02, 0, 4), R_=(.10, .14, 30))),
    (1.72, push(.20, .94, 20, .12, .58, L=(.02, 0, 28), R_=(.44, 0, 4), ex=1, angle=161)),
    (1.84, push(.25, .92, 23, .10, .58, L=(.03, .01, 30), R_=(.44, 0, 2), ex=1, angle=168)),
    (1.98, push(.28, .90, 26, .06, .56, L=(.04, .03, 32), R_=(.44, 0, 0))),
    (2.45, relaxed(.20, .92, 8, L=(.02, 0, 0), R_=(.44, 0, 0))),
    (2.75, relaxed(.08, .91, 6, L=(-.30, .10, 10), R_=(.44, 0, 0))),
    (3.05, relaxed(-.08, .90, 8, L=(-.30, 0, 0), R_=(.10, .10, 5))),
    (3.35, relaxed(-.24, .89, 10, L=(-.50, .08, 10), R_=(-.24, 0, 0))),
    (3.65, relaxed(-.36, .86, 20, L=(-.66, 0, 20), R_=(-.24, 0, 0))),
    (4.30, st(-.42, .72, 62, {**rest_hand, 'flL': 0, 'hL': (-.02, -.50, .10), **free_hand, 'hR': (.07, -.32, -.20)}, L=(-.66, 0, 42), R_=(-.24, 0, 4), nod=-24)),
    (4.85, STANCE), (5.3, STANCE)], ST,
    ball(5.6, [(1.72, [(1.98, (0, 1.20, W3 - R), 'air'), (2.45, (0, R, 1.75), 'air'), (2.80, (0, R, 1.45), 'air'), (4.55, (0, R, B0), 'roll'), (6.55, (0, R, B0), 'roll'), (6.62, None, 'roll')])], wall=W3),
    feet={'L': (-.66, [(1.04, 1.36, .02, .12), (2.45, 2.75, -.30, .07), (3.12, 3.42, -.50, .07), (3.82, 4.18, -.66, .07)]),
          'R': (-.24, [(1.42, 1.70, .44, .13), (2.78, 3.08, .10, .07), (3.46, 3.78, -.24, .07)])}, stand='', **SK)

# a return pass: wait in the stance, step in, catch with both hands and send it straight back
AZ = -.10
READY2 = st(AZ, .80, 30, reach((0, .80, AZ), 30, (1.04, .46)), L=(-.20, 0, 10), R_=(.06, 0, 0))
W4 = 2.0
throw('Return Push from Stance', 'forge-kinetic-return-push-from-stance', 'sd ch.9 tr.8 fd.5 co.4 q.4', 2.0, [
    (0, push(.14, .84, 22, -.02, .50, L=(-.20, 0, 30), R_=(.40, 0, 0))),
    (.18, chest(.08, .80, 24, fwd=.25, L=(-.20, 0, 30), R_=(.40, 0, 0))),
    (.34, chest(.12, .82, 20, L=(-.20, 0, 28), R_=(.40, 0, 0))),
    (.52, push(.24, .90, 20, .06, .57, L=(-.20, 0, 36), R_=(.40, 0, 0), ex=1, angle=161)),
    (.62, push(.26, .89, 21, .05, .57, L=(-.20, .01, 36), R_=(.40, 0, 0), ex=1, angle=168)),
    (.74, push(.26, .89, 22, .03, .56, L=(-.20, .02, 36), R_=(.40, 0, 0), ex=.8, angle=165)),
    (.95, st(.08, .85, 24, reach((0, .85, .08), 24, (1.04, .50)), L=(-.20, 0, 10), R_=(.30, .07, 6))),
    (1.18, READY2), (1.36, READY2),
    (1.60, st(.00, .84, 27, reach((0, .84, .0), 27, (1.10, .54)), L=(-.20, 0, 16), R_=(.24, .10, 8))),
    (1.82, push(.10, .85, 24, .0, .52, L=(-.20, 0, 30), R_=(.40, .02, 0)))], ST,
    ball(2.0, [(.52, [(.80, (0, 1.50, W4 - R), 'air'), (1.40, (0, R, 1.40), 'air'), (2.00, None, 'air')])], wall=W4),
    feet={'L': (-.20, []), 'R': (.40, [(.80, 1.14, .06, .08), (1.46, 1.90, .40, .10)])}, stand='', **SK)

# the run release: ball low, two steps, push it far forward, sprint after it and pick it up. The runner stays, the ground goes back
SPEED = [(0, 0), (.6, 0), (1.0, 1.2), (1.5, 2.6), (2.5, 2.6), (3.2, 0), (5.2, 0)]
STEP = travel(5.2, SPEED) / 10      # distance of the floor marks: a whole number of them passes in one loop
def low(z, y, lean, **k): return st(z, y, lean, reach((0, y, z), lean, (.62, z + .50), th=(-.35, .6, 1), el=(.9, -.3, -.4)), fing=(0, -.5, .85), bw=1, **k)
def pump(front):
    f, b = (.0, -.14, .34), (.03, -.46, -.20); l, r = (f, b) if front == 'L' else (b, f); up, back = (-.2, 1, .1), (-.2, .15, 1); tl, tr = (up, back) if front == 'L' else (back, up)
    return dict(hL=l, hR=r, thL=tl, thR=tr, flL=0, flR=0, el=(.35, -.35, -1))
def run(y, lean, arm): return st(0, y, lean, pump(arm), bw=0, fpL=8, fpR=8)
BEGIN = low(0, .76, 44, fpL=0, fpR=0)
PICK = st(0, .56, 70, reach((0, .56, 0), 70, (.17, .55), x=.07, th=(-.6, .1, 1), el=(.9, -.1, -.4)), bw=1, fing=(0, -.7, .7), beh=0, nod=-24, fpL=18, fpR=0)
def run_ball(g):
    n = g.n - 1; sec = 5.2; frame = lambda t: round(t / sec * n); tr, tc = frame(1.333) * sec / n, frame(3.70) * sec / n
    def at(i):
        t = i / n * sec
        if not tr < t < tc: return centre(g, i)
        p0, p1 = centre(g, frame(tr)), centre(g, frame(tc)); gone = travel(t, SPEED) - travel(tr, SPEED); end = travel(tc, SPEED) - travel(tr, SPEED)
        t1 = (1.9 + np.sqrt(1.9 ** 2 + 4 * 4.905 * (p0[1] - R))) / 9.81; t1 = frame(tr + t1) * sec / n - tr      # first bounce
        u = t - tr; z1 = p0[2] + 3.2 * t1; T2 = frame(tr + t1 + .36) * sec / n - tr - t1; z2 = z1 + 1.8 * T2; last = p1[2] + end; rest = t1 + T2 + 2 * (last - z2) / 1.6      # rolls on slower than it bounced, and dies
        if u < t1: y = p0[1] + (R - p0[1]) * u / t1 + 4.905 * u * (t1 - u); z = p0[2] + 3.2 * u
        elif u < t1 + T2: v = u - t1; y = R + 4.905 * v * (T2 - v); z = z1 + 1.8 * v
        elif u < rest: s = (u - t1 - T2) / (rest - t1 - T2); y = R; z = z2 + (last - z2) * (1 - (1 - s) ** 2)
        else: w = float(np.clip((t - 3.45) / (tc - 3.45), 0, 1)); y = R + (p1[1] - R) * w; z = last
        return V(p0[0] + (p1[0] - p0[0]) * u / (tc - tr), y, z - gone)
    g.move(2, 2 * R, 2 * R, BALL, lambda i: at(i) - V(0, R, 0), lambda i: at(i) + V(0, R, 0))
    for j in range(8):
        z = lambda i, j=j: -1.4 * g.S + (j * STEP - travel(i / n * sec, SPEED)) % (8 * STEP)
        g.rod(lambda i, z=z: V(-.34, .004, z(i)), lambda i, z=z: V(.34, .004, z(i)), .006, 0xC9CED3)
throw('Chest Push with Run Release', 'forge-kinetic-chest-push-with-run-release', TB + ' q.6 g.6 ca.4', 5.2, [
    (0, BEGIN), (.55, BEGIN),
    (.85, chest(0, .82, 30, fwd=.33, down=.24, fpL=0, fpR=10)),
    (1.08, chest(0, .86, 24, fpL=20, fpR=4)),
    (1.333, push(0, .90, 20, .08, .56, fpL=34, fpR=0, ex=1, angle=162)),
    (1.45, st(0, .86, 18, reach((0, .86, 0), 18, (1.20, .48), x=.0), bw=0, fpL=10, fpR=10, ex=1, angle=170)),
    (1.76, run(.87, 18, 'L')), (2.08, run(.87, 18, 'R')), (2.40, run(.87, 17, 'L')), (2.73, run(.86, 14, 'R')),
    (3.05, st(0, .84, 20, reach((0, .84, 0), 20, (.90, .30), x=.0), bw=0, fpL=6, fpR=0)),
    (3.60, PICK), (3.75, PICK), (4.35, low(0, .76, 46, fpL=0, fpR=0)), (4.75, BEGIN)], ST,
    run_ball, speed=SPEED,
    feet={'L': (-.08, [(.60, .86, .32, .12), (1.34, 1.60, .34, .20), (1.94, 2.24, .34, .22), (2.56, 2.88, .20, .14), (3.92, 4.20, -.08, .07)]),
          'R': (.08, [(.96, 1.22, .38, .13), (1.64, 1.92, .34, .22), (2.26, 2.54, .34, .22), (2.92, 3.20, .10, .09), (4.26, 4.54, .08, .05)])},
    stand='', **SK)

# --- lying on the back, the knees bent, the feet flat on the floor
HIP = (0, .15, .0)
LIE_ = dict(PALMS, beh=0, hip=HIP, lean=-88, fw=.075, fo=8, fz=.46, kn=(.12, 1, .2), nod=8, th=(-.4, .2, -1), el=(1, -.5, .3))
SU = dict(tb=True, root='fix', arm='ik', rig='palm-flat', fast=True, camera=(1, .26, .42))
def mat(g): g.mat(-1.15, .62, .7)

# chest throw: straight up, about a metre of flight, caught and taken down to the chest
C0 = dict(h=(-.07, .19, .13), th=(-.5, .3, -1), el=(1, -.7, .2), fing=(0, .8, -.6), cup=14, lift=.085); C1 = dict(h=(-.075, .515, .03), th=(-.4, .1, -1), el=(1, -.3, .3), fing=(0, .97, -.25), cup=30, lift=.085)
def with_mat(f): return lambda g: (mat(g), f(g))
up = .72                                                                                  # seconds in the air
UPW = dict(ex=1, aim=(1, 0))      # the arms stand straight up under the ball
throw('Supine Chest Throw', 'forge-kinetic-supine-chest-throw', 'tr ch.9 sd.6 fd.6', 3.2, [
    (0, C0), (.55, C0), (.72, {**C0, 'h': (-.07, .16, .14)}), (.86, {'h': (-.07, .40, .09), 'fing': (0, .9, -.4), 'cup': 22, 'lift': .085, 'ex': .5, 'angle': 135, 'aim': (1, 0)}), (.98, {**C1, **UPW, 'angle': 160}), (1.10, {**C1, **UPW, 'angle': 167}), (1.30, {**C1, **UPW, 'angle': 164}),
    (.98 + up, {**C1, **UPW, 'angle': 150, 'h': (-.07, .505, .06)}), (2.20, {**C0, 'h': (-.07, .26, .12)}), (2.50, C0), (2.9, C0)], LIE_,
    with_mat(ball(3.2, [(.98, [(.98 + up, None, 'air')])], )), **SU)

# overhead throws: from behind the head, sit up, bounce it off the wall, catch it sitting and lie back
def sit(t, bend=None, **m): return dict(lean=t, bend=.20 * (90 + t) if bend is None else bend, nod=8 + .12 * (90 + t), **m)
def arms(y, z, x=-.048, th=(-1, .1, 0), el=(1, .0, .2), **m): return dict(h=(x, y, z), th=th, el=el, fing=(0, y, z), **m)
BACK = {**sit(-88, 0), **arms(.05, -.60)}
WIND = {**sit(-86, 2), **arms(.20, -.58)}
MID = {**sit(-62), **arms(.55, -.14)}
LET = {**sit(-40), **arms(.44, .39)}
THRU = {**sit(-30), **arms(.16, .55)}
CATCH = {**sit(-32), **arms(.34, .44)}
GIVEN = {**CATCH, **arms(.38, .38)}      # the hands give with the ball
LAYB = {**sit(-60), **arms(.57, .0)}
W5 = 1.55
steps = [(0, BACK), (.6, BACK), (.78, WIND), (.98, MID), (1.14, LET), (1.32, THRU), (1.48, THRU), (1.83, CATCH), (1.99, GIVEN),
         (2.45, LAYB), (2.90, {**sit(-84, 2), **arms(.20, -.56)}), (3.25, BACK)]
legs = [(1.41, (0, 1.50, W5 - R), 'air'), (1.83, None, 'air')]
throw('Supine Two-Arm Overhead Throw', 'forge-kinetic-supine-two-arm-overhead-throw', 'co ch.6 la.7 sd.5 hf.4', 3.7, steps, LIE_,
    with_mat(ball(3.7, [(1.14, legs)], wall=W5, high=2.0)), **SU)

# one arm: the ball lies in the palm of the throwing hand, the other arm helps with the catch and balance
def in_palm(g, i, t):
    d = g.grip('L', i) - g.at('shoulderL', i); d = unit(V(0, d[1], d[2])); one = g.grip('L', i) + V(0, -d[2], d[1]) * .185
    w = float(np.interp(t, [0, 1.48, 1.83, 1.97, 2.25, 3.7], [0, 0, 1, 1, 0, 0])); return one * (1 - w) + centre(g, i) * w
def one(k, spare):
    """The throwing arm is L of the figure; the spare arm is given apart."""
    out = {n: v for n, v in k.items() if n not in ('h', 'th', 'el')}; out['bw'] = int(spare is BOTH or spare is GIVE); out.update(hL=k['h'], thL=k['th'], elL=k['el'], hR=spare[0], thR=spare[1], elR=(1, .5, .1)); return out
DOWN = ((.20, .0, .48), (-.3, .1, 1)); UPR = ((.10, -.16, .50), (-.4, .6, .5)); BOTH = ((-.065, .34, .44), (-1, .1, 0)); GIVE = ((-.065, .42, .34), (-1, .1, 0))
def solo(y, z, **m): return arms(y, z, x=.02, th=(-1, 0, 0), **m)
spares = [DOWN, DOWN, DOWN, DOWN, UPR, UPR, ((-.02, .10, .50), (-1, .2, 0)), BOTH, GIVE, ((.06, .28, .30), (-.6, .3, .6)), DOWN, DOWN]
ones = [{**BACK, **solo(.05, -.60)}, {**BACK, **solo(.05, -.60)}, {**WIND, **solo(.20, -.58)}, {**MID, **solo(.56, -.14)}, {**LET, **solo(.44, .39)}, {**THRU, **solo(.16, .55)},
        {**THRU, **solo(.20, .54)}, CATCH, GIVEN, {**LAYB, **solo(.57, .0)}, {**sit(-84, 2), **solo(.20, -.56)}, {**BACK, **solo(.05, -.60)}]
throw('Supine One-Arm Overhead Throw', 'forge-kinetic-supine-one-arm-overhead-throw', 'co la.7 ch.6 sd.5 ob.5 hf.4', 3.7,
    [(t, one(k, s)) for (t, _), k, s in zip(steps, ones, spares)], LIE_,
    with_mat(ball(3.7, [(1.14, legs)], wall=W5, high=2.0, held=in_palm)), **SU)

# --- push-ups that leave the floor, flat hands. a: shoulder height over the hands, y: height of the hands
LEG, TRUNK, FOOT = .872, .508, .205
def lean_of(a, y, fy, share=.6):
    """Lean of the straight body and the slope of the arms for shoulders `a` of arm over hands at height y."""
    v = 0.
    for _ in range(20): v = np.arcsin(np.clip((y + a * np.cos(share * v) - fy - FOOT) / (LEG + TRUNK), -.9, .95))
    return np.degrees(v)
def pk(x, y, a, fy, share=.6):
    v = lean_of(a, y, fy, share); return dict(lean=90 - v, ap=66 - (90 - v), h=(x, y, 0))
def plyo(name, id, m, sec, fy, keys, gear):
    a = .50; v = np.radians(lean_of(a, keys[0][1]['h'][1], fy)); z0 = -a * np.sin(.6 * v) - (LEG + TRUNK) * np.cos(v)
    base = {'el': (.5, .1, -.85), 'pin': (0, fy, z0), 'kb': 3, 'ha': 2.5, 'nod': -10, 'hf': 0}
    throw(name, id, m, sec, keys, base, gear(z0), root='pin', at='tips', leg='fk', arm='flat', camera=(1, .28, .5))
def steps_(x, h, w=.24, d=.36, color=WOOD):
    def g_(g): [g.box([s * x * g.S, h * g.S / 2, 0], [w, h * g.S, d], color, .015) for s in (-1, 1)]
    return g_

# drop push: hands on two low boxes, drop to shoulder width between them, absorb, push back up onto them
H, X0, X1 = .15, .25, .46
top = pk(X1, H, .50, 0); floor_ = lambda a, s=.6: pk(X0, 0, a, 0, s)
plyo('Drop Push', 'forge-kinetic-drop-push', 'ch tr.9 fd.8 sd.5 co.5', 3.4, 0, [
    (0, top), (.55, top), (.68, pk(.40, .24, .50, 0)), (.80, pk(.30, .14, .50, 0)), (.90, floor_(.47)), (1.20, floor_(.23, .3)), (1.36, floor_(.23, .3)),
    (1.56, floor_(.46)), (1.68, pk(.33, .23, .52, 0)), (1.80, pk(.41, .25, .50, 0)), (1.93, pk(X1, H, .47, 0)), (2.15, pk(X1, H, .39, 0)), (2.55, top), (3.0, top)],
    lambda z0: steps_(X1 + .01, H))

# depth jump: feet on a 30 cm box, hands on the floor between two steps; push off, land on the steps, and back
FY, S1, X2 = .30, .12, .47
f0 = pk(X0, 0, .50, FY); step_ = lambda a: pk(X2, S1, a, FY)
def decline(z0):
    s = steps_(X2 + .01, S1)
    return lambda g: (s(g), g.box([0, FY * g.S / 2, (z0 - .02) * g.S], [.62, FY * g.S, .40], WOOD, .015))
plyo('Incline Push-Up Depth Jump', 'forge-kinetic-incline-push-up-depth-jump', 'ch tr.9 fd.8 sd.5 co.6', 3.8, FY, [
    (0, f0), (.45, f0), (.80, pk(X0, 0, .24, FY, .3)), (.92, pk(X0, 0, .24, FY, .3)), (1.10, pk(X0, 0, .50, FY)), (1.22, pk(.34, .22, .52, FY)), (1.34, pk(.43, .21, .49, FY)),
    (1.46, step_(.45)), (1.72, step_(.31)), (2.15, step_(.465)), (2.45, step_(.465)), (2.58, pk(.40, .22, .52, FY)), (2.70, pk(.29, .11, .50, FY)), (2.80, pk(X0, 0, .47, FY)), (3.05, pk(X0, 0, .42, FY)), (3.4, f0)],
    decline)

# --- heavy bag: the rear hand pushes it away, the bag swings out and back and is received by the same hand
BY, ARM, FACE = 1.51, .84, .056      # height of the hand, how far below the chain that is, and from the grip to the face of the bag
T_OUT, T_BACK, SEC = .80, 1.75, 2.9
def bag(g):
    S = g.S; top, low, r, hang, x = 1.72, .72, .17, 2.35, -.15
    Z0 = g.grip('L', 0)[2] / S      # where the hand meets the hanging bag
    pivot = V(x, hang, Z0 + FACE + r) * S; g.box(pivot + V(0, .03, 0), [.16, .06, .16], FRAME, .012)
    # a ceiling mount: a stand would be in the way of the swing
    def angle(i):
        t = i / max(1, g.n - 1) * SEC
        def contact(j): return np.arctan(np.clip((g.grip('L', j)[2] / S - Z0) / ARM, -.2, .7))
        if not T_OUT < t < T_BACK: return contact(i)
        s = (t - T_OUT) / (T_BACK - T_OUT); a, b = contact(round(T_OUT / SEC * (g.n - 1))), contact(round(T_BACK / SEC * (g.n - 1))); return a + (b - a) * s + .13 * np.sin(np.pi * s)
    g.carry(saved(_bag(top * S - pivot[1], low * S - pivot[1], r)), lambda i: (rot(X, -np.degrees(angle(i))), pivot))

def hb(twist, lean, z, deg, tilt=0, back=0, **m):      # deg: inside angle of the arm; tilt: lean of the bag under the palm
    return dict(twist=twist, lean=lean, hip=(0, .905, z), fpL=back, angle=deg, bag=float(tilt), **m)
throw('Heavy Bag Thrust', 'forge-kinetic-heavy-bag-thrust', 'ch.9 co fd.6 sd.6 tr.7 ob.7', SEC, [
    (0, hb(-12, 3, -.04, 102)), (.25, hb(-12, 3, -.04, 102)), (.50, hb(-22, 2, -.06, 92)),
    (T_OUT, hb(24, 9, .10, 158, 8)), (1.05, hb(27, 10, .11, 163, 9)), (1.45, hb(20, 8, .08, 135, 6)),
    (T_BACK, hb(18, 7, .08, 150, 6)), (2.15, hb(-20, 2, -.06, 96)), (2.55, hb(-12, 3, -.04, 102))],
    dict(fzR=.24, fzL=-.34, fwL=.085, fwR=.085, foL=28, foR=6, kn=(.2, 0, 1), flL=1, flR=0, hL=(0, -.2, .3), hR=(-.07, -.17, .22), thL=(-.3, 1, .1), thR=(-.6, .7, .3), elL=(.12, -1, 0), elR=(.6, -1, -.2), hwL=(.15, BY, .40), hwR=(.2, 1.2, .3), nod=-2, ex=1, aim=(0, 0)),
    bag, tb=True, root='fix', arm='mix', rig='palm-flat', fast=True, camera=(-1, .18, .12))
