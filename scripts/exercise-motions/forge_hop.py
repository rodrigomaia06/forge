"""Forge: hops, hurdles, bounds, skipping and broad jumps.

A movement is written as a function of the time in seconds. The body stays in the picture: while a foot stands
the ground is still, in the air the ground (with its cones or hurdles) moves back as far as the body flies.
Lengths are metres of the 1.82 m body.
"""
import numpy as np
from lib import *
from body import ease
from flow import spread as spread_, mirror as mirror_
from sets.forge_props import cone, hurdle

FPS_KEYS = 15      # the solver works on every second frame
def spl(t, knots, period):
    """Smooth value through (time, value) knots round the loop; flat where the value turns."""
    t %= period; n = len(knots); T = [k[0] for k in knots]; V_ = [np.asarray(k[1], float) for k in knots]
    j = max([q for q in range(n) if T[q] <= t + 1e-9] or [-1])
    at = lambda q: (T[q % n] + period * (q // n), V_[q % n])
    (ta, a), (tb, b_) = at(j), at(j + 1)
    def slope(q):
        (tp, p), (tq, v), (tr, r) = at(q - 1), at(q), at(q + 1); d0, d1 = (v - p) / (tq - tp), (r - v) / (tr - tq)
        return np.where(d0 * d1 <= 0, 0., (d0 * (tr - tq) + d1 * (tq - tp)) / (tr - tp))
    return herm(t, ta, a, slope(j), tb, b_, slope(j + 1))
def herm(t, ta, a, va, tb, b_, vb):
    h = tb - ta; s = (t - ta) / h; s2, s3 = s * s, s * s * s
    return (2 * s3 - 3 * s2 + 1) * a + (s3 - 2 * s2 + s) * h * va + (-2 * s3 + 3 * s2) * b_ + (s3 - s2) * h * vb
def path(t, knots):
    """Cubic through (time, value, speed) knots."""
    j = max(q for q in range(len(knots) - 1) if knots[q][0] <= t + 1e-9); (ta, a, va), (tb, b_, vb) = knots[j], knots[j + 1]
    return herm(min(t, tb), ta, a, va, tb, b_, vb)

def timed(id, name, m, sec, pose, base, **kw):
    """pose(t): the key at the second t of the loop."""
    n = round(sec * FPS_KEYS)
    ex(name, m, [pose(j * sec / n) for j in range(n)], sec, None, base, id='forge-' + id, flow=True, **{'root': 'high', 'fast': 130, 'rig': 'palm', 'camera': (1, .18, .65), **kw})

BASE = dict(fw=.075, fo=8, kn=(.2, 0, 1), el=(.35, 0, -1), eb=24, tw=80, u=(.20, -1, .05))

# --- burpee, then a jump forward; a few small steps bring the body back
def burpee_broad(t):
    A, B = -.50, .45; SEC = 6.6
    z = lambda q, **k: {'fz': q, 'hip': (0, 0, q), **k}
    stand = dict(hip=(0, .950, -.015), lean=2, u=(.20, -1, .10), eb=20)
    def at(q, p): p = dict(p); h = p.pop('hip'); p['hip'] = (h[0], h[1], h[2] + q); p['fz'] = p.get('fz', 0) + q; return p
    hands = dict(fl=1, hw=(.19, 0, .30 + A), th=(0, .2, 1), el=(.6, -.2, -.9))
    squat = dict(hip=(0, .475, -.28), lean=86, fp=40, fz=0, fy=0, nod=-14, kn=(.4, .2, 1))
    air = dict(hip=(0, .50, -.20), lean=87, fp=52, fz=-.56, fy=.11)
    plank = dict(hip=(0, .405, -.195), lean=78, fp=62, fz=-1.052, fy=0, nod=-10, kn=(.05, -.3, 1))
    low = dict(hip=(0, .20, -.155), lean=91, fp=64, fz=-1.052, fy=0, nod=-14, kn=(.05, -.3, 1), el=(.75, .1, -.75))
    arms = lambda **k: dict(fl=0, hw=(.19, 0, .30 + A), th=(-1, .1, 0), el=(.35, 0, -1), **k)
    def K(hip_y, hz, fz=0, **k): return {'drop': (.950 - hip_y) / 1.82, 'hip': (0, 0, hz), 'fz': fz, **k}
    def floor(p): p = {**p}; _, y, hz = p.pop('hip'); return K(y, hz + A, p.pop('fz') + A, **{**hands, **p})
    free = lambda h, lean, fp=0, nod=0, **k: arms(h=h, lean=lean, fp=fp, nod=nod, kn=(.2, 0, 1), fy=0, **k)      # arm='mix': h is the fist from the shoulder
    ST = lambda q, hz=0, **k: K(.944, q + hz, q, **free((.10, -.56, .10), 2), **k)
    TAKE = K(.74, A - .12, A, **free((.14, -.46, -.20), 34, nod=-8))
    DIP = K(.70, A - .06, A, **free((.14, -.42, -.30), 42, nod=-10))
    PUSH = K(1.02, A + .24, A, **free((.12, -.10, .50), 24, 40, -4))
    mid = (A + B) / 2
    FLY = K(1.17, mid, mid, **{**free((.12, .14, .50), 14, 22), 'fy': .36, 'kn': (.2, .2, 1)})
    TOUCH = K(.88, B - .22, B, **free((.13, -.08, .50), 22, -10))
    SOAK = K(.69, B - .14, B, **free((.14, -.30, .42), 38, nod=-6))
    steps = [(0, ST(A)), (.25, ST(A)), (.62, floor(squat)), (.80, floor(air)), (.98, floor(plank)), (1.30, floor(low)), (1.42, floor(low)), (1.72, floor(plank)), (1.90, floor(air)), (2.10, floor(squat)),
             (2.40, TAKE), (2.56, DIP), (2.74, PUSH), (2.98, FLY), (3.20, TOUCH), (3.42, SOAK), (3.60, SOAK), (4.00, ST(B)), (4.20, ST(B))]
    # back in small steps, one foot after the other; the last one closes the stance
    at_, t0, d_ = dict(L=B, R=B), 4.20, (B - A) / 4
    for j, (k, to) in enumerate((('L', B - d_), ('R', B - 2 * d_), ('L', B - 3 * d_), ('R', A), ('L', A))):
        o = 'RL'[k == 'R']; mid_ = (at_[k] + to) / 2
        for dt, f, y, fp, hz in ((.19, mid_, .085, 14, (mid_ + at_[o]) / 2), (.38, to, 0, 0, (to + at_[o]) / 2)):
            p = ST(A); del p['fz'], p['fy'], p['fp']; p.update({f'fz{k}': f, f'fy{k}': y, f'fp{k}': fp, f'fz{o}': at_[o], f'fy{o}': 0, f'fp{o}': 0, 'hip': (0, 0, hz), 'drop': .014}); steps.append((t0 + dt, p))
        at_[k] = to; t0 += .38
    full = []
    for s, p in steps:
        d = spread_(p); full.append((s, d))
    names = set().union(*[d.keys() for _, d in full]); out = {}
    for n_ in names:
        kn = [(s, d[n_]) for s, d in full if n_ in d]
        out[n_] = spl(t, kn, SEC)
    return out
timed('burpee-broad-jump', 'Burpee Broad Jump', 'q g.9 ch.6 co.6 ca.5 tr.5 fd.5', 6.6, burpee_broad,
      dict(**BASE, hw=(.19, 0, .30), th=(-1, .1, 0)), arm='mix', palm=True, rig='palm-flat', camera=(1, .20, .45))

# --- alternate leg diagonal bound: from one leg to the other, forward and across. Written for the step on the right foot;
# the other half is its mirror. 'R' is the body's left, at +x
AH, AC, AT, AD = 11 / 15, 5 / 15, 6 / 15, .90      # half loop, on the ground, in the air, forward per bound
def diagonal_ground(t):
    """How far the ground has moved back, and how far the hips are ahead of the standing foot."""
    k, u = divmod(t + 1e-9, AH); a = .13; v = (AD - 2 * a) / AT
    if u < AC: return k * AD, float(path(u, [(0, -a, v), (AC, a, v)]))
    z = float(path(u - AC, [(0, a, v), (AT, -a, v)])); return k * AD + a + v * (u - AC) - z, z
def diagonal(t):
    HALF = AH; half = int(t // HALF) % 2; u = t % HALF
    X = .36; C = AC      # where the foot lands beside the middle line, seconds on the ground
    T = AT               # in the air
    # hips: across from the landing side to the other; their height falls, gathers and rises again
    x = path(u, [(0, X - .06, .25), (C * .5, X - .03, 0), (C, X - .15, -1.2), (HALF, -(X - .06), -.25)])
    H = 9.81 * T * T / 8; up = lambda s: 4 * H * s * (1 - s)
    if u < C: y = path(u, [(0, -.03, -2.05), (C * .48, -.16, 0), (C, .035, 1.74)])
    else: s = (u - C) / T; y = .035 + (-.03 - .035) * s + up(s)
    lean = spl(u, [(0, 17), (C * .5, 24), (C, 14), (C + T * .5, 12)], HALF)
    z = diagonal_ground(t)[1]
    # the standing foot R: still on the ground, then it trails behind and swings through to be the next free knee
    if u < C: stand = dict(fz=0, fy=0, fp=float(spl(u, [(0, 10), (.08, 0), (C * .65, 4), (C, 48)], HALF) if u < C - 1e-6 else 48), fw=X / 1.82)
    else:
        s = (u - C) / T
        stand = dict(fz=path(u, [(C, 0, -.3), (C + T * .45, -.46, 0), (HALF, -.42, .5)]), fy=path(u, [(C, 0, .9), (C + T * .5, .34, 0), (HALF, .30, -.2)]), fp=float(np.interp(s, [0, .35, 1], [48, 55, 40])), fw=np.interp(s, [0, 1], [X, X - .02]) / 1.82)
    # the free leg L: comes from behind, the knee drives forward and high, the foot reaches and lands
    if u < C:
        fz = path(u, [(0, -.42, .5), (C * .55, -.10, 2.0), (C, .30, .9)]); fy = path(u, [(0, .30, -.2), (C * .55, .30, .6), (C, .52, .5)]); fp = np.interp(u, [0, C * .55, C], [40, 30, 6]); fw = np.interp(u, [0, C * .55, C], [X - .02, .13, .14])
    else:
        s = (u - C) / T
        fz = path(u, [(C, .30, .9), (C + T * .55, .40, 0), (HALF, .0, -1.4)]); fy = path(u, [(C, .52, .5), (C + T * .35, .50, -.4), (HALF, 0, -1.3)]); fp = np.interp(s, [0, .5, 1], [6, -4, 10]); fw = np.interp(s, [0, 1], [.14, X])
    sw = spl(t, [(0, -.45), (C, .85), (HALF, .45), (HALF + C, -.85)], 2 * HALF)      # arms: + the right-hand side of the picture's R arm is back
    pose = {'hipx': float(x), 'drop': -float(y) / 1.82, 'lean': float(lean), 'hz': float(z)}
    R = {'fzR': float(stand['fz']), 'fyR': float(stand['fy']), 'fpR': stand['fp'], 'fwR': float(stand['fw'])}
    L = {'fzL': float(fz), 'fyL': float(fy), 'fpL': float(fp), 'fwL': float(fw / 1.82)}
    k = {**L, **R, 'hip': (pose['hipx'], 0, pose['hz']), 'drop': pose['drop'], 'lean': pose['lean'], 'pside': float(spl(u, [(0, 5), (C * .5, 6), (C, 2), (C + T * .5, 0), (HALF - .1, -4)], HALF))}
    if half: k = mirror_(k)
    a = lambda v: (.24, -1, float(np.tan(np.radians(v * 60))))
    k.update(uR=a(float(sw)), uL=a(float(-sw)), ebR=76 - 20 * float(sw), ebL=76 + 20 * float(sw), twist=float(9 * sw))
    return k
def dashes(g):
    """Grey marks along the middle line that go with the ground. One loop moves them on by four of them, and they reach far past the picture."""
    for n in range(-14, 15):
        end = lambda dz, n=n: (lambda i: V(0, .004, (n * AD / 2 - diagonal_ground(i / (g.n - 1) * 2 * AH)[0] + dz) * g.S))
        g.move(1, .03, .006, 0xC9CDD2, end(-.09), end(.09))
timed('kinetic-alternate-leg-diagonal-bound', 'Alternate Leg Diagonal Bound', 'q ab.8 ad.7 g.8 h.6 ca.7', 2 * AH, diagonal,
      dict(BASE, kn=(.08, 0, 1), fo=4), stand='', fast=220, camera=(.55, .2, 1), gear=dashes)

# --- fast skipping: step and hop on the same leg, then over to the other
def skip(t):
    HALF = .40; half = int(t // HALF) % 2; u = t % HALF
    c1, a1, c2, a2 = .12, .07, .13, .08      # first contact, the small hop, second contact, over to the other foot
    T1, T2 = c1, c1 + a1; T3 = T2 + c2; v = 1.25
    y = path(u, [(0, -.005, -.55), (c1 * .5, -.035, 0), (T1, .008, .55), (T1 + a1 * .5, .022, 0), (T2, .006, -.5), (T2 + c2 * .5, -.035, 0), (T3, .012, .65), (T3 + a2 * .5, .035, 0), (HALF, -.005, -.55)])
    # standing foot R: lands a little ahead, goes back with the ground, stays under the body in the small hop
    za, zb, zc = .15, .15 - v * c1, -.17
    zd = zb - v * c2
    if u < T1: R = (za - v * u, 0, np.interp(u, [0, .04, c1], [8, 2, 14]))
    elif u < T2: s = (u - T1) / a1; R = (zb, .025 * np.sin(np.pi * s), 14 + 6 * np.sin(np.pi * s) - 6 * s)
    elif u < T3: R = (zb - v * (u - T2), 0, np.interp(u - T2, [0, .04, c2 * .6, c2], [8, 2, 8, 40]))
    else: s = (u - T3) / (HALF - T3); R = (zd - .06 * np.sin(np.pi * s / 2), .09 * np.sin(np.pi * s / 2), 40 + 8 * s)
    # free foot L: from behind, the knee comes up in front during the hop, then down to the next step
    zl = path(u, [(0, zd - .06, .6), (c1, -.06, 2.6), (T2, .20, .7), (T3, .28, -.6), (HALF, za, -v)])
    yl = path(u, [(0, .09, 1.2), (c1, .30, 1.2), (T2, .36, 0), (T3, .17, -2.2), (HALF, 0, -1.0)])
    pl = np.interp(u, [0, c1, T2, T3, HALF], [48, 34, 6, -2, 8])
    k = {'fzR': float(R[0]), 'fyR': float(R[1]), 'fpR': float(R[2]), 'fzL': float(zl), 'fyL': float(yl), 'fpL': float(pl), 'drop': .014 - float(y) / 1.82}
    if half: k = mirror_(k)
    sw = float(spl(t, [(.02, -.7), (T2, 1.0), (HALF + .02, .7), (HALF + T2, -1.0)], 2 * HALF))
    a = lambda s: (.22, -1, float(np.tan(np.radians(6 + 40 * s))))
    k.update(uR=a(sw), uL=a(-sw), ebR=86 + 14 * sw, ebL=86 - 14 * sw, twist=7 * sw, pturn=-4 * sw, lean=7)
    return k
timed('kinetic-fast-skipping', 'Fast Skipping', 'q ca.9 g.7 h.6 ab.3 hf.6', .80, skip, dict(BASE, fw=.040, fo=4, kn=(.10, .15, 1), eb=86, el=(.04, 0, -1)), stand='', fast=260)

# --- standing long jump to the side and back again
def side_long(t):
    HALF = 2.3; half = int(t // HALF) % 2; u = t % HALF
    D = .42; T = .46; t0 = 1.02; t1 = t0 + T      # from +D to -D, towards the body's right
    x = path(u, [(0, D, 0), (.32, D, 0), (.74, D + .04, -.15), (t0, D - .24, -.90), (t1, -D + .20, -.90), (t1 + .24, -D + .06, -.25), (t1 + .62, -D, 0), (HALF, -D, 0)])
    if u < t0: y = path(u, [(0, 0, 0), (.30, 0, 0), (.80, -.27, 0), (t0, .03, 2.1)])
    elif u < t1: s = (u - t0) / T; y = .03 - .07 * s + 4 * .24 * s * (1 - s)
    else: y = path(u, [(t1, -.04, -2.2), (t1 + .22, -.24, 0), (t1 + .66, 0, 0), (HALF, 0, 0)])
    lean = spl(u, [(0, 8), (.30, 8), (.80, 38), (t0, 18), (t0 + T / 2, 14), (t1, 20), (t1 + .22, 36), (t1 + .66, 8)], HALF)
    W = .115
    def ft(off, lag):      # a foot at D + off before, -D + off after
        if u < t0 + lag: return D + off, 0., float(np.interp(u, [0, t0 - .12, t0 + lag], [0, 0, 42]))
        if u < t1 - .02 + lag * .3:
            e = t1 - .02 + lag * .3; s = (u - t0 - lag) / (e - t0 - lag); s2 = s * s * (3 - 2 * s)
            return D + off - 2 * D * (.35 * s + .65 * s2), .22 * np.sin(np.pi * s) ** .9, float(np.interp(s, [0, .5, 1], [42, 14, 8]))
        return -D + off, 0., float(np.interp(u, [t1 - .02 + lag * .3, t1 + .09], [8, 0]))
    a, b_ = ft(-W, -.04), ft(W, .0)      # the right leg leads, the left one pushes last
    arm = spl(u, [(0, (.20, -1, .05)), (.30, (.20, -1, .05)), (.80, (.26, -.75, -.66)), (t0, (.22, .1, 1)), (t0 + T / 2, (.22, .45, .9)), (t1, (.24, -.1, 1)), (t1 + .22, (.26, -.55, .85)), (t1 + .75, (.20, -1, .05))], HALF)
    eb = spl(u, [(0, 16), (.30, 16), (.80, 30), (t0, 26), (t1, 30), (t1 + .22, 40), (t1 + .75, 16)], HALF)
    k = {'hip': (float(x), 0, float(spl(u, [(0, 0), (.30, 0), (.80, -.11), (t0, .0), (t1 + .22, -.09), (t1 + .7, 0)], HALF))), 'drop': .006 - float(y) / 1.82, 'lean': float(lean),
         'fwL': float(-a[0] / 1.82), 'fyL': float(a[1]), 'fpL': a[2], 'fwR': float(b_[0] / 1.82), 'fyR': float(b_[1]), 'fpR': b_[2],
         'pside': float(spl(u, [(0, 0), (.30, 0), (.80, 0), (t0, 11), (t0 + T / 2, 3), (t1, -7), (t1 + .24, -3), (t1 + .66, 0)], HALF)),
         'eb': float(eb), 'nod': float(-.25 * lean)}
    across = float(spl(u, [(0, 0), (.30, 0), (.80, -.10), (t0, .30), (t0 + T / 2, .42), (t1, .15), (t1 + .24, 0), (t1 + .66, 0)], HALF))      # the arms lead to the side
    k['uL'] = (float(arm[0]) + across, float(arm[1]), float(arm[2])); k['uR'] = (float(arm[0]) - .8 * across, float(arm[1]), float(arm[2]))
    return mirror_(k) if half else k
timed('kinetic-side-standing-long-jump', 'Side Standing Long Jump', 'q g.9 ca.6 h.7 ab.6', 4.6, side_long, dict(BASE, fo=10), stand='LR', fast=230, camera=(.22, .18, 1))

# --- two-footed hops over a row. tc: seconds on the ground, T: in the air (both in solver frames), d: from cone to cone
def hop(tau, tc, T, d, lift, depth=.17):
    """One rebound: tau=0 as the feet touch down. Returns the pose along the way, `at`: hips ahead of the feet, `s`: how far the ground has moved."""
    H = 9.81 * T * T / 8; a = min(.13, d * tc / (2 * (T + tc))); v = (d - 2 * a) / T; to, ld = .04, .0      # hips: height at take-off and touch-down
    vt, vl = (ld - to + 4 * H) / T, (ld - to - 4 * H) / T
    if tau < tc:
        low = tc * .45
        y = path(tau, [(0, ld, vl), (low, -depth, 0), (tc, to, vt)]); at = path(tau, [(0, -a, v), (tc, a, v)]); s = 0.
        fy = 0.; fp = float(np.interp(tau, [0, .07, low, tc * .72, tc], [14, 0, 2, 10, 42]))
    else:
        q = (tau - tc) / T; y = to + (ld - to) * q + 4 * H * q * (1 - q); at = path(tau - tc, [(0, a, v), (T, -a, v)]); s = a + v * (tau - tc) - at
        fy = lift * max(0., np.sin(np.pi * q)) ** .7; fp = float(np.interp(q, [0, .3, .6, 1], [42, 12, 4, 14]))
    P = tc + T
    arm = spl(tau, [(0, (.30, -.85, .15)), (tc * .45, (.32, -.85, -.55)), (tc, (.34, -.3, 1)), (tc + T * .5, (.36, .18, 1)), (tc + T * .82, (.32, -.55, .75))], P)
    eb = float(spl(tau, [(0, 34), (tc * .45, 30), (tc, 30), (tc + T * .5, 28)], P))
    lean = float(spl(tau, [(0, 22), (tc * .45, 32), (tc, 14), (tc + T * .5, 13), (tc + T * .85, 16)], P))
    return dict(y=float(y), at=float(at), s=float(s), fy=float(fy), fp=fp, lean=lean, eb=eb, u=tuple(float(x) for x in arm))

def row(id, name, m, tc, T, d, lift, obstacle, side=False, tuck=.06, **kw):
    """One rebound per loop. The row of cones or hurdles moves back under the body by one place in it."""
    P = tc + T; t0 = tc * .45
    def state(t):
        k, tau = divmod(t + t0 + 1e-9, P); h = hop(tau, tc, T, d, lift); return h, h['s'] + k * d, max(0., np.sin(np.pi * (tau - tc) / T)) ** 2 if tau > tc else 0.
    def pose(t):
        h, _, air = state(t); k = {'fz': float(tuck * air), 'drop': .006 - h['y'] / 1.82, 'fy': h['fy'], 'fp': h['fp'], 'u': h['u'], 'eb': h['eb'], 'nod': -.3 * h['lean']}
        if side: k.update(hip=(h['at'], 0, -.07), lean=h['lean'] * .8, pside=-30 * h['at'])
        else: k.update(hip=(0, 0, h['at']), lean=h['lean'])
        return k
    def gear(g):
        for n in range(-4, 5):
            def at(i, n=n):
                q = ((n + .5) * d - state(i / (g.n - 1) * P)[1]) * g.S
                return V(q, 0, .04 * g.S) if side else V(0, 0, q + .04 * g.S)
            obstacle(g, at)
    timed(id, name, m, P, pose, dict(BASE, fw=.072, fo=6, tw=82), stand='LR', gear=gear, fast=260, **kw)

F = 1 / FPS_KEYS
row('kinetic-front-cone-hops-or-hurdle-hops', 'Front Cone Hops (or hurdle hops)', 'q g.9 ca.8 h.7 ab.4 ad.4', 5 * F, 6 * F, .85, .37, lambda g, at: cone(g, h=.23, at=at), camera=(1, .2, .55))
row('kinetic-hurdle-hops', 'Hurdle Hops', 'h g.9 q.8 ca.8 ab.4 ad.4', 6 * F, 7 * F, .95, .47, lambda g, at: hurdle(g, h=.32, w=.62, at=at), tuck=.15, camera=(1, .2, .55))
row('kinetic-lateral-cone-hops', 'Lateral Cone Hops', 'ad ab.8 g.8 ca.7 q.7 h.6', 5 * F, 6 * F, .80, .38, lambda g, at: cone(g, h=.23, at=at), side=True, camera=(.3, .25, 1))

# --- hops on one leg along two cones, a jump to turn round, and back on the other leg
def single(t):
    """Returns the key at t and how far the ground has moved. Half a loop: stand, two hops, both feet down, jump round, the other knee up."""
    HALF = 62 * F; half = int(t // HALF + 1e-9); u = t - half * HALF
    tc, T, d = 5 * F, 6 * F, .62; P = tc + T; H = 9.81 * T * T / 8
    start = 6 * F; end = start + T + P + tc      # first take-off, last moment of the second landing
    W = .10; s = 0.; y = 0.; at = 0.; fy = 0.; fp = 0.; lean = 10.; arm = (.22, -1, .05); eb = 48.; free = 1.; turn = 0.
    def one(tau, last=False):      # a hop on one leg, tau from take-off; after the last one the body stays down
        if tau < T:
            q = tau / T; y = .03 - .03 * q + 4 * H * q * (1 - q); at = path(tau, [(0, .08, 1.0), (T, -.07, .8)]); return y, at, .08 + (d - .15) / T * tau - at, .30 * max(0., np.sin(np.pi * q)) ** .7, float(np.interp(q, [0, .35, .65, 1], [42, 8, 4, 14]))
        q = tau - T; up_ = (tc, -.02, 0) if last else (tc, .03, 1.7); on = (tc, .02, 0) if last else (tc, .08, 1.0)
        return path(q, [(0, 0, -2.0), (tc * .45, -.13, 0), up_]), path(q, [(0, -.07, .8), on]), d, 0., float(np.interp(q, [0, .07, tc * .45, tc * .75, tc], [14, 0, 2, 0 if last else 12, 0 if last else 42]))
    if u < start:
        y = path(u, [(0, -.02, 0), (start * .55, -.14, 0), (start, .03, 1.7)]); at = path(u, [(0, 0, 0), (start * .55, 0, 0), (start, .08, 1.0)]); fp = float(np.interp(u, [0, start * .6, start], [0, 4, 42]))
    elif u < start + P:
        y, at, s, fy, fp = one(u - start)
    elif u < end:
        y, at, s, fy, fp = one(u - start - P, True); s += d
    else:
        s = 2 * d
    q = u - start
    if 0 <= q < end - start:
        tau = q % P; lean = float(spl(tau, [(0, 13), (T * .5, 14), (T, 17), (T + tc * .45, 27)], P)); eb = 48.
        arm = tuple(float(v) for v in spl(tau, [(0, (.24, -.45, .9)), (T * .5, (.24, -.3, 1)), (T, (.24, -.9, .1)), (T + tc * .45, (.26, -.9, -.45))], P))
        if q >= P + T:      # the arms come down to the sides
            lean = float(path(tau, [(T, 17, 0), (T + tc * .45, 26, 0), (P, 17, 0)])); arm = tuple(float(v) for v in path(tau, [(T, np.array((.24, -.9, .1)), 0), (T + tc * .45, np.array((.25, -.95, -.2)), 0), (P, np.array((.24, -1, .05)), 0)]))
    else:
        lean = float(spl(u, [(0, 16), (start * .55, 26), (start, 13), (end, 17), (end + 5 * F, 8), (end + 12 * F, 22), (end + 18 * F, 14), (end + 24 * F, 22), (HALF - 5 * F, 8)], HALF))
        arm = tuple(float(v) for v in spl(u, [(0, (.24, -.9, -.2)), (start * .55, (.26, -.9, -.45)), (start, (.24, -.45, .9)), (end, (.24, -1, .05)), (end + 6 * F, (.24, -1, .05)), (end + 12 * F, (.26, -.9, -.4)), (end + 17 * F, (.24, -.3, .9)), (end + 24 * F, (.24, -.9, .3)), (HALF - 5 * F, (.22, -1, .05))], HALF))
    # after the landing: the knee comes down (end + 6), dip (end + 11), jump round (end + 13 .. 19), the other knee comes up
    if u >= end:
        a, down, take, land = end, end + 6 * F, end + 13 * F, end + 19 * F
        if u < down: s = 2 * d; y = path(u, [(end, -.02, 0), (down, -.01, 0)]); at = path(u, [(end, .02, 0), (down, 0, 0)]); free = 1 - float(ease((u - end) / (down - end)))
        elif u < take: y = path(u, [(down, -.01, 0), (down + 4 * F, -.13, 0), (take, .03, 1.5)]); fp = float(np.interp(u, [down, take - 3 * F, take], [0, 2, 40])); free = 0.
        elif u < land:
            q = (u - take) / (land - take); y = .03 - .03 * q + 4 * H * q * (1 - q); fy = .19 * np.sin(np.pi * q); fp = float(np.interp(q, [0, .4, 1], [40, 12, 14])); free = 0.; turn = 180 * float(ease(q))
        else:
            turn = 180.; y = path(u, [(land, 0, -1.6), (land + 3 * F, -.13, 0), (land + 8 * F, -.01, 0), (HALF, -.02, 0)]); fp = float(np.interp(u, [land, land + 2 * F], [14, 0])); free = float(ease((u - land - 4 * F) / (9 * F))) if u > land + 4 * F else 0.
    # which leg hops: R in the first half, L in the second
    stand, other = ('R', 'L') if half % 2 == 0 else ('L', 'R')
    if half % 2: turn = 180 - turn; s = 2 * d - s
    if u >= end + 19 * F: stand, other = other, stand      # landed on the other leg
    back = turn > 90; k = {'hip': (0, 0, -at if back else at), 'turn': turn, 'drop': .006 - y / 1.82, 'lean': lean, 'nod': -.3 * lean}
    k.update({'fy' + stand: float(fy), 'fp' + stand: fp, 'fz' + stand: 0.})
    # the free leg: knee up in front, the foot behind the other shin
    lifted = dict(fz=at - .04, fy=.38 + max(y, -.08) + .25 * fy, fp=38.); down_ = dict(fz=0., fy=float(fy), fp=fp)
    k.update({n + other: float(down_[n] + (lifted[n] - down_[n]) * free) for n in lifted})
    for side in 'LR': k['u' + side] = (arm[0] + (.16 * free if side == other else .04), arm[1], arm[2]); k['eb' + side] = eb      # clear of the raised knee
    # over the standing foot while one leg is in the air
    k['hip'] = (float((1 if stand == 'R' else -1) * (-1 if back else 1) * .05 * free), 0, k['hip'][2]); k['pside'] = 0.
    return k, float(s)
def two_cones(g):
    for n in (0, 1):
        cone(g, h=.16, at=lambda i, n=n: V(0, 0, ((n + .5) * .62 - single(i / (g.n - 1) * 124 * F)[1]) * g.S))      # as far from the toes facing either way
timed('kinetic-single-leg-hop-progression', 'Single-Leg Hop Progression', 'q ab.8 ad.6 ca.9 h.6', 124 * F, lambda t: single(t)[0], dict(BASE, fw=.055, fo=4, tw=82), stand='', gear=two_cones, fast=280, camera=(1, .22, .5))

# --- hop over a cone and back, twice, then sprint to the next cone
def side_sprint():
    tc, T, X = 5 * F, 6 * F, .38; P = tc + T; H = 9.81 * T * T / 8; D = 5.0; W = .11
    hops = 4; t_go = 8 * F; t_end = t_go + T + (hops - 1) * P + tc      # first take-off; the last landing has been absorbed
    run = 24 * F; SEC = round((t_end + run + 12 * F) / F) * F      # the loop
    def moved(t):      # the sprint: up to speed and down again
        q = min(1, max(0, (t - t_end) / run)); r = .28
        v = 1 / (1 - r)
        return D * (v * q * q / (2 * r) if q < r else v * (q - r / 2) if q < 1 - r else 1 - v * (1 - q) ** 2 / (2 * r))
    STEP = 4 * F; contact = 2 * F; n_steps = 5; first = t_end + 3 * F
    falls = [first + j * STEP for j in range(n_steps)]
    lead, end = .22, t_end + run
    on = lambda j: (falls[j], falls[j] + contact + (F if j == 4 else 0), moved(falls[j]) + lead)
    # where each foot stands: (from, to, place on the ground). The left one steps first
    plants = {1: [(0, t_end, 0.), on(0), on(2), on(4), (end + F, 1e3, D)], 0: [(0, falls[0], 0.), on(1), on(3), (end - F, 1e3, D)]}      # the right one pushes off first, a long way back
    speed = lambda t: (moved(t + .005) - moved(t - .005)) / .01
    def feet_run(t, k):
        """One foot while sprinting: k 0 is R, 1 is L. Returns (fz, fy, fp) in the picture."""
        P_ = plants[k]
        for j, (c, o, Z) in enumerate(P_):
            if c <= t <= o: q = min(1, (t - c) / (o - c)) if o < 100 else 0; return Z - moved(t), 0., float(np.interp(q, [0, .5, 1], [0, 4, 40]) if 0 < c and o < 100 else 0)
            if j + 1 < len(P_) and o < t < P_[j + 1][0]:
                c1, _, Z1 = P_[j + 1]; q = (t - o) / (c1 - o)
                fz = herm(t, o, Z - moved(o), -speed(o), c1, Z1 - moved(c1), -speed(c1))
                return float(fz), (.22 if j == 0 else .34) * max(0., np.sin(np.pi * q ** .8)) ** .9, float(40 * (1 - q) * (j > 0 or k == 0) + 30 * np.sin(np.pi * q))
        return 0., 0., 0.
    def pose(t):
        xc = -X; y = 0.; at = 0.; fy = 0.; fp = 0.; lean = 14.; hz = 0.; feet = None
        def legs(xc, R, L): return {'fwR': (W + xc) / 1.82, 'fwL': (W - xc) / 1.82, 'fzR': float(R[0]), 'fyR': float(R[1]), 'fpR': float(R[2]), 'fzL': float(L[0]), 'fyL': float(L[1]), 'fpL': float(L[2])}
        hx = -X
        if t < t_go:
            y = path(t, [(0, -.02, 0), (t_go * .55, -.14, 0), (t_go, .03, 1.6)]); fp = float(np.interp(t, [0, t_go * .6, t_go], [0, 3, 42])); hx = path(t, [(0, -X, 0), (t_go * .55, -X - .02, 0), (t_go, -X + .11, 1.3)])
            lean = float(np.interp(t, [0, t_go * .55, t_go], [16, 26, 14])); arm = (.24, -.95, float(np.interp(t, [0, t_go * .55, t_go], [.1, -.4, .8])))
        elif t < t_end:
            j = min(hops - 1, int((t - t_go) / P + 1e-9)); tau = t - t_go - j * P; sg = 1 if j % 2 == 0 else -1      # to +x, then back
            if tau < T:
                q = tau / T; y = .03 - .03 * q + 4 * H * q * (1 - q); e = tau / T; fy = .38 * max(0., np.sin(np.pi * q)) ** .7; fp = float(np.interp(q, [0, .35, .65, 1], [42, 10, 4, 14]))
                xc = sg * (-X + 2 * X * (.3 * e + .7 * e * e * (3 - 2 * e))); hx = path(tau, [(0, sg * (-X + .11), sg * 1.4), (T, sg * (X - .11), sg * 1.4)])
                lean = float(np.interp(q, [0, .5, 1], [14, 13, 20])); arm = (.24, float(np.interp(q, [0, .5, 1], [-.5, -.3, -.85])), float(np.interp(q, [0, .5, 1], [.85, 1, .2])))
            else:
                q = tau - T; last = j == hops - 1
                y = path(q, [(0, 0, -2.0), (tc * .45, -.15, 0), (tc, .0 if last else .03, .6 if last else 1.6)]); fp = float(np.interp(q, [0, .07, tc * .45, tc * .75, tc], [14, 0, 2, 4 if last else 12, 4 if last else 42]))
                xc = sg * X; hx = path(q, [(0, sg * (X - .11), sg * 1.4), (tc * .5, sg * (X + .02), 0), (tc, sg * (X - (.0 if last else .11)), -sg * (0 if last else 1.3))])
                lean = float(np.interp(q, [0, tc * .45, tc], [20, 30, 18 if last else 14])); arm = (.26, -.9, float(np.interp(q, [0, tc * .45, tc], [.15, -.4, .2 if last else .8])))
        if t < t_end:
            k = legs(xc, (0, fy, fp), (0, fy, fp)); k.update(hip=(float(hx), 0, -.02), pside=float(-30 * (hx - xc)), uR=arm, uL=arm, eb=48., twist=0.)
        else:
            R, L = feet_run(t, 0), feet_run(t, 1); k = legs(-X, R, L)
            go = float(np.interp(t, [t_end, t_end + 4 * F, end - 6 * F, end + 3 * F], [0, 1, 1, 0])); push = float(np.interp(t, [t_end, t_end + 4 * F, t_end + 8 * F, t_end + 13 * F], [0, 1, 1, 0]))      # leaning hard into the start
            ph = (t - first) / (2 * STEP); sw = -float(np.cos(2 * np.pi * ph)) * go      # + : the R foot is ahead, so the R arm is back
            y = -.04 * go - .075 * push + .02 * go * float(np.cos(2 * np.pi * (t - first - .5 * STEP) / STEP))
            a = lambda s_: (.22, -1, float((1 - go) * .1 + np.tan(np.radians(6 + 52 * s_ * go))))
            lean = 14 + 8 * go + 9 * push
            k.update(hip=(-X, 0, float(.03 * go + .06 * push)), pside=0., uR=a(-sw), uL=a(sw), eb=48 + 42 * go, twist=7 * sw)
        k.update(drop=.006 - float(y) / 1.82, lean=lean, nod=-.3 * lean)
        return k
    def gear(g):
        for n in range(-5, 6):      # far past the picture both ways, so that the first and the last frame show the same cones
            cone(g, h=.23, at=lambda i, n=n: V(0, 0, (n * D - moved(i / (g.n - 1) * SEC) + .04) * g.S))
    timed('kinetic-side-hop-sprint', 'Side Hop-Sprint', 'q ca.8 g.8 ab.6 ad.6 h.6', SEC, pose, dict(BASE, fo=6, tw=82), stand='', gear=gear, fast=260, camera=(.75, .3, 1))
side_sprint()
