"""Forge running and walking: walks, sprint, stair running and the sprint drills.

Cycles in place (sprint, claw, stairs) move the foot back over still ground, as the library's runs do. The other drills are written as
footfalls: where the ball of each foot stands, from when to when, on ground that the picture follows (`steps`).
A hand laid on the wall or the floor is put there after a pose is made (mode `runhand`, key `fl`: 0 free, 1 laid). Side 'L' is the athlete's right."""
from lib import *
import numpy as np
import flow as flow_
from body import unit, cross, rot
from gear import FRAME, DARK
from sets.forge_props import wall, cone, put
from gym import Piece
from sets.r_cardio import cycle, foot, WB, GB

FPS = 30
pi2 = 2 * np.pi; cos = lambda x: float(np.cos(pi2 * x)); sin = lambda x: float(np.sin(pi2 * x)); mix = lambda a, b, t: a + (b - a) * t
soft = lambda t: t * t * (3 - 2 * t); clip01 = lambda t: min(1., max(0., t))
H, AZ, FLAT = 1.82, -.066, .163          # height; the ankle behind the middle; from the ankle to the ball of the foot

def spline(t, pts, period=None):
    """Smooth curve through (time, value) points; with a period it goes round."""
    P = list(pts)
    if period: t %= period; P = [(P[-2][0] - period, P[-2][1]), (P[-1][0] - period, P[-1][1]), *P, (P[0][0] + period, P[0][1]), (P[1][0] + period, P[1][1])]
    else: P = [P[0], *P, P[-1]]
    j = 1
    while j < len(P) - 3 and t >= P[j + 1][0]: j += 1
    (t0, a), (t1, b), (t2, c), (t3, d) = P[j - 1: j + 3]; h = t2 - t1; s = clip01((t - t1) / h) if h else 0.
    a, b, c, d = (np.asarray(v, float) for v in (a, b, c, d)); m1 = (c - a) / max(t2 - t0, 1e-6) * h; m2 = (d - b) / max(t3 - t1, 1e-6) * h
    for_flat = lambda m, x, y, z: np.where((y - x) * (z - y) <= 0, 0., m)          # no overshoot where the value stops
    m1, m2 = for_flat(m1, a, b, c), for_flat(m2, b, c, d); s2, s3 = s * s, s * s * s
    v = (2 * s3 - 3 * s2 + 1) * b + (s3 - 2 * s2 + s) * m1 + (-2 * s3 + 3 * s2) * c + (s3 - s2) * m2
    return float(v) if v.ndim == 0 else v

def arm(a, eb=90, out=.20, elx=.30):
    """Upper arm a degrees forward of hanging, the point of the elbow turning with it."""
    r = np.radians(a); return dict(u=(out, -float(np.cos(r)), float(np.sin(r))), el=(elx, -float(np.sin(r)), -float(np.cos(r))), eb=eb)
def side(d, k): return {n + k: v for n, v in d.items()}

# --- hands laid on something
def hand_turn(b, k, along, palm):
    """Open hand: fingers towards `along`, the palm looking towards `palm`."""
    sd = -1 if k == 'L' else 1; R0 = b.p['gripR' + k]; a0 = unit(R0[:, 1]); t0 = X * sd; t0 = unit(t0 - a0 * (t0 @ a0))
    a = unit(along); p = unit(palm - a * (palm @ a)); t = sd * cross(p, a)
    return np.stack([a, t, cross(a, t)], 1) @ np.stack([a0, t0, cross(a0, t0)], 1).T

def palm_depth(b, k, Q, d, part=.97):
    m = b.rig.weight[:, b.rig.joints.index('grip' + k)] > .9; return float(np.sort((b.rig.rest[m] - b.p['grip' + k]) @ Q.T @ d)[int(m.sum() * part)])

if not getattr(flow_.Flow, '_forge_run', False):
    _pose = flow_.Flow.pose
    def _patched(self, i, hips):
        out = _pose(self, i, hips); f = self.g.get('runhand')
        if f: f(self, i, out)
        return out
    flow_.Flow.pose = _patched; flow_.Flow._forge_run = True

def lay(hands):
    """hands: {k: (palm's place (x, y, z) in key metres, way of the fingers, way the palm looks, way of the elbow)}. y or z of the
    place is that of the surface: the hand is set back from it by its own thickness."""
    def f(self, i, out):
        b, S, p = self.b, self.S, self.P[i]
        for k, (at, along, palm, el) in hands.items():
            w = float(np.clip(p['fl' + k], 0, 1))
            if w <= 0: continue
            palm_ = unit(np.asarray(palm, float)); Q = hand_turn(b, k, np.asarray(along, float), palm_); q = V(*(at(p) if callable(at) else at)) * S - palm_ * palm_depth(b, k, Q, palm_)
            a0, q0, el0 = out['hands'][k]; Q = flow_.blend(q0(unit(a0 - out['hips'])), Q, w)
            sh = out['hips'] + out['pelvis'] @ (b.p['waist'] - b.p['hips']) + out['chest'] @ (b.p['shoulder' + k] - b.p['waist'] + out['shoulders'][k])
            self.miss[i, k] = w * max(0., float(np.linalg.norm(q - sh)) - (b.arm + float(np.linalg.norm(b.grip[k]))) * .997) if w > .99 else 0.
            out['hands'][k] = (a0 * (1 - w) + q * w, (lambda Q: lambda a: Q)(Q), unit(unit(el0) * (1 - w) + unit(np.asarray(el, float)) * w))
    return f

def drill(id, name, m, pose, sec, base={}, **kw):
    """pose(seconds) gives the whole pose; one loop takes sec."""
    n = round(sec * FPS) // 2
    ex(name, m, [pose(sec * j / n) for j in range(n)], sec, None, {**GB, **base}, id=id, flow=True, **{'root': 'high', 'fast': 95, 'rig': 'palm', **kw})

# --- walking: the hips ride high, so that the standing leg is nearly straight and goes behind the body before it leaves
def walking(p):
    out = {}
    for k, o in (('L', 0.), ('R', .5)):
        out.update(side(foot(p + o, .30, .42, .62, .06, .02, 48, -16), k)); out.update(side(dict(u=(.20, -1, float(np.tan(np.radians(2 + 24 * cos(p + o + .5))))), eb=24 + 6 * cos(p + o + .5)), k))
    c = cos(p); return {**out, 'drop': spline(p % .5, [(0, .013), (.07, .012), (.25, .001), (.40, .002)], .5), 'lean': 3, 'twist': 6 * c, 'pturn': -3.6 * c, 'pside': 1.6 * sin(p + .1), 'hip': (0, 0, 0)}
cycle('Walking', 'q.8 g.8 h.7 ca.9', walking, 1.10, N=16, base=WB, rig='palm'); ALL[-1]['id'] = 'forge-walking'
def on_treadmill(P=Piece('treadmill', at=(0, 0, .30))): return lambda g: g.place(P, skip=(2,))      # the machine of the library's treadmill run
cycle('Treadmill Walking', 'q.9 g.8 ca.9 h.6', walking, 1.10, N=16, base=WB, rig='palm', gear=on_treadmill(), raised=lambda S: .203, camera=(1, .2, .6))
ALL[-1]['id'] = 'forge-treadmill-walking'

# --- sprinting cycles: the path of one foot over a stride. On the ground it goes back at a steady speed, then the heel comes up
# to the seat, the knee drives forward and high, and the foot comes down to land on its ball
def stride(p, duty, L, B, swing):
    """swing: (share of the time in the air, fz, fy, heel up)."""
    p %= 1
    if p < duty: s = p / duty; return dict(fz=mix(L, -B, s), fy=0., fp=spline(s, [(0, 14), (.3, 10), (.65, 28), (1, 54)]))
    s = (p - duty) / (1 - duty); z, y, f = spline(s, [(0, (-B, 0, 54)), *[(a, (z, y, f)) for a, z, y, f in swing], (1, (L, 0, 14))])
    return dict(fz=float(z), fy=max(0., float(y)), fp=float(f))

def sprinting(p, duty, L, B, swing, lean, low, bounce, a0, amp, eb, peak, twist=7):
    """peak: the moment of the stride at which the athlete's knee is highest; the arm on the same side is then furthest back."""
    out = {}
    for k, o in (('L', 0.), ('R', .5)):
        c = cos(p + o - peak); out.update(side(stride(p + o, duty, L, B, swing), k)); out.update(side(arm(a0 - amp * c, eb - 6 + 16 * max(0, c) + 6 * min(0, c), .31, .08), k))
    c = cos(p - peak); return {**out, 'drop': low + bounce * cos(2 * (p - duty / 2)), 'lean': lean, 'twist': -twist * c, 'pturn': .6 * twist * c, 'pside': 1.5 * sin(p + .1), 'hip': (0, 0, 0)}

SPRINT = [(.16, -.64, .28, 82), (.36, -.32, .52, 68), (.56, .11, .54, 24), (.72, .35, .40, -4), (.86, .36, .18, 4)]
def sprint_(p): return sprinting(2 * p, .23, .17, .50, SPRINT, 16, .005, .008, 1, 58, 92, .71)
cycle('Sprint', 'q g.9 h.9 ca.9', sprint_, 1.0, N=15, base={**GB, 'nod': -8, 'kn': (.07, .1, 1)}, rig='palm', camera=(1, .14, .55),
      gear=lambda g: (g.box([0, -.005, 0], [1.05, .010, 2.3], 0xB4553F, .003), [g.box([x, .001, 0], [.035, .004, 2.3], 0xF2F4F6, .002) for x in (-.50, .50)]))
ALL[-1]['id'] = 'forge-sprint'

# B-run: the heel to the seat, the knee forward, the shin swings out and the foot claws down and back
CLAW = [(.14, -.56, .28, 76), (.32, -.24, .53, 62), (.50, .16, .50, 10), (.66, .38, .40, -16), (.80, .50, .26, -16), (.91, .38, .09, 0)]
cycle('Moving Claw Series', 'h q.8 ca.8 g.7', lambda p: sprinting(p, .27, .14, .48, CLAW, 6, .008, .008, 6, 42, 90, .66, 5), .74, N=11, base={**GB, 'nod': -5, 'kn': (.07, .1, 1)}, rig='palm', camera=(1, .14, .45))
ALL[-1]['id'] = 'forge-kinetic-moving-claw-series'

# --- stairs. Two steps a loop. The flight is solid down to the ground and moves down and back; at its two ends the steps
# run into the ground and into a landing, so that nothing appears or vanishes
RISE, RUN, ST_DUTY, ST_Z = .18, .28, .40, .66
def stair_foot(p):
    p %= 1; D = ST_DUTY; y1, z1 = 2 * RISE, ST_Z
    if p < D: return dict(fz=z1 - 2 * RUN * p, fy=y1 - 2 * RISE * p, fp=float(spline(p / D, [(0, 6), (.45, 4), (1, 38)])))
    s = (p - D) / (1 - D); z0, y0 = z1 - 2 * RUN * D, y1 - 2 * RISE * D
    z, y, f = spline(s, [(0, (z0, y0, 38)), (.22, (z0 - .03, y0 + .24, 46)), (.50, (z0 + .12, .60, 30)), (.74, (z1 + .02, .58, 4)), (1, (z1, y1, 6))])
    return dict(fz=float(z), fy=float(y), fp=float(f))
def climb(p):
    out = {}
    for k, o, s in (('R', 0., -1), ('L', .5, 1)):
        out.update(side(stair_foot(p + o), k)); out.update(side(arm(8 + s * 42 * cos(p - .80), 90 + 10 * s * cos(p - .80)), k))
    c = cos(p - .80); return {**out, 'drop': -.160 + .014 * cos(2 * p - .40), 'lean': 14, 'hip': (0, 0, .68), 'twist': -6 * c, 'pturn': 4 * c, 'pside': 1.5 * sin(p)}
def flight(g):
    S = g.S; top, far = 5 * RISE, 7
    for j in range(-3, far + 3):
        def at(i, j=j):
            u = j - 2 * i / (g.n - 1); y = float(np.clip(RISE * u, .001, top)); z0 = float(np.clip(-.02 + RUN * u, -.02 - RUN * 2, -.02 + RUN * far)); z1 = float(np.clip(-.02 + RUN * (u + 1), -.02 - RUN * 2, -.02 + RUN * far)); return y * S, z0 * S, z1 * S
        def end(i, x, dy, dz=0., f=at): y, a, b = f(i); return V(x, max(0., y + dy), (a + b) / 2 + dz), max(.001, b - a)
        # the block of the step, its tread and the dark edge of the nose
        g.move(1, .90 * S, RUN * S, 0x8C959D, lambda i, e=end: V(0, 0, e(i, 0, 0)[0][2]), lambda i, e=end: e(i, 0, -.03 * S)[0] + V(0, .0005, 0))
        g.move(1, .03 * S, RUN * S, 0xC3CAD0, lambda i, e=end: e(i, -.47 * S, -.015 * S)[0], lambda i, e=end: e(i, .47 * S, -.015 * S)[0])
        def nose(i, x, f=at, j=j):      # the edge has no length once its step is level with the ground or the landing
            u = j - 2 * i / (g.n - 1); shown = float(np.clip(u / .25, 0, 1) * np.clip((top / RISE + .1 - u) / .1, 0, 1)); return V(x * shown, max(0., f(i)[0] - .016 * S), f(i)[1] + .006)
        g.move(1, .034 * S, .035, 0x3D5A80, lambda i, e=nose: e(i, -.475 * S), lambda i, e=nose: e(i, .475 * S))
cycle('Stair Running', 'q g.9 ca.9 h.6', climb, .80, N=12, base={**GB, 'fw': .048, 'nod': -6}, rig='palm', gear=flight, camera=(.95, .42, -.32))
ALL[-1]['id'] = 'forge-stair-running'

# --- wall drill: leaning at 45 degrees. Right, pause, down; left; right again and then fast switches
WALL_Z, BALL_W = .77, -.60
W_SEC = 6.4
def knee_track(t, lifts):
    """lifts: (starts, up, held until, down, height). 0 standing .. 1 knee driven up."""
    for t0, t1, t2, t3, h in lifts:
        if t0 <= t <= t3: return h * (soft((t - t0) / (t1 - t0)) if t < t1 else 1. if t < t2 else 1 - ((t - t2) / (t3 - t2)) ** 1.6)
    return 0.
R_UP = [(.50, .76, 1.20, 1.40, 1.), (3.30, 3.56, 4.00, 4.20, 1.), (4.34, 4.52, 4.54, 4.72, .85), (4.90, 5.08, 5.10, 5.28, .85), (5.46, 5.64, 5.66, 5.84, .85)]
L_UP = [(1.90, 2.16, 2.60, 2.80, 1.), (4.06, 4.24, 4.26, 4.44, .85), (4.62, 4.80, 4.82, 5.00, .85), (5.18, 5.36, 5.38, 5.56, .85)]
def wall_pose(t):
    out = {}
    for k, lifts in (('L', R_UP), ('R', L_UP)):
        u = knee_track(t, lifts); out.update(side(dict(fz=mix(BALL_W - FLAT - AZ, .0, u), fy=.30 * u, fp=mix(30, 8, u)), k))
    u = knee_track(t, R_UP) - knee_track(t, L_UP)
    return {**out, 'hip': (.02 * u, .745, -.075), 'lean': 43, 'bend': -2, 'nod': -18, 'pside': 2 * u, 'flL': 1, 'flR': 1}
drill('forge-kinetic-linear-acceleration-wall-drill', 'Linear Acceleration Wall Drill', 'h ca.9 g.9 q.8', wall_pose, W_SEC,
      dict(fw=.048, fo=2, kn=(.04, .3, 1), u=(.2, .1, 1), eb=15), root='fix',
      runhand=lay({k: ((s * .21, 1.11, WALL_Z), (0, 1, 0), (0, 0, 1), (s * .6, -1, -.2)) for k, s in (('L', -1), ('R', 1))}),
      gear=lambda g: wall(g, z=WALL_Z, h=1.55, w=.9), camera=(1, .12, .12))

# --- footfalls
def steps(t, falls, period, shift=0., lift=.13, kick=0., toe=38):
    """falls: (on, off, x, z of the ball, way of the foot in degrees[, height of the swing before it]) in time order within one period.
    shift: how far the ground goes in a period along z. Returns x, z of the ball, its height, the heel and the way of the foot."""
    P = [(a + n * period, b + n * period, x, z + n * shift, h, *r) for n in (-1, 0, 1) for a, b, x, z, h, *r in falls]
    for j, (a, b, x, z, h, *r) in enumerate(P):
        if a <= t <= b: s = (t - a) / (b - a); return x, z, 0., spline(s, [(0, 12), (.25, 6), (.6, 12), (1, toe)]) if b - a < .5 else float(toe * soft(clip01((t - b + .14) / .14))), h
        if t < a:
            a0, b0, x0, z0, h0, *_ = P[j - 1]; s = (t - b0) / (a - b0); e = soft(s); up = (r[0] if r else lift) * np.sin(np.pi * s); back = kick * np.sin(np.pi * s) * (1 - s)
            d = (h - h0 + 180) % 360 - 180; return mix(x0, x, e), mix(z0, z, e) - back, float(up), float(mix(toe, 0 if b - a >= .5 else 12, e) + 22 * np.sin(np.pi * s) * min(1, up / .1)), h0 + d * e
    raise ValueError(t)

def feet(t, falls, turn, cz, period, shift=0., **kw):
    """Keys of both feet from their footfalls, for a body turned by `turn` and ground that has gone cz."""
    out = {}
    for sd, k in (('L', -1), ('R', 1)):
        x, z, up, fp, head = steps(t, falls[sd], period, shift, **kw); d = V(np.sin(np.radians(head)), 0, np.cos(np.radians(head)))
        base = rot(Y, -turn) @ (V(x, 0, z - cz) - d * FLAT)
        out.update({'fw' + sd: float(k * base[0] / H), 'fz' + sd: float(base[2] - AZ), 'fy' + sd: up, 'fp' + sd: fp, 'fo' + sd: float(k * ((head - turn + 180) % 360 - 180))})
    return out

# --- shuttle run: to a line, turn side on, touch it, run back to the other one. The picture follows the athlete
D, HALF = 1.70, 1.80
S_LINE = [(1.38, HALF + .36, 0, D - .78, 80), (1.56, HALF + .20, 0, D - .10, 84)]      # the two feet at a line: (on, off, x, z, way)
def mirrored(f, at): a, b, x, z, h = f; return (a + at, b + at, x, -z, 180 - h)
def shuttle_falls():
    far, near = S_LINE; out = {'L': [], 'R': []}
    run = [('R', (.32, .48, .05, -1.00, 0)), ('L', (.56, .72, -.05, -.67, 0)), ('R', (.80, .96, .05, -.10, 0)), ('L', (1.07, 1.23, -.05, .58, 20))]
    one = run + [('R', far), ('L', near)]      # athlete's right is 'L'
    for k, f in one: out[k].append(f)
    for k, f in one: out['R' if k == 'L' else 'L'].append(mirrored(f, HALF))
    for k in out: out[k].sort()
    return out
SF = shuttle_falls()
def half_of(t):
    t %= 2 * HALF; return (t, 1) if t < HALF else (t - HALF, -1)
def shuttle_z(t):
    u, s = half_of(t); e = D - .40
    return s * spline(u, [(0, -e), (.12, -e + .02), (.36, -e + .30), (.62, -.62), (.90, .10), (1.16, .68), (1.45, 1.10), (1.66, e - .02), (HALF, e)])
def shuttle(t):
    u, s = half_of(t); Ph = 2 * HALF
    turn = spline(u, [(0, 90), (.14, 82), (.44, 4), (.60, 0), (1.04, 0), (1.34, 42), (1.62, 90), (HALF, 90)]); turn = turn if s > 0 else 180 - turn
    low = spline(u, [(0, 1.), (.10, .95), (.45, 0.), (1.20, 0.), (1.55, .65), (HALF, 1.)])
    z = shuttle_z(t)
    out = feet(t, SF, turn, z, Ph, kick=.12, lift=.17)
    drop = spline(u, [(0, .275), (.14, .21), (.44, .050), (.66, .012), (1.10, .014), (1.40, .100), (1.62, .22), (HALF, .275)])
    lean = spline(u, [(0, 74), (.14, 50), (.44, 26), (.80, 14), (1.08, 10), (1.40, 24), (1.62, 58), (HALF, 74)])
    # arms: in time with the legs while running; at a line the near hand is laid on it and stays a moment, the far one goes back
    near = 'R' if (u < HALF / 2) == (s > 0) else 'L'; v = min(u, HALF - u); line = (D if (u >= HALF / 2) == (s > 0) else -D) - z
    reach = 1 - soft(clip01((v - .06) / .24)); touch = 1 - soft(clip01((v - .065) / .13))
    beat = spline(u, [(0, 0), (.30, 0), (.40, -1), (.64, 1), (.88, -1), (1.15, 1), (1.42, -.4), (HALF, 0)]) if u < .30 else spline(u - .15, [(0, 0), (.30, -1), (.54, 1), (.78, -1), (1.05, 1), (1.40, -.3), (HALF, 0)])
    for k, q in (('L', 1), ('R', -1)):
        a = arm(6 + 46 * beat * q * s, 90, .27)
        t_ = dict(u=(.34, -1, .30), el=(.5, 0, -1), eb=8) if k == near else dict(u=(.62, -.55, -.55), el=(.3, .4, -1), eb=55)
        out.update(side({n: tuple(mix(np.array(a[n]), np.array(t_[n]), reach)) if n != 'eb' else float(mix(a[n], t_[n], reach)) for n in a}, k))
        out['fl' + k] = touch if k == near else 0.
    out['tz'] = float(line)
    out.update(drop=drop, lean=lean, turn=turn, side=(24 if near == 'L' else -24) * low, hip=(0, 0, 0), nod=-10 - 14 * low)
    return out
def shuttle_gear(g):
    g.box([-.06, -.005, 0], [1.20, .010, 6.8], 0xB4553F, .002)
    T = 2 * HALF; z = lambda i: shuttle_z(T * i / (g.n - 1))
    for s in (-1, 1):
        put(g, lambda m: shapes.rounded_box(m, [0, .002, 0], [1.10, .004, .07], .003, 0xF2F4F6, 2), lambda i, s=s: V(.0, 0, (s * D - z(i)) * g.S))
        cone(g, at=lambda i, s=s: V(-.62, 0, (s * D - z(i))) * g.S)
import shapes
drill('forge-shuttle-run', 'Shuttle Run', 'q g.9 h.8 ca.8', shuttle, 2 * HALF, dict(kn=(.14, .1, 1)),
      runhand=lay({k: (lambda p: (.42, .045, p['tz']), (.7, -.45, -sd * .6), (-.2, -1, 0), (-1, .3, -sd * .5)) for k, sd in (('L', -1), ('R', 1))}), gear=shuttle_gear, camera=(1, .28, .35))

# --- football sprint drill: a slalom at speed through a line of cones, on grass
GAP, AMP, SL_SEC = 1.15, .30, .94
SPEED = 2 * GAP / SL_SEC
def sl_x(z): return AMP * sin(z / (2 * GAP))
def sl_head(z): return float(np.degrees(np.arctan(AMP * np.pi / GAP * cos(z / (2 * GAP)))))
def sl_falls():
    out = {'L': [], 'R': []}; step = SL_SEC / 4
    for j, k in enumerate('LRLR'):
        on = j * step + .02; z = SPEED * (on + .08) - .08; h = sl_head(z); side_ = -1 if k == 'L' else 1
        # the outer foot lands wide to push the body the other way
        wide = .085 + .06 * max(0., -side_ * sin(z / (2 * GAP)) * -1)
        out[k].append((on, on + .15, sl_x(z) + side_ * wide * np.cos(np.radians(h)), z + .10 - side_ * wide * np.sin(np.radians(h)), h))
    return out
SLF = sl_falls()
def slalom(t):
    z = SPEED * t; x = sl_x(z); head = sl_head(z) * .7; lean_in = -sl_x(z) / AMP      # towards the middle of the curve
    out = feet(t, SLF, head, z, SL_SEC, SPEED * SL_SEC, kick=.16, lift=.24)
    c = cos(2 * (t / SL_SEC + .10) - .12)
    for k, q in (('L', 1), ('R', -1)): out.update(side(arm(8 - 44 * q * c, 92, .30), k))
    return {**out, 'drop': .012 + .012 * cos(4 * (t / SL_SEC - .09)), 'lean': 17, 'turn': head, 'pside': 10 * lean_in, 'side': 3 * lean_in, 'hip': (x, 0, 0), 'nod': -14, 'twist': -5 * c}
def pitch_gear(g):
    g.box([0, -.005, 0], [1.25, .010, 5.0], 0x5E8F4E, .003)
    for j in range(-3, 5):
        cone(g, at=lambda i, j=j: V(0, .008, (j + .5) * GAP - SPEED * SL_SEC * i / (g.n - 1)) * g.S)
drill('forge-soccer-sprint-drills', 'Football / Soccer Sprint Drills', 'q g.9 h.9 ca.6', slalom, SL_SEC, dict(kn=(.10, .1, 1)), gear=pitch_gear, camera=(.75, .42, 1))

# --- single cone: quick feet round it
C_SEC, RAD, NSTEP = 2.8, .52, 12
def on_circle(t):
    a = pi2 * t / C_SEC; return V(RAD * np.cos(a), 0, -RAD * np.sin(a)), float(np.degrees(np.arctan2(-np.sin(a), -np.cos(a))))
def cone_falls():
    out = {'L': [], 'R': []}; step = C_SEC / NSTEP
    for j in range(NSTEP):
        k = 'LR'[j % 2]; on = j * step + .01; p, h = on_circle(on + .08); side_ = -1 if k == 'L' else 1; h_ = np.radians(h)
        d = V(np.sin(h_), 0, np.cos(h_)); r = V(np.cos(h_), 0, -np.sin(h_)); q = p + r * side_ * .10 + d * .09
        out[k].append((on, on + .17, float(q[0]), float(q[2]), h))
    return out
CF = cone_falls()
def circle(t):
    p = on_circle(t)[0]; head = 180 - 360 * t / C_SEC      # facing along the circle, turning evenly
    out = feet(t, CF, head, 0, C_SEC, lift=.20, kick=.04); c = cos((t - .05) / (2 * C_SEC / NSTEP) - .06)
    for k, q in (('L', 1), ('R', -1)): out.update(side(arm(8 + 40 * q * c, 90, .31), k))
    return {**out, 'drop': .052 + .010 * cos(t / (C_SEC / NSTEP) - .25), 'lean': 16, 'turn': head, 'hip': (float(p[0]), 0, float(p[2])), 'nod': -4, 'twist': -5 * c}
drill('forge-kinetic-single-cone-sprint-drill', 'Single-Cone Sprint Drill', 'q ca.9 g.8 h.7', circle, C_SEC, dict(kn=(.12, .1, 1)), gear=lambda g: (g.fix(1, .014, 1.9, 0xB4553F, (-.95, -.004, 0), (.95, -.004, 0)), cone(g, 0, 0)      # a part, not the mesh: no baked shadow at its corners
), camera=(.8, .55, 1))

# --- three-part start: feet on the line; staggered; down with the hand on the line; go
LINE, T_SEC = 3.60, 7.0
def start_falls():
    # athlete's left foot is 'R' (front), the right one 'L' (back)
    R = [(1.50, 4.30, .09, -.10, 0), (4.55, 4.73, .09, .86, 0, .16), (5.02, 5.18, .09, 2.13, 0, .22), (5.50, 5.70, .09, 3.03, 0, .20), (6.05, 1.20 + T_SEC, .09, LINE + .05, 0, .10)]
    L = [(2.05, 4.05, -.09, -.46, 0), (4.34, 4.50, -.09, .40, 0, .16), (4.80, 4.96, -.09, 1.48, 0, .22), (5.25, 5.43, -.09, 2.64, 0, .22), (5.85, 1.75 + T_SEC, -.09, LINE + .05, 0, .12)]
    wrap = lambda f: [(f[-1][0] - T_SEC, f[-1][1] - T_SEC, f[-1][2], f[-1][3] - LINE, *f[-1][4:]), *f[:-1]]      # the last one is where the loop begins
    return {'R': wrap(R), 'L': wrap(L)}
TF = start_falls()
def start_ground(t): return spline(t % T_SEC, [(0, 0), (4.05, 0), (4.34, .36), (4.80, 1.38), (5.25, 2.48), (5.80, 3.30), (6.30, LINE), (T_SEC, LINE)]) if t < T_SEC else LINE
def start(t):
    z = spline(t, [(0, -.05), (1.2, -.05), (1.7, -.16), (2.2, -.24), (3.0, -.34), (3.95, -.34), (4.12, -.06), (4.30, .44), (4.55, .97), (4.80, 1.47), (5.02, 2.06), (5.25, 2.63), (5.55, 3.15), (5.90, 3.45), (6.35, LINE - .05), (T_SEC, LINE - .05)])
    g = start_ground(t)
    out = feet(t, TF, 0, g, T_SEC, LINE, lift=.07, toe=46)
    drop = spline(t, [(0, -.001), (1.2, .002), (1.9, .05), (2.3, .08), (3.0, .162), (3.95, .165), (4.12, .115), (4.30, .060), (4.34, .060), (4.80, .030), (5.25, .012), (5.70, .008), (6.35, .000), (T_SEC, -.001)])
    lean = spline(t, [(0, 2), (1.2, 4), (1.9, 16), (2.3, 28), (3.0, 103), (3.95, 104), (4.12, 70), (4.34, 50), (4.80, 38), (5.25, 24), (5.70, 12), (6.35, 3), (T_SEC, 2)])
    # arm flex of the athlete's right ('L') and left ('R') arm
    aL = spline(t, [(0, 2), (2.3, 6), (3.0, 90), (3.95, 90), (4.34, -55), (4.55, 62), (4.80, -50), (5.02, 52), (5.25, -40), (5.50, 34), (5.85, -20), (6.35, 2), (T_SEC, 2)])
    aR = spline(t, [(0, 2), (2.3, -4), (3.0, -92), (3.95, -94), (4.34, 80), (4.55, -52), (4.80, 62), (5.02, -44), (5.25, 46), (5.50, -34), (5.85, 20), (6.35, 2), (T_SEC, 2)])
    drive = spline(t, [(0, 0), (3.95, 0), (4.34, 1), (5.50, 1), (6.35, 0), (T_SEC, 0)])
    eb = lambda a: float(mix(12, 90 if a < 20 else 80, drive))
    set_ = spline(t, [(0, 0), (2.3, 0), (3.0, 1), (3.95, 1), (4.34, 0), (T_SEC, 0)])
    out.update(side(arm(aL, mix(eb(aL), 10, set_), .22), 'L')); out.update(side(arm(aR, mix(eb(aR), 8, set_), mix(.22, .30, set_)), 'R'))
    out.update(drop=drop, lean=lean, hip=(0, 0, z - g), bend=8 * set_, nod=mix(0, -16, set_) - 10 * drive, flL=spline(t, [(0, 0), (2.5, 0), (3.05, 1), (3.92, 1), (4.14, 0), (T_SEC, 0)]))
    return out
def track_strip(g, long=15.0): g.box([0, -.005, 0], [1.10, .010, long], 0xB4553F, .003)
def line_gear(g):
    track_strip(g)
    at = lambda i: T_SEC * i / (g.n - 1)
    for j in (-1, 0, 1, 2):
        put(g, lambda m: shapes.rounded_box(m, [0, .002, 0], [1.10, .004, .07], .003, 0xF2F4F6, 2), lambda i, j=j: V(0, 0, (j * LINE - (start_ground(at(i)) if i < g.n - 1 else LINE)) * g.S))
drill('forge-kinetic-linear-3-part-start-technique', 'Linear 3-Part Start Technique', 'h ca.9 q.9 g.9', start, T_SEC, dict(fw=.050, kn=(.08, .1, 1)),
      runhand=lay({'L': ((-.17, .064, .0), (0, -.6, .8), (0, -.8, -.6), (-.6, .3, -1))}), gear=line_gear, camera=(-1, .18, .35))

# --- kneeling arm drill: long swings, then bent: jog, run, sprint. Left foot in front, right knee down
A_SEC = 9.0
def arm_table():
    n = 900; t = np.linspace(0, A_SEC, n + 1)
    at = lambda pts: np.array([spline(q, pts) for q in t])
    hz = at([(0, .7), (2.0, .7), (2.7, 1.2), (4.0, 1.2), (4.6, 1.6), (5.8, 1.6), (6.4, 2.2), (7.9, 2.2), (8.6, .8), (A_SEC, .7)])
    ph = np.concatenate([[0], np.cumsum((hz[1:] + hz[:-1]) / 2 * A_SEC / n)]); ph *= round(ph[-1]) / ph[-1]
    return t, ph, at([(0, 48), (2.0, 48), (2.7, 30), (4.0, 30), (4.6, 44), (5.8, 44), (6.4, 56), (7.9, 56), (8.6, 48), (A_SEC, 48)]), at([(0, 12), (2.0, 14), (2.7, 90), (7.9, 90), (8.7, 14), (A_SEC, 12)])
AT = arm_table()
KN_BACK, KN_FRONT = {'L': (.30, .14, 8), 'R': (.45, -.04, 14)}, (.25, .22)      # upper arm out, elbow out, more bend
def kneel(t):
    ph, A, eb = (float(np.interp(t, AT[0], v)) for v in AT[1:]); c = cos(ph); out = {}
    # bent arms swing straight beside the body. Only past the hip does the elbow go out, more on the side of the front thigh
    bent = clip01((eb - 14) / 60)
    for k, q in (('L', 1), ('R', -1)):
        fwd = A * q * c; a = 4 + fwd; front = soft(clip01((a + 8) / 40)); o0, x0, e0 = KN_BACK[k]
        out_ = mix(.24, mix(o0, KN_FRONT[0], front), bent); elx = mix(.30, mix(x0, KN_FRONT[1], front), bent)
        e = eb + (10 * max(0, q * c) if eb > 60 else 0) + e0 * bent * (1 - front)
        out.update(side(arm(a, e, out_, elx), k))
    return {**out, 'twist': 4 * c, 'lean': 6}
drill('forge-kinetic-kneeling-arm-drill', 'Kneeling Arm Drill', 'sd co.5', kneel, A_SEC,
      dict(pin=(-.11, .058, -.22), hfL=0, kbL=92, apL=72, haL=2, fzR=.30, fwR=.060, foR=4, knR=(.06, .1, 1), nod=-2),
      root='pin', at='kneeL', axes=(1, 1, 1), legL='fk', camera=(1, .16, .8))
