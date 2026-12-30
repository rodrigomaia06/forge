"""Ball sports of Forge: one gesture per exercise, written in seconds.

Every clip has one key per solved frame (15 a second). The ball's way is given first (in the hands, then a
true parabola), the hands are solved to lie on it, and a foot or forearm that meets a ball is found on the
posed skin, so that the ball touches it at the moment it changes speed.
Side 'L' is the body's RIGHT (negative x).
"""
from lib import *
import numpy as np
from body import Body, two_bone, turn, cross, ease
from rig import Rig
from sets.forge_props import ball, hoop, wall, net, put, aim, _cone

B = Body(Rig('body-palm-flat-male')); S = B.h / 1.82; G = 9.81 / S      # places below are in the metres of the key poses
HIP = float(B.p['hips'][1] / S); RAD = dict(football=.11, basketball=.12, volleyball=.105, rugby=.093)
TRACE = {}      # ball centres of the last gear drawn, in the room (for measuring)
A = lambda *v: np.array(v, float)

# --------------------------------------------------------------------------------------------- curves
def curve(pts, T):
    """A smooth loop through (time, value): no overshoot, a key equal to its neighbour is a rest."""
    pts = sorted(pts, key=lambda q: q[0]); t = np.array([q[0] for q in pts], float); v = np.array([np.atleast_1d(q[1]) for q in pts], float); n = len(t)
    if n == 1: return lambda x: v[0]
    h = np.array([(t[(i + 1) % n] - t[i]) % T for i in range(n)]); h[h <= 0] = T; d = (np.roll(v, -1, 0) - v) / h[:, None]
    m = np.zeros_like(v)
    for i in range(n):
        a, b = d[i - 1], d[i]; wa, wb = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]; ok = a * b > 0
        m[i] = np.where(ok, (wa + wb) / (wa / np.where(ok, a, 1) + wb / np.where(ok, b, 1)), 0)
    def f(x):
        x = (x - t[0]) % T; u = (t - t[0]) % T; i = int(np.searchsorted(u, x, 'right') - 1); s = (x - u[i]) / h[i]; j = (i + 1) % n
        return (2 * s**3 - 3 * s * s + 1) * v[i] + (s**3 - 2 * s * s + s) * h[i] * m[i] + (-2 * s**3 + 3 * s * s) * v[j] + (s**3 - s * s) * h[i] * m[j]
    return f

def tracks(keys, T, base):
    """keys: [(time, {channel: value})]. Each channel runs through the keys that name it."""
    names = {n for _, k in keys for n in k}; C = {n: curve([(t, k[n]) for t, k in keys if n in k], T) for n in names}
    def f(x):
        out = dict(base)
        for n, c in C.items(): v = c(x); out[n] = float(v[0]) if len(v) == 1 else tuple(float(q) for q in v)
        return out
    return f

def fly(a, b, T, s):
    """Free flight from a to b in T seconds, s seconds after a."""
    s = float(s); q = a + (b - a) * s / T; q[1] += .5 * G * s * (T - s); return q
def vel(a, b, T, at):
    """Speed of that flight at its start (at=0) or end (at=1)."""
    v = (b - a) / T; v[1] += .5 * G * T * (1 - 2 * at); return v
def herm(a, va, b, vb, T, s):
    u = s / T
    return (2 * u**3 - 3 * u * u + 1) * a + (u**3 - 2 * u * u + u) * T * va + (-2 * u**3 + 3 * u * u) * b + (u**3 - u * u) * T * vb

# --------------------------------------------------------------------------------------------- arms solved from where the hand is to be
def rest_hand(k):
    R0 = B.p['gripR' + k]; along = unit(R0[:, 1]); along = along if along @ (B.p['grip' + k] - B.p['wrist' + k]) > 0 else -along
    t = X * (-1 if k == 'L' else 1); t = unit(t - along * (t @ along)); return along, unit(Z - along * (Z @ along) - t * (Z @ t))
REST = {k: rest_hand(k) for k in 'LR'}
TW = np.arange(-20, 201, 5.); WR = np.arange(-55, 56, 5.)

def arm(p, k, grip, fingers, palm, pole, mem, on=None):
    """fk values of arm k that put the fist at `grip` with the fingers and the palm facing as given (room directions).
    on=(centre, r): the hand holds a ball; it is laid on it along the way the palm can really face."""
    sd = -1 if k == 'L' else 1; Yw = yaw(p.get('turn', 0))
    P = Yw @ pitch(p.get('lean', 0)) @ roll(p.get('pside', 0)) @ yaw(p.get('pturn', 0)); C = P @ yaw(p.get('twist', 0)) @ roll(p.get('side', 0)) @ pitch(p.get('bend', 0))
    hips = A(*p['hip']) * S; waist = hips + P @ (B.p['waist'] - B.p['hips']); sh0 = B.p['shoulder' + k] - B.p['waist']
    g = A(*grip) * S; N = unit(A(*palm)); F = A(*fingers); F = unit(F - N * (F @ N)); pole = unit(A(*pole))
    fa = B.p['wrist' + k] - B.p['elbow' + k]; a = unit(fa); along, pr = REST[k]
    Q = mem.get('Q' + k, np.eye(3)); u = unit(g - waist - C @ sh0); tw, wr = mem.get(k, (90, 0))
    for it in range(7 if on else 5):
        if on and it > 1: g = (A(*on[0]) - (Q @ pr) * (on[1] + .046)) * S
        c = C.T @ u; up = float(ease((np.degrees(np.arccos(np.clip(-c[1], -1, 1))) - 50) / 115)); f_ = c[2]
        sh = waist + C @ (sh0 + V(-sd * .020 * up, .040 * up, .012 * max(0, f_) * (1 - up) - .024 * max(0, -f_)))
        W = g - Q @ B.grip[k]; d0 = W - sh; far = (B.upper + B.fore) * .9995
        if np.linalg.norm(d0) > far: W = sh + d0 * far / np.linalg.norm(d0)
        E = two_bone(sh, W, B.upper, B.fore, pole)[0]; u = unit(E - sh); d = unit(W - E)
        e = max(np.arccos(np.clip(u @ d, -1, 1)), np.radians(4)); el = np.cos(e) * u - d
        el = unit(el) if np.linalg.norm(el) > .02 else pole
        el = unit(el - u * (el @ u)); d = np.cos(e) * u - np.sin(e) * el; f = -np.sin(e) * u - np.cos(e) * el
        F0 = turn(fa, Z, d, f); axis = cross(a, Z)
        best = 1e9
        for t in TW:
            M = F0 @ rot(a, t * sd)
            for w in WR:
                Q_ = M @ rot(axis, w); err = .25 * np.sum((Q_ @ along - F)**2) + np.sum((Q_ @ pr - N)**2) + (w / 160)**2 + ((t - tw) / 250)**2 + ((w - wr) / 200)**2
                if err < best: best, bt, bw, bQ = err, t, w, Q_
        Q = bQ
    mem[k] = (bt, bw); mem['Q' + k] = Q; mem['err' + k] = max(mem.get('err' + k, 0), best)
    back = lambda v: (float(sd * (Yw.T @ v)[0]), float((Yw.T @ v)[1]), float((Yw.T @ v)[2]))
    return {f'u{k}': back(u), f'el{k}': back(el), f'eb{k}': float(np.degrees(e)), f'tw{k}': float(bt), f'wr{k}': float(bw)}

def on_ball(c, r, palm, out=.046):
    """Where the fist is when its palm lies on the ball at c (palm: from the hand towards the ball)."""
    n = unit(A(*palm)); return c - n * (r + out)

# --------------------------------------------------------------------------------------------- feet
def feet(L=None, R=None):
    """L/R: (out, lift, forward, toes down, toes out) of a foot."""
    o = {}
    for k, v in (('L', L), ('R', R)):
        x, y, z, fp, fo = v; o.update({f'fw{k}': x / 1.82, f'fy{k}': y, f'fz{k}': z, f'fp{k}': fp, f'fo{k}': fo})
    return o

# --------------------------------------------------------------------------------------------- the clip
def samples(T): return int(round(T * 30)) // 2
def clip(fid, name, muscle, T, pose, hands, gear, camera, base=None, **modes):
    """pose(t) -> trunk, legs; hands(t) -> {side: (grip, fingers, palm, pole)} or ready fk values."""
    n = samples(T); mem = {}; keys = []
    for pass_ in range(2):      # twice, so that the hand turn of the first key follows from the last
        keys = []
        for j in range(n):
            t = j * T / n; p = dict(pose(t))
            for k, sd in (('L', -1), ('R', 1)):      # the engine tips a planted foot about a point above the floor: put it back, so that the ball of the foot stays
                if 'fp' + k in p:
                    w = float(np.clip(1 - p.get('fy' + k, 0) / .05, 0, 1)); v = yaw(sd * p.get('fo' + k, 9)) @ pitch(p['fp' + k]) @ V(0, -(B.p['ankle' + k][1] - .004), 0)
                    p['fz' + k] = p.get('fz' + k, 0) - w * float(v[2]) / S; p['fw' + k] = p.get('fw' + k, .072) - w * sd * float(v[0]) / B.h
            for k, v in hands(t).items(): p.update(v if isinstance(v, dict) else arm(p, k, *v[:4], mem, *v[4:]))
            keys.append(p)
    ex(name, muscle, keys, T, None, base or {}, id='forge-' + fid, flow=True, rig='palm-flat', camera=camera,
       gear=lambda g: gear(g, lambda i: (i % (g.n - 1)) * T / n), root='fix', fast=170, stiff=True, **modes)

def skin(g, i, joints):
    """Posed skin points of the joints named at frame i."""
    rig = g.b.rig
    ids = np.nonzero(np.isin(rig.weight.argmax(1), [rig.joints.index(j) for j in joints]))[0]
    return rig.pose(g.M[i])[ids]
def snap(c, way, r, pts):
    """Moves c along `way` (away from the body part) until the ball of radius r just touches the points."""
    w = unit(A(*way)); d = pts - c; a = d @ w; side = np.sum(d * d, 1) - a * a; m = side < r * r
    return c + w * float((a[m] + np.sqrt(r * r - side[m])).max()) if m.any() else c

def show(g, kind, path, spin=None, key=None):
    """Draws the ball; path(i) -> metres of the room."""
    P = np.array([path(i) for i in range(g.n)]); TRACE[key or kind] = (P, RAD[kind])
    ball(g, kind, lambda i: P[i], spin)

# ============================================================================================ basketball
def dribble():
    """Low crossover: two bounces to a side, the second across the body to the other hand."""
    R = RAD['basketball']
    T = 2.4; u = 1 / 15
    # one bounce: in the hand 4 frames, down 2 frames, up 3 frames
    X0, Z0 = .40, .34; LOW, CATCH, TOP = R, .50, .62
    hold, down, up = 4 * u, 2 * u, 3 * u; per = hold + down + up
    ev = []      # (start of contact, catch point, release point, floor point, next catch)
    for n in range(4):
        s = -1 if n < 2 else 1; cross_ = n % 2 == 1
        a = A(s * X0, CATCH, Z0); rel = A(s * (.27 if cross_ else X0), .47 if cross_ else .46, Z0 + .02)
        nxt = A(-s * X0 if cross_ else s * X0, CATCH, Z0); floor = A(0 if cross_ else s * X0, LOW, Z0 + .05)
        ev.append((n * per, a, rel, floor, nxt, s, cross_))
    def path(t):
        t %= T; n = int(t / per + 1e-6); t0, a, rel, floor, nxt, s, cr = ev[n]; t -= t0
        pa = ev[n - 1]; va = vel(pa[3], a, up, 1); vr = vel(rel, floor, down, 0)
        if t < hold:
            top = A((a[0] + rel[0]) / 2 + (s * .02 if cr else 0), TOP, Z0); h = hold * .55
            return herm(a, va, top, (rel - a) / hold * .6, h, t) if t < h else herm(top, (rel - a) / hold * .6, rel, vr, hold - h, t - h)
        if t < hold + down: return fly(rel, floor, down, t - hold)
        return fly(floor, nxt, up, t - hold - down)
    stance = dict(hip=(0, HIP - .24, -.16), lean=36, bend=6, nod=-30, kn=(.34, .2, 1), **feet((.34, 0, .06, 0, 16), (.34, 0, -.06, 0, 16)))
    pose = tracks([(0, dict(hip=(-.04, HIP - .24, -.16), twist=-6, side=3)), (per * .5, dict(hip=(-.05, HIP - .265, -.16))), (per, dict(hip=(-.02, HIP - .23, -.16), twist=-2)),
                   (1.5 * per, dict(hip=(-.02, HIP - .265, -.16))), (2 * per, dict(hip=(.04, HIP - .24, -.16), twist=6, side=-3)), (2.5 * per, dict(hip=(.05, HIP - .265, -.16))),
                   (3 * per, dict(hip=(.02, HIP - .23, -.16), twist=2)), (3.5 * per, dict(hip=(.02, HIP - .265, -.16)))], T, stance)
    def side_hand(t, k):
        s = -1 if k == 'L' else 1; mine = [e for e in ev if e[5] == s]; first = mine[0][0]; rel_t = mine[1][0] + hold
        w = (t - first) % T      # 0: this hand receives the ball
        def palm(tt):
            n = int((tt % T) / per + 1e-6); c = ev[n][6]; q = (tt % T - ev[n][0]) / hold
            return unit(A(-s * (.9 * float(ease(q)) if c else 0), -1, .06))
        def of(tt):
            c = path(tt); pm = palm(tt); return on_ball(c, R, pm), pm
        in_hand = w < hold - 1e-6 or (per - 1e-6 <= w < per + hold - 1e-6)
        guard = A(s * .42, .88, .26); gp = unit(A(-s * .4, -.6, .2))
        if in_hand: g_, pm = of(t)
        else:
            ride = lambda tt: (path(tt)[1], of(tt))
            if w < 2 * per:      # waits above the ball between its own two touches
                a, pa = of(first + hold); b, pb = of(first + per); q = (w - hold) / (per - hold); g_ = a + (b - a) * ease(q) + A(0, .045 * np.sin(np.pi * q), 0); pm = unit(pa + (pb - pa) * q)
            else:      # guards, then comes down to meet the pass
                a, pa = of(first + per + hold); b, pb = of(first + T)
                q = (w - per - hold) / (T - per - hold); c_ = curve([(0, a), (.18, a + A(-s * .06, -.02, .02)), (.45, guard), (.62, guard), (1, b)], 1.0001)
                g_ = c_(min(q, 1)); pm = unit(curve([(0, pa), (.45, gp), (.62, gp), (1, pb)], 1.0001)(min(q, 1)))
        return g_, (-s * .10, -.30 if g_[1] > .7 else -.12, 1), pm, (s * .8, .2, -.7), (path(t), R) if in_hand else None
    hands = lambda t: {k: side_hand(t, k) for k in 'LR'}
    def gear(g, at):
        show(g, 'basketball', lambda i: path(at(i)) * S, lambda i: rot(X, 90 * (int(at(i) / per + 1e-6) + max(0, (at(i) % per) - hold) / (per - hold)) if at(i) < T - 1e-6 else 0), 'bb-drill')
    clip('basketball-drills', 'Basketball Drills', 'q ca.6 g.5 fa.5 co.4', T, pose, hands, gear, (-.45, .30, 1))
dribble()

def shot(fid, name, jump):
    """A right-handed shot: jump shot (game) or free throw (practice, the feet stay)."""
    R = RAD['basketball']
    T = 3.6 if jump else 3.8; u = 1 / 15
    RIM = A(0, 2.30, 1.22)
    if jump:
        t_dip, t_set, t_off, t_rel = 7 * u, 13 * u, 13 * u, 17 * u; air = 7 * u; H = G * air * air / 8; t_land = t_off + air
    else:
        t_dip, t_set, t_rel = 9 * u, 15 * u, 18 * u; H = 0
    lift = lambda t: H - .5 * G * (t - t_off - air / 2)**2 if jump and t_off < t < t_off + air else 0.
    # --- body
    fR, fL = (.17, 0, .06, 0, 8), (.17, 0, -.06, 0, 12)      # (library side L = right foot, a little ahead)
    stance = dict(kn=(.16, 0, 1), pturn=8, nod=-4)
    tip = .0 if jump else 1
    def P(z, y, lean, fp=0, fy=0, nod=-4, fz=(0, 0)):
        return dict(hip=(0, HIP + y, z), lean=lean, nod=nod, **feet((fR[0], fy, fR[2] + fz[0], fp, fR[4]), (fL[0], fy, fL[2] + fz[1], fp, fL[4])))
    if jump:
        keys = [(0, P(-.02, -.07, 8)), (t_dip, P(-.09, -.21, 17)), (10 * u, P(-.075, -.207, 15, 0)), (11 * u, P(-.055, -.168, 11, 8)), (12 * u, P(-.025, -.085, 5, 26)), (t_off, P(0, .045, 0, 46)),
                (t_land, P(0, .035, 1, 36)), (t_land + u, P(-.02, -.07, 5, 14)), (t_land + 2 * u, P(-.05, -.135, 11)), (t_land + 3 * u, P(-.07, -.165, 14)), (t_land + 9 * u, P(-.01, -.02, 3)), (2.4, P(-.01, -.02, 3, nod=-8)), (3.2, P(-.03, -.07, 8, nod=2))]
    else:
        keys = [(0, P(-.02, -.06, 7)), (3 * u, P(-.02, -.05, 6)), (t_dip, P(-.08, -.19, 14)), (t_set, P(-.01, -.05, 5, 8)), (t_rel, P(.03, .075, 0, 42)), (t_rel + 8 * u, P(.03, .075, 0, 42)),
                (2.3, P(0, -.005, 1, nod=-8)), (2.9, P(-.01, -.02, 3, nod=-4)), (3.45, P(-.02, -.06, 7, nod=3))]
    body = tracks(keys, T, stance)
    def pose(t):
        p = body(t); h = lift(t)
        if h > 0:
            q = (t - t_off) / air; y0 = body(t_off)['hip'][1]; y1 = body(t_land)['hip'][1]
            p['hip'] = (p['hip'][0], y0 + (y1 - y0) * q + h, p['hip'][2])
            for k in 'LR': p['fy' + k] = h * float(min(1, q * 4, (1 - q) * 4))**.3 if h > 0 else 0; p['fp' + k] = 46 - 12 * float(ease(q)) 
        return p
    # --- ball
    lift_h = lift(t_rel)
    catch = A(-.03, 1.18, .47); dipb = A(-.10, 1.04 if jump else 1.0, .47)
    face = A(-.16, 1.52, .50) if jump else A(-.15, 1.45, .50)
    setp = A(-.18, 1.93 if jump else 1.84, .34 if jump else .41)
    rel = A(-.16, 2.04 + lift_h, .42) if jump else A(-.16, 2.04, .45)
    ft = 9 * u if jump else 10 * u
    rim = RIM.copy()
    v_rel = vel(rel, rim, ft, 0)
    floor = A(0, R, 1.12); fall = .40; back = 2 * .0 + (.80 if jump else .80)
    t_rim = t_rel + ft; t_floor = t_rim + 9 * u; t_catch = t_floor + 11 * u
    held = [(0, catch)]
    in_c = curve([(t_catch - T, A(-.02, 1.12, .48)), (0, catch), (t_dip, dipb), (t_dip + 3 * u, face), (t_set + (1 * u if jump else 0), setp), (t_rel, rel)], T)
    under = A(0, rim[1] - .34, rim[2] - .02)
    v_catch = vel(floor, A(-.03, 1.16, .48), t_catch - t_floor, 1)
    def path(t):
        t %= T
        if t_rel <= t < t_rim: return fly(rel, rim, ft, t - t_rel)
        if t_rim <= t < t_rim + 3 * u: s = t - t_rim; return herm(rim, A(0, vel(rel, rim, ft, 1)[1], .5), under, A(0, -2.2, -.2), 3 * u, s)
        if t_rim + 3 * u <= t < t_floor: return fly(under, floor, t_floor - t_rim - 3 * u, t - t_rim - 3 * u)
        if t_floor <= t < t_catch: return fly(floor, A(-.03, 1.16, .48), t_catch - t_floor, t - t_floor)
        c = A(-.03, 1.16, .48); give = 4 * u
        if t >= t_catch:
            s = t - t_catch
            if s < give: return herm(c, v_catch, catch + A(0, -.03, -.01), A(0, 0, 0), give, s)
            return curve([(t_catch + give, catch + A(0, -.03, -.01)), (T, catch), (t_catch, c)], T)(t) if t < T else catch
        if t > t_rel - 2 * u: return herm(in_c(t_rel - 2 * u), (in_c(t_rel - u) - in_c(t_rel - 3 * u)) / (2 * u), rel, v_rel, 2 * u, t - t_rel + 2 * u)
        return in_c(t)
    # --- hands: the right one behind and under, the left one at the side
    def right(t):
        t %= T
        cup = curve([(0, A(.25, .25, 1)), (t_dip, A(.2, .45, 1)), (t_dip + 3 * u, A(.1, .8, .5)), (t_set, A(0, .75, .65)), (t_rel, A(0, .25, 1)), (t_catch - u, A(.55, 0, .8)), (t_catch + 6 * u, A(.3, .2, 1))], T)
        fing = curve([(0, A(.15, 1, .1)), (t_dip, A(.15, 1, .15)), (t_dip + 3 * u, A(.05, .75, -.6)), (t_set, A(0, .65, -.75)), (t_rel, A(0, 1, -.2)), (t_catch - u, A(.1, 1, .2)), (t_catch + 6 * u, A(.15, 1, .1))], T)
        pole = curve([(0, A(-.8, -.6, -.4)), (t_set, A(-.15, -.6, 1)), (t_rel, A(-.4, -.3, 1)), (t_rel + 1.2, A(-.6, -.6, .3)), (t_catch, A(-.8, -.6, -.4))], T)(t)
        if t >= t_catch or t <= t_rel: pm = unit(cup(t)); return on_ball(path(t), R, pm), fing(t), pm, pole, (path(t), R)
        # follow through: the wrist falls forward and stays up while the ball flies
        a = on_ball(rel, R, unit(cup(t_rel))); thru = A(-.15, rel[1] + .07, rel[2] + .07); fall_ = A(-.14, rel[1] - (H if jump else 0) + .02, rel[2] + .14)
        hold_end = t_rel + (1.0 if jump else 1.15); rest_ = on_ball(path(t_catch), R, unit(cup(t_catch)))
        g_ = curve([(t_rel, a), (t_rel + 2 * u, thru), (t_land + 2 * u if jump else t_rel + 8 * u, fall_ if jump else thru), (hold_end, A(-.15, 2.00, .46)), (hold_end + .45, A(-.24, 1.30, .40)), (t_catch - 4 * u, rest_ + A(-.05, .02, -.04)), (t_catch, rest_)], T)(t)
        F = curve([(t_rel, fing(t_rel)), (t_rel + u, A(.02, .85, .45)), (t_rel + 3 * u, A(.05, -.35, 1)), (hold_end, A(.05, -.45, 1)), (hold_end + .45, A(.1, .45, 1)), (t_catch - 4 * u, fing(t_catch)), (t_catch, fing(t_catch))], T)(t)
        pm = curve([(t_rel, cup(t_rel)), (t_rel + u, A(0, -.4, 1)), (t_rel + 3 * u, A(0, -1, -.3)), (hold_end, A(0, -1, -.35)), (hold_end + .45, A(.4, -.5, .5)), (t_catch - 4 * u, cup(t_catch)), (t_catch, cup(t_catch))], T)(t)
        return g_, F, pm, pole
    def left(t):
        t %= T
        cup = curve([(0, A(-1, .15, .15)), (t_set, A(-1, .1, 0)), (t_catch, A(-1, .1, .2))], T)
        fing = curve([(0, A(0, .75, .65)), (t_dip, A(0, .7, .7)), (t_set, A(0, 1, .05)), (t_catch, A(0, .75, .65))], T)
        pole = tuple(curve([(0, A(.8, -.8, .2)), (t_dip + 2 * u, A(.8, -.8, .2)), (t_set, A(1, -.3, .7)), (t_rel, A(1, -.3, .7)), (t_catch, A(.8, -.8, .2))], T)(t))
        off = t_rel - 2 * u
        if t >= t_catch or t <= off: pm = unit(cup(t)); return on_ball(path(t), R, pm), fing(t), pm, pole, (path(t), R)
        a = on_ball(path(off), R, unit(cup(off))); rest_ = on_ball(path(t_catch), R, unit(cup(t_catch)))
        side = A(a[0] + .06, a[1] + (.07 if jump else .05), a[2] - .01)
        hold_end = t_rel + (.55 if jump else .8)
        g_ = curve([(off, a), (t_rel + u, side), (hold_end, A(.20, 1.80, .34)), (hold_end + .55, A(.24, 1.20, .36)), (t_catch - 1 * u, rest_ + A(.08, -.05, -.03)), (t_catch, rest_)], T)(t)
        return g_, fing(t), cup(t), pole
    hands = lambda t: {'L': right(t), 'R': left(t)}
    spin = lambda t: -360 * 3 * min(1, max(0, (t - t_rel) / (t_catch - t_rel)))
    pathx, posex, handsx, spinx, Tx = path, pose, hands, spin, T
    if jump:
        D = 16 * u; Tx = T + D
        dn, fl_, up_ = A(-.27, .78, .40), A(-.29, R, .42), A(-.28, .74, .40); t1, t2, t3 = 5 * u, 7 * u, 10 * u
        def pathx(t):
            t %= Tx
            if t >= D: return path(t - D)
            if t < t1: return herm(catch, A(0, 0, 0), dn, vel(dn, fl_, t2 - t1, 0), t1, t)
            if t < t2: return fly(dn, fl_, t2 - t1, t - t1)
            if t < t3: return fly(fl_, up_, t3 - t2, t - t2)
            return herm(up_, vel(fl_, up_, t3 - t2, 1), catch, A(0, 0, 0), D - t3, t - t3)
        low = tracks([(0, P(-.02, -.07, 8)), (t1, P(-.07, -.15, 17, nod=-10)), (t2 + u, P(-.08, -.17, 19, nod=-12)), (t3 + 2 * u, P(-.06, -.13, 15)), (D, P(-.02, -.07, 8)), (D + .01, P(-.02, -.07, 8))], 9., stance)
        posex = lambda t: low(t % Tx) if t % Tx < D else pose(t % Tx - D)
        top = A(0, -1, .12); c0 = unit(A(.25, .25, 1)); l0 = unit(A(-1, .15, .15))
        def handsx(t):
            t %= Tx
            if t >= D: return hands(t - D)
            w = float(ease(min(1, t / (3 * u)))) if t < t2 else float(ease(min(1, (D - t) / (4 * u))))
            pm = unit(c0 * (1 - w) + (top + A(0, .35, .5) * np.sin(np.pi * w)) * w); F = A(.15, 1, .1) * (1 - w) + A(.1, -.1, 1) * w
            on = t <= t1 + 1e-6 or t >= t3 - 1e-6
            q = (t - t1) / (t3 - t1); c = pathx(t) if on else dn + (up_ - dn) * q + A(0, .03 * np.sin(np.pi * q), 0)
            right_ = (on_ball(c, R, pm), F, pm, (-.8, -.6, -.4)) + (((c, R),) if on else ())
            a = on_ball(catch, R, l0); G_ = A(.30, 1.02, .34)
            g_ = curve([(0, a), (4 * u, G_), (11 * u, G_), (D, a), (D + .01, a)], 9.)(t); v = float(ease(min(1, t / (4 * u), (D - t) / (4 * u))))
            return {'L': right_, 'R': (g_, A(0, .75, .65) * (1 - v) + A(-.1, .35, .95) * v, l0 * (1 - v) + A(-.8, -.4, .2) * v, (.8, -.8, .2))}
        def spinx(t): return 180 * min(1, max(0, (t - t1) / (t3 - t1))) if t % Tx < D else (180 + spin(t - D) * 2.5 / 3 if t < Tx - 1e-6 else -720)
    def gear(g, at):
        hoop(g, 0, RIM[2], h=RIM[1])
        show(g, 'basketball', lambda i: pathx(at(i)) * S, lambda i: rot(X, spinx(at(i))), fid)
    clip(fid, name, 'q g.7 ca.7 fd.6 tr.5 co.4', Tx, posex, handsx, gear, (-1, .16, .42))
shot('basketball-game', 'Basketball Game', True)
shot('basketball-shooting', 'Basketball Shooting Practice', False)

# ============================================================================================ volleyball
def forearm_pass():
    """Drills: passing to oneself off the joined forearms."""
    R = RAD['volleyball']
    T = 13 / 15; u = 1 / 15
    stance = dict(hip=(0, HIP - .17, -.10), lean=27, bend=3, kn=(.24, 0, 1), **feet((.22, 0, .12, 0, 8), (.22, 0, -.12, 0, 14)))
    body = tracks([(0, dict(hip=(0, HIP - .17, -.10), lean=27, nod=-22)), (2 * u, dict(hip=(0, HIP - .10, -.08), lean=22, nod=-30)), (6 * u, dict(hip=(0, HIP - .11, -.085), lean=23, nod=-34)),
                   (10 * u, dict(hip=(0, HIP - .21, -.11), lean=30, nod=-24))], T, stance)
    reach = curve([(0, 42), (2 * u, 33), (5 * u, 36), (10 * u, 45)], T)      # degrees the straight arms point below level
    def platform(t, k):
        p = body(t); sd = -1 if k == 'L' else 1
        P = pitch(p['lean']); C = P @ pitch(p['bend']); waist = A(*p['hip']) * S + P @ (B.p['waist'] - B.p['hips']); sh = (waist + C @ (B.p['shoulder' + k] - B.p['waist'])) / S
        a = np.radians(reach(t)[0]); x = sd * .022; dx = x - sh[0]; L = .66; r = np.sqrt(L * L - dx * dx)
        d = unit(A(dx, -r * np.sin(a), r * np.cos(a)))
        q = pitch(18 if k == 'L' else -12) @ unit(d * A(0, 1, 1)); f = unit(q + A(-sd * .28, 0, 0)); n = pitch(-90) @ unit(q)
        return sh + d * .64 + f * .09, f, n, (sd * .2, -1, -.2)
    def gear(g, at):
        n = g.n - 1
        def rest(i):
            J = g.J; pts = np.concatenate([skin(g, i, [f'fore0{k}', f'fore1{k}', f'fore2{k}']) for k in 'LR'])
            m = sum(g.W[i]['elbow' + k] * .3 + g.W[i]['wrist' + k] * .7 for k in 'LR') / 2
            return snap(m, (0, .80, .60), R + .006, pts)      # out of the sloping platform, not straight up
        c = [rest(0), rest(1)]
        def path(i):
            i %= n
            return c[i] if i < 2 else fly(c[1], c[0], (n - 1) * u, (i - 1) * u)
        show(g, 'volleyball', path, lambda i: rot(X, -360 * at(i) / T), 'vb-drill')
    clip('volleyball-drills', 'Volleyball Drills', 'fd q.8 g.6 ca.4 co.4', T, body, lambda t: {k: platform(t, k) for k in 'LR'}, gear, (-1, .18, .55))
forearm_pass()

def serve():
    """Game: the overhand serve. The ball is tossed by the left hand, struck at full reach, and comes back off the wall and the floor into the left hand."""
    R = RAD['volleyball']
    T = 3.6; u = 1 / 15; WZ = 1.55
    t_lift, t_toss, t_hit = 6 * u, 11 * u, 19 * u; t_wall = t_hit + 4 * u; t_floor = t_wall + 8 * u; t_catch = t_floor + 7 * u
    hold = A(-.10, 1.24, .46); rel = A(-.20, 1.76, .44); hit = A(-.24, 2.19, .30); wp = A(-.14, 1.96, WZ - R); fl = A(-.10, R, .92)
    v_toss = vel(rel, hit, t_hit - t_toss, 0); lift = curve([(0, hold), (t_lift - 3 * u, hold), (t_lift, A(-.10, 1.14, .45))], T)
    up = A(-.10, 1.14, .45)
    def path(t):
        t %= T
        if t < t_lift - 2 * u: return hold.copy() if t < 3 * u else lift(t)
        if t < t_lift: return lift(t)
        if t < t_toss: return herm(up, A(0, 0, 0), rel, v_toss, t_toss - t_lift, t - t_lift)
        if t < t_hit: return fly(rel, hit, t_hit - t_toss, t - t_toss)
        if t < t_wall: return fly(hit, wp, t_wall - t_hit, t - t_hit)
        if t < t_floor: return fly(wp, fl, t_floor - t_wall, t - t_wall)
        if t < t_catch: return fly(fl, hold, t_catch - t_floor, t - t_floor)
        give = 4 * u; low = hold + A(0, -.05, -.01); v = vel(fl, hold, t_catch - t_floor, 1)
        if t < t_catch + give: return herm(hold, v, low, A(0, 0, 0), give, t - t_catch)
        return herm(low, A(0, 0, 0), hold, A(0, 0, 0), T - t_catch - give, t - t_catch - give)
    stance = dict(kn=(.16, 0, 1))
    def P(z, y, lean, turn, twist, nod, side=0, back=0, fpL=0):
        return dict(hip=(0, HIP + y, z), lean=lean, pturn=turn, twist=twist, nod=nod, side=side, **feet((.16, 0, -.20 + back, fpL, 32), (.15, 0, .22, 0, 6)))
    pose = tracks([(0, P(-.02, -.07, 8, -12, -4, 0)), (t_lift, P(-.07, -.11, 8, -16, -6, -4)), (t_toss + u, P(-.06, -.06, -2, -22, -18, -24)), (t_toss + 5 * u, P(-.01, -.05, -5, -22, -24, -26, -3)),
                   (t_hit, P(.09, -.005, 6, -2, 2, -20, 5, 0, 34)), (t_hit + 4 * u, P(.12, -.05, 16, 8, 16, -2, 3, .02, 46)), (t_floor, P(.05, -.04, 8, -4, 0, 0, 0, 0, 18)), (t_catch + 4 * u, P(-.01, -.09, 9, -12, -4, 4))], T, stance)
    hp = lambda t: unit(curve([(0, A(.15, -.1, 1)), (t_toss, A(.1, -.1, 1)), (t_hit, A(0, -.12, 1))], T)(t))
    def right(t):      # library side L
        t %= T
        on_hold = t <= t_lift + 1e-6 or t >= t_catch + 4 * u - 1e-6
        if on_hold: pm = unit(A(.15, -.35, 1)); return on_ball(path(t), R, pm), (.3, .85, .1), pm, (-.8, -.6, -.3), (path(t), R)
        c_hit = on_ball(hit, R, hp(t_hit))
        keys = [(t_lift, on_ball(path(t_lift), R, unit(A(.15, -.35, 1)))), (t_toss, A(-.42, 1.56, .02)), (t_toss + 4 * u, A(-.40, 1.78, -.16)), (t_hit - 2 * u, A(-.36, 1.86, -.14)), (t_hit, c_hit),
                (t_hit + 2 * u, A(-.16, 1.80, .60)), (t_hit + 4 * u, A(-.12, 1.36, .66)), (t_hit + 6 * u, A(-.04, 1.02, .50)), (t_floor, A(-.24, 1.02, .30)), (t_catch, A(-.36, 1.12, .34)), (t_catch + 2 * u, on_ball(hold, R, unit(A(.15, -.35, 1))) + A(-.08, .06, -.05)), (t_catch + 4 * u, on_ball(path(t_catch + 4 * u), R, unit(A(.15, -.35, 1))))]
        g_ = curve(keys + [(0, on_ball(hold, R, unit(A(.15, -.35, 1))))], T)(t)
        if t_hit - 2 * u < t < t_hit:      # the whip up to the ball
            q = (t - (t_hit - 2 * u)) / (2 * u); g_ = A(-.36, 1.86, -.14) * (1 - q) + c_hit * q + A(0, .22, 0) * np.sin(np.pi * q)
        F = curve([(t_lift, A(.3, .85, .1)), (t_toss, A(.3, .5, -.6)), (t_hit - 2 * u, A(.1, .2, -1)), (t_hit, A(0, 1, .15)), (t_hit + 2 * u, A(.2, .2, 1)), (t_hit + 5 * u, A(.2, -.5, 1)), (t_floor, A(.2, 0, 1)), (t_catch + 4 * u, A(.3, .85, .1))], T)(t)
        pm = curve([(t_lift, A(.15, -.35, 1)), (t_toss + 4 * u, A(.2, -.2, 1)), (t_hit, hp(t_hit)), (t_hit + 2 * u, A(0, -1, .3)), (t_hit + 5 * u, A(.3, -1, -.4)), (t_floor, A(1, -.2, 0)), (t_catch + 4 * u, A(.15, -.35, 1))], T)(t)
        pole = curve([(t_lift, A(-.8, -.6, -.3)), (t_toss, A(-1, -.1, -.3)), (t_toss + 4 * u, A(-1, .1, -.4)), (t_hit - 2 * u, A(-.9, .3, -.2)), (t_hit, A(-1, .1, .2)), (t_hit + 3 * u, A(-1, -.5, -.1)), (t_hit + 6 * u, A(-.8, -.6, -.4)), (t_catch + 4 * u, A(-.8, -.6, -.3))], T)(t)
        on = (hit, R) if abs(t - t_hit) < 1e-6 else None
        return g_, F, pm, pole, on
    def left(t):      # library side R
        t %= T
        under = unit(A(-.1, 1, .1))
        if t <= t_toss + 1e-6 or t >= t_catch - 1e-6: return on_ball(path(t), R, under), (-.2, 0, 1), under, (.8, -.8, -.2), (path(t), R)
        a = on_ball(path(t_toss), R, under); b = on_ball(path(t_catch), R, under)
        g_ = curve([(t_toss, a), (t_toss + 2 * u, A(a[0] + .03, 1.90, .44)), (t_hit - 2 * u, A(.04, 1.82, .46)), (t_hit + 4 * u, A(.24, 1.02, .28)), (t_floor, A(.14, 1.00, .36)), (t_catch - 3 * u, A(-.01, .98, .42)), (t_catch, b)], T)(t)
        pm = unit(curve([(t_toss, under), (t_hit - 2 * u, A(-.3, .9, .2)), (t_hit + 4 * u, A(-1, .1, 0)), (t_floor, A(-.5, .8, 0)), (t_catch, under)], T)(t))
        F = curve([(t_toss, A(-.2, 0, 1)), (t_toss + 2 * u, A(0, .7, .7)), (t_hit + 4 * u, A(.1, -.8, .5)), (t_catch, A(-.2, 0, 1))], T)(t)
        return g_, F, pm, (.8, -.8, -.2)
    def gear(g, at):
        wall(g, z=WZ, h=2.3, w=1.1, mid=-.1)
        show(g, 'volleyball', lambda i: path(at(i)) * S, lambda i: rot(X, 360 * 2 * min(1, max(0, (at(i) - t_toss) / (t_catch - t_toss)))), 'vb-game')
    clip('volleyball-game', 'Volleyball Game', 'fd co.6 q.5 g.5 ca.4', T, pose, lambda t: {'L': right(t), 'R': left(t)}, gear, (-1, .14, .32))
serve()

def block():
    """Jump training: a block jump at the net, from a ready stance, both hands reaching over the tape."""
    T = 2.4; u = 1 / 15; air = 8 * u; H = G * air * air / 8; t_off = 12 * u; t_land = t_off + air
    def P(z, y, lean, fp=0, fy=0, nod=-6): return dict(hip=(0, HIP + y, z), lean=lean, nod=nod, **feet((.18, fy, 0, fp, 8), (.18, fy, 0, fp, 8)))
    body = tracks([(0, P(-.02, -.07, 8)), (4 * u, P(-.02, -.07, 8)), (9 * u, P(-.10, -.25, 24, nod=-18)), (10 * u, P(-.08, -.198, 18, 6, nod=-18)), (11 * u, P(-.04, -.10, 8, 26, nod=-17)), (t_off, P(0, .05, 0, 46, nod=-16)), (t_land, P(0, .035, 1, 36)), (t_land + u, P(-.03, -.08, 6, 14)), (t_land + 2 * u, P(-.06, -.155, 13)), (t_land + 3 * u, P(-.08, -.195, 17)),
                   (t_land + 10 * u, P(-.02, -.07, 8))], T, dict(kn=(.18, 0, 1)))
    def pose(t):
        p = body(t)
        if t_off < t < t_land:
            q = (t - t_off) / air; y0 = body(t_off)['hip'][1]; y1 = body(t_land)['hip'][1]; h = H - .5 * G * (t - t_off - air / 2)**2
            p['hip'] = (0, y0 + (y1 - y0) * q + h, p['hip'][2])
            for k in 'LR': p['fy' + k] = h; p['fp' + k] = 46 - 10 * float(ease(q))
        return p
    way = curve([(0, A(.20, 1.44, .30)), (4 * u, A(.20, 1.44, .30)), (9 * u, A(.21, 1.22, .42)), (t_off, A(.19, 1.92, .30)), (t_off + 4 * u, A(.155, 2.25 + H, .27)), (t_land - u, A(.19, 1.98, .31)),
                 (t_land + 3 * u, A(.22, 1.26, .36)), (t_land + 10 * u, A(.20, 1.44, .30))], T)
    pole = curve([(0, A(.7, -.8, -.1)), (t_off + 4 * u, A(1, -.1, .1)), (t_land + 3 * u, A(.7, -.8, -.1))], T)
    def hand(t, k):
        sd = -1 if k == 'L' else 1; m = A(sd, 1, 1)
        return way(t) * m, (-sd * .05, 1, .05 if way(t)[1] > 1.8 else -.1), (0, -.1, 1), pole(t) * m
    clip('volleyball-jump-training', 'Volleyball Jump Training', 'q g.8 ca.8 co.3', T, pose, lambda t: {k: hand(t, k) for k in 'LR'}, lambda g, at: net(g, .46, h=2.24, w=1.3), (-1, .16, -.30))
block()

# ============================================================================================ football
def arms(L, R_):
    """fk arms: (out, up, forward) of the upper arm and the elbow bend."""
    o = {}
    for k, (u_, eb) in (('L', L), ('R', R_)): o.update({f'u{k}': u_, f'eb{k}': eb, f'el{k}': (.3, 0, -1), f'tw{k}': 80, f'wr{k}': 0})
    return o

def strike():
    """Match: a shot with the instep after two steps; the ball comes back along the ground to the spot."""
    R = RAD['football']
    T = 3.6; u = 1 / 15; Z0 = -.72
    def P(x, z, y, lean, turn, L, R_, al, ar, twist=0, side=0, nod=-10): return dict(hip=(x, HIP + y, z), lean=lean, pturn=turn, twist=twist, side=side, nod=nod, **feet(L, R_), **arms(al, ar))
    st = lambda z, o=.11: (o, 0, z, 0, 8)
    down = ((.22, -1, .05), 24)
    pose = tracks([
        (0, P(0, Z0, -.015, 5, 0, st(Z0), st(Z0), down, down)),
        (3 * u, P(.04, Z0 + .10, -.04, 9, 0, st(Z0), (.11, .06, Z0 + .03, 14, 8), down, down)),
        (6 * u, P(-.02, -.52, -.05, 10, 4, (.10, .10, -.55, 24, 10), st(Z0), ((.25, -.8, .5), 60), ((.3, -.8, -.4), 40))),
        (8 * u, P(-.03, -.43, -.07, 10, 4, st(-.34, .10), (.12, .02, Z0, 30, 8), ((.3, -.75, .55), 70), ((.3, -.7, -.55), 40))),
        (11 * u, P(.04, -.20, -.06, 8, -8, st(-.34, .10), (.20, .16, -.16, 18, 12), ((.4, -.6, .3), 50), ((.6, -.5, -.2), 40))),
        (13 * u, P(.10, -.12, -.075, 4, -20, (.11, .30, -.50, 68, 14), (.23, 0, .14, 0, 10), ((.5, -.7, -.45), 40), ((1, -.1, .2), 30), 10, -4)),
        (15 * u, P(.12, -.06, -.045, 6, -12, (.08, .16, -.24, 66, 20), (.23, 0, .14, 0, 10), ((.55, -.75, -.3), 45), ((1, -.1, .2), 30), 6, -5, -22)),
        (16 * u, P(.12, -.02, -.02, 8, 0, (.015, .02, .10, 60, 26), (.23, 0, .14, 0, 10), ((.6, -.8, -.1), 50), ((1, -.2, 0), 30), 0, -6, -28)),
        (17 * u, P(.12, .02, -.015, 6, 6, (-.015, .01, .48, 58, 22), (.23, 0, .14, 4, 10), ((.55, -.75, .15), 55), ((.9, -.4, -.2), 32), -5, -5, -25)),
        (18 * u, P(.11, .07, -.015, 3, 14, (-.03, .09, .74, 50, 20), (.23, 0, .14, 10, 10), ((.5, -.7, .4), 60), ((.8, -.45, -.4), 35), -10, -4, -20)),
        (20 * u, P(.10, .17, -.02, 1, 18, (-.01, .32, .86, 30, 16), (.23, 0, .14, 34, 10), ((.4, -.6, .65), 60), ((.6, -.6, -.5), 35), -12, -2, -12)),
        (24 * u, P(.04, .28, -.05, 9, 6, st(.48, .06), (.22, 0, .14, 0, 10), ((.25, -.95, .2), 40), ((.3, -.95, 0), 30))),
        (26 * u, P(.04, .22, -.03, 4, 2, st(.48, .09), (.18, .10, -.03, 8, 9), down, down)),
        (28 * u, P(.04, .12, -.025, 3, 0, st(.48, .09), st(-.20, .13), down, down)),
        (30 * u, P(.00, .00, -.02, 3, 0, (.11, .11, .12, 8, 8), st(-.20, .13), down, down)),
        (32 * u, P(.00, -.14, -.025, 3, 0, st(-.25), st(-.20, .13), down, down)),
        (34 * u, P(.00, -.34, -.02, 3, 0, st(-.25), (.12, .11, -.46, 6, 8), down, down)),
        (36 * u, P(.00, -.47, -.025, 3, 0, st(-.25), st(-.72), down, down)),
        (38 * u, P(.00, -.58, -.02, 3, 0, (.11, .11, -.49, 6, 8), st(-.72), down, down)),
        (40 * u, P(.00, -.70, -.015, 4, 0, st(Z0), st(Z0), down, down)),
        (43 * u, P(.00, -.70, -.015, 4, 0, st(Z0), st(Z0), down, down)),
        (49 * u, P(0, Z0, -.015, 5, 0, st(Z0), st(Z0), down, down)),
    ], T, dict(kn=(.08, 0, 1)))
    t_hit, t_back, t_stop = 16 * u, 30 * u, 48 * u
    def gear(g, at):
        n = g.n - 1
        pts = skin(g, int(t_hit / u), ['footL', 'shinL'])
        c = V(-.02 * S, R, float(pts[:, 2].min()))
        c = snap(c, (0, 0, 1), R, pts)
        far = c + V(.7, -c[1] + R, 7.5)
        def path(t):
            t %= T
            if t <= t_hit: return c.copy()
            if t < t_back:      # off the instep, low and hard, down the pitch
                s = t - t_hit; T_ = .62; return fly(c, far, T_, min(s, T_)) if s < T_ else far.copy()
            if t < t_stop: q = 1 - (t - t_back) / (t_stop - t_back); return c + (far - c) * q * q
            return c.copy()
        show(g, 'football', lambda i: path(at(i)), lambda i: rot(X, np.degrees((path(at(i))[2] - c[2]) / R)), 'fb-shot')
    clip('soccer-match', 'Football / Soccer Match', 'q h.7 g.6 hf.6 co.4', T, pose, lambda t: {}, gear, (-1, .2, .42))
strike()

def slalom():
    """Drills: close dribbling round a line of cones, on the run. The ground and the cones move back under the player."""
    R = RAD['football']
    T = 2.0; u = 1 / 15; v = 1.2; step = 5 * u; stride = 2 * step; duty = .30
    weave = lambda t: .30 * np.cos(2 * np.pi * (t - 10 * u) / T)
    bx = lambda t: float(np.interp(t % T, np.array([-1, 4, 9, 14, 19, 24, 29, 34]) * u, [-.13, .33, .26, .13, -.33, -.26, -.13, .33]))
    TOUCH_Z = .40
    def foot(t, k):
        sd = -1 if k == 'L' else 1
        land0 = 5 * u if k == 'R' else 0; touch0 = 4 * u if k == 'R' else 9 * u
        n = np.floor((t - land0) / stride); tl = land0 + n * stride; s = t - tl
        X_ = lambda tl_: weave(tl_ + duty / 2) + sd * .085
        if s <= duty: return X_(tl), 0., .18 - v * s, 0 if s < duty - u else 14
        tn = tl + stride; tt = touch0 + round((tn - touch0) / stride) * stride
        if tt > tn: tt -= stride
        tx = bx(tt) + sd * (.045 if abs(bx(tt)) > .25 else .08)
        pts = [(tl + duty, (X_(tl), 0., -.18, 24)), (tl + duty + 2 * u, (weave(tl + duty + 2 * u) + sd * .11, .15, -.08, 40)), (tt, (tx, .04, .13, 34)), (tn, (X_(tn), 0., .18, -4))]
        c = curve([(q, A(*val)) for q, val in pts] + [(pts[0][0] - .2, A(*pts[0][1]))], 50.)
        return tuple(float(q) for q in c(t))
    def pose(t):
        x = weave(t); phase = 2 * np.pi * (t - 5 * u) / stride
        L_, R_ = foot(t, 'L'), foot(t, 'R')
        f = lambda k, q: (float((-1 if k == 'L' else 1) * q[0]), q[1], q[2], q[3], 3)
        swing = float(np.cos(phase))      # +1 as the left foot (library R) lands: the right arm is forward
        arm_ = lambda s_: ((.30 + .16 * max(0, -s_), -.9, .5 * s_), 75 + 12 * s_ + 14 * max(0, -s_))
        bob = .025 * abs(np.sin(2 * np.pi * t / step))
        lean_side = -26 * np.sin(2 * np.pi * (t - 10 * u) / T) * .2
        return dict(hip=(float(x), HIP - .085 + float(bob), -.02), lean=15, side=float(lean_side) * .5, pside=0, pturn=float(-9 * np.sin(2 * np.pi * (t - 10 * u) / T)), twist=float(5 * swing), nod=-24, kn=(.08, 0, 1),
                    **feet(f('L', L_), f('R', R_)), **arms(arm_(swing), arm_(-swing)))
    TF = [4 * u + j * step for j in range(6)]
    def gear(g, at):
        n = g.n - 1
        zs = []
        for j, tt in enumerate(TF):
            i = int(round(tt / u)); k = 'R' if j % 2 == 0 else 'L'
            pts = skin(g, i, ['foot' + k, 'shin' + k]); c = V(bx(tt) * S, R, float(pts[:, 2].min()))
            zs.append(float(snap(c, (0, 0, 1), R, pts)[2]))
        def path(t):
            j = int(np.floor(((t - TF[0]) % T) / step + 1e-6)) % 6; s = ((t - TF[j]) % T) / step
            a, b = zs[j], zs[(j + 1) % 6]; return V(bx(t) * S, R, a + (b - a) * s + .17 * 4 * s * (1 - s))
        roll_ = lambda i: rot(X, 360 * 5 * at(i) / T)
        show(g, 'football', lambda i: path(at(i)), roll_, 'fb-drill')
        g.box([0, -.005, 0], [1.25, .010, 5.0], 0x5E8F4E, .003)
        for c in range(6):      # six cones 1.2 m apart go round far outside the picture: the loop moves them on by two
            where = lambda i, c=c: V(0, 0, ((c * 1.2 - v * (at(i) - 11.5 * u) + 3.6) % 7.2 - 3.6) * S)
            put(g, _cone(.23), where); TRACE[f'cone{c}'] = (np.array([where(i) for i in range(g.n)]), 0)
    clip('soccer-drills', 'Football / Soccer Drills', 'q h.6 ca.6 co.4', T, pose, lambda t: {}, gear, (-1, .55, .5))
slalom()

# ============================================================================================ rugby
LONG = 1.55      # the ball is longer than wide, along its own y
def long_snap(c, way, axis, pts):
    """snap() for the long ball."""
    R = RAD['rugby']; d = unit(axis); M = np.eye(3) + (1 / LONG - 1) * np.outer(d, d)
    w = unit(M @ A(*way)); c_ = M @ c; q = pts @ M.T - c_; a = q @ w; side = np.sum(q * q, 1) - a * a; m = side < R * R
    return c + np.linalg.solve(M, w * float((a[m] + np.sqrt(R * R - side[m])).max())) if m.any() else c

def show_oval(g, path, axis, key):
    """The rugby ball; axis(i): the way its long side points."""
    P = np.array([path(i) for i in range(g.n)]); Rs = [aim(axis(i), X) for i in range(g.n)]; TRACE[key] = (P, RAD['rugby'], np.array([M[:, 1] for M in Rs]))
    ball(g, 'rugby', lambda i: P[i], lambda i: Rs[i])

def spin_pass():
    """Drills: the spin pass from the hip across the body, and the pass back into the hands."""
    R = RAD['rugby']
    T = 2.2; u = 1 / 15; t_rel, t_far, t_back = 11 * u, 19 * u, 22 * u
    catch = A(.04, 1.12, .46); wind = A(-.30, .98, .34); rel = A(.16, 1.14, .48); far = A(5.0, 1.25, .30)
    back = fly(far, catch, T - t_back, 0.); v_in = vel(far, catch, T - t_back, 1); v_out = vel(rel, far, t_far - t_rel, 0)
    give = 3 * u; soft = A(-.12, 1.06, .42)
    def path(t):
        t %= T
        if t < give: return herm(catch, v_in * .55, soft, A(-1.6, -.1, 0), give, t)
        if t < 6 * u: return herm(soft, A(-1.6, -.1, 0), wind, A(0, 0, 0), 6 * u - give, t - give)
        if t < 8 * u: return wind.copy()
        if t < t_rel: return herm(wind, A(0, 0, 0), rel, v_out * .75, t_rel - 8 * u, t - 8 * u)
        if t < t_far: return fly(rel, far, t_far - t_rel, t - t_rel)
        if t < t_back: return far.copy()
        return fly(far, catch, T - t_back, t - t_back)
    stance = dict(kn=(.15, 0, 1), **feet((.21, 0, -.02, 0, 16), (.21, 0, .04, 0, 14)))
    def P(x, y, lean, turn, twist, look, nod=-6, side=0): return dict(hip=(x, HIP + y, -.06), lean=lean, pturn=turn, twist=twist, look=look, nod=nod, side=side)
    pose = tracks([(0, P(.01, -.10, 14, 4, 10, 18, -8)), (give, P(-.03, -.12, 16, -4, -6, 12, -12)), (7 * u, P(-.08, -.14, 20, -12, -26, 34, -8, -3)), (t_rel, P(.03, -.11, 14, 6, 14, 30, -6)),
                   (15 * u, P(.08, -.09, 11, 12, 30, 24, -4, 2)), (t_back, P(.02, -.09, 11, 8, 14, 34, -6))], T, stance)
    ready = {'L': A(-.04, 1.14, .46), 'R': A(.14, 1.30, .52)}; thru = {'L': A(.30, 1.18, .46), 'R': A(.50, 1.34, .48)}; follow = {'L': A(.38, 1.23, .40), 'R': A(.66, 1.32, .34)}
    # the left hand leads: on top of the ball when it leaves and when it comes back, so that the ball passes under it
    front = A(-.1, -1, -.35); lead = curve([(0, front), (give, front), (6 * u, A(-1, .15, -.3)), (8 * u, A(-1, .15, -.3)), (t_rel - u, front), (t_back, front)], T)
    def hand(t, k):
        t %= T; sd = -1 if k == 'L' else 1
        pm_of = (lambda tt: A(1, .18, 0)) if k == 'L' else (lambda tt: unit(lead(tt)))
        F = A(.1, -.45, .9) if k == 'L' else A(-.55, -.1, .83); F_side = A(-.1, -.65, .75)
        if k == 'R':
            w = float(np.clip((-unit(lead(t))[0] - .15) / .8, 0, 1)); F = F * (1 - w) + F_side * w
        pole = (-.8, -.6, -.3) if k == 'L' else (.7, -.7, -.2)
        if t <= t_rel: pm = unit(pm_of(t)); return on_ball(path(t), R, pm), F, pm, pole, (path(t), R if k == 'L' else R + .016)
        a = on_ball(rel, R, unit(pm_of(t_rel))); c = on_ball(catch, R, unit(pm_of(0)))
        g_ = curve([(t_rel, a), (t_rel + 2 * u, thru[k]), (t_rel + 5 * u, follow[k]), (t_back, ready[k]), (T - 2 * u, c + A(sd * .06, -.01 if k == 'L' else .15, 0 if k == 'L' else .04)), (T - 1e-4, c)], 10.)(t)
        ready_F = A(.3, .3, .9) if k == 'L' else A(-.2, .3, .95); F_ = curve([(t_rel, F), (t_rel + 4 * u, A(1, -.1, .5)), (t_back, ready_F), (T - 3 * u, ready_F), (T - 1e-4, F)], 10.)(t)
        pm_ = curve([(t_rel, pm_of(t_rel)), (t_rel + 4 * u, A(.35, -.9, .2) if k == 'L' else A(-.3, -.9, .1)), (t_back, pm_of(0) if k == 'L' else A(-.1, -1, .15)), (T - 3 * u, pm_of(0) if k == 'L' else A(-.1, -1, .15)), (T - 1e-4, pm_of(0))], 10.)(t)
        return g_, F_, pm_, pole
    def gear(g, at):
        held = A(.15, -.12, 1)
        def axis(i):
            t = at(i) % T
            if t < t_rel: return held
            q = min(1, (t - t_rel) / (2 * u)); flight = A(.95, .25, .2) if t < t_far else A(.95, -.2, .1)
            if t >= T - u: q = .4; flight = A(.95, -.2, .1)
            return unit(held * (1 - q) + flight * q)
        show_oval(g, lambda i: path(at(i)) * S, axis, 'rugby-pass')
    clip('rugby-drills', 'Rugby Drills', 'q ob.7 co.6 h.5 ca.4', T, pose, lambda t: {k: hand(t, k) for k in 'LR'}, gear, (-.4, .24, 1))
spin_pass()

def punt():
    """Match: a punt from the hands, and the high ball caught again."""
    R = RAD['rugby']
    T = 3.2; u = 1 / 15; t_rel, t_hit, t_far, t_back, t_catch = 12 * u, 17 * u, 27 * u, 28 * u, 39 * u
    hold = A(-.10, 1.08, .30); rel = A(-.13, 1.00, .56); hit = A(-.10, .55, .95); far = A(-.10, 5.5, 8.0); catch = A(-.05, 1.32, .44); low = A(-.08, 1.10, .40)
    v_in = vel(far, catch, t_catch - t_back, 1); axis_held = A(.06, -.2, 1)
    def P(z, y, lean, L, R_, al=None, ar=None, x=.0, turn=0, nod=-18, side=0): return dict(hip=(x, HIP + y, z), lean=lean, pturn=turn, nod=nod, side=side, **feet(L, R_))
    st = lambda z: (.13, 0, z, 0, 9)
    pose = tracks([
        (0, P(-.22, -.05, 9, st(-.22), st(-.22))), (3 * u, P(-.20, -.08, 12, st(-.22), st(-.22), x=.03)),
        (6 * u, P(-.12, -.05, 11, (.11, .10, -.06, 6, 9), st(-.22), x=.06, nod=-22)), (8 * u, P(-.05, -.07, 10, st(-.02), (.13, .03, -.20, 30, 9), x=.02, nod=-24)),
        (11 * u, P(.05, -.08, 8, (.13, .14, -.34, 55, 9), (.19, .04, .18, 0, 10), x=.08, turn=-10, nod=-28)),
        (t_rel, P(.12, -.08, 6, (.11, .28, -.46, 68, 10), (.19, 0, .24, 0, 10), x=.10, turn=-14, nod=-32)),
        (15 * u, P(.17, -.055, 6, (.09, .12, .06, 60, 14), (.19, 0, .24, 0, 10), x=.11, turn=-4, nod=-32)),
        (t_hit, P(.18, -.03, 2, (.07, .30, .72, 50, 18), (.19, 0, .24, 4, 10), x=.10, turn=4, nod=-28)),
        (19 * u, P(.19, -.02, -6, (.02, .60, .84, 34, 14), (.19, 0, .24, 16, 10), x=.09, turn=12, nod=-6)),
        (21 * u, P(.20, -.02, -8, (.00, .74, .78, 18, 12), (.19, 0, .24, 26, 10), x=.08, turn=14, nod=4)),
        (23 * u, P(.21, -.04, -1, (.04, .40, .80, 20, 10), (.19, 0, .24, 22, 10), x=.05, turn=9, nod=2)),
        (25 * u, P(.22, -.07, 8, (.11, .05, .50, 12, 9), (.19, .02, .24, 14, 10), x=.03, turn=4, nod=0)),
        (29 * u, P(.14, -.06, 3, (.13, 0, .42, 0, 9), (.14, .09, .02, 14, 9), x=-.04, nod=8)),
        (32 * u, P(-.02, -.05, 2, (.13, .09, .12, 8, 9), st(-.14), x=.04, nod=12)),
        (35 * u, P(-.08, -.03, 0, st(-.10), st(-.14), nod=12)), (t_catch, P(-.10, -.06, 1, st(-.10), st(-.14), nod=0)),
        (t_catch + 3 * u, P(-.13, -.14, 14, st(-.10), st(-.14), nod=-14)), (44 * u, P(-.19, -.05, 9, st(-.10), (.13, .05, -.19, 8, 9), x=.03)),
        (46 * u, P(-.22, -.05, 9, (.13, .05, -.17, 8, 9), st(-.22), x=-.02)),
    ], T, dict(kn=(.08, 0, 1)))
    spot = {}
    def path(t, c=hit):
        t %= T
        carried = lambda tt: hold + A(0, 0, pose(tt)['hip'][2] + .22)      # held before the stomach, so it travels with the steps
        if t < t_rel - 4 * u: return carried(t)
        if t < t_rel: return herm(carried(t_rel - 4 * u), A(0, 0, .5), rel, A(0, 0, .5), 4 * u, t - (t_rel - 4 * u))
        if t < t_hit: return fly(rel, c, t_hit - t_rel, t - t_rel)
        if t < t_far: return fly(c, far, 1.05, t - t_hit)
        if t < t_back: return far.copy()
        if t < t_catch: return fly(far, catch, t_catch - t_back, t - t_back)
        if t < t_catch + 3 * u: return herm(catch, v_in * .25, low, A(0, 0, 0), 3 * u, t - t_catch)
        return curve([(t_catch + 3 * u, low), (44 * u, hold), (T - 1e-4, hold), (t_catch, catch)], 20.)(t)
    def hand(t, k):
        t %= T; sd = -1 if k == 'L' else 1
        hold_pm = A(-sd, .45, 0); F = A(-sd * .12, -.25, 1); pole = tuple(curve([(t_rel - u, A(sd * .8, -.7, -.2)), (t_hit, A(sd * .7, -.4, -.7)), (26 * u, A(sd * .7, -.4, -.7)), (t_catch - 4 * u, A(sd * .8, -.7, -.2))], T)(t))
        def on(tt, pm): return on_ball(path(tt), R, unit(pm))
        if t <= t_rel - u or t >= t_catch: return on(t, hold_pm), F, hold_pm, pole, (path(t), R)
        a = on(t_rel - u, hold_pm)
        if k == 'L':      # the right arm sweeps back against the kicking leg
            keys = [(t_rel + u, a + A(-.08, -.03, 0)), (t_hit, A(-.40, 1.06, .18)), (21 * u, A(-.46, 1.04, -.06)), (26 * u, A(-.44, 1.00, .12)), (33 * u, A(-.28, 1.05, .30))]
        else:             # the left one stays out for balance
            keys = [(t_rel + u, a + A(.08, .0, 0)), (t_hit, A(.52, 1.22, .34)), (21 * u, A(.46, 1.34, .42)), (26 * u, A(.36, 1.02, .28)), (33 * u, A(.28, 1.08, .32))]
        c = on(t_catch, hold_pm)
        g_ = curve([(t_rel - u, a)] + keys + [(t_catch - 4 * u, c + A(sd * .12, -.02, .02)), (t_catch - u, c + A(sd * .08, -.05, -.02)), (t_catch, c)], T)(t)
        return g_, F, hold_pm, pole
    def gear(g, at):
        n = g.n - 1; i = int(round(t_hit / u)); pts = skin(g, i, ['footL'])
        c = V(hit[0] * S, hit[1] * S, hit[2] * S); way = (0, .65, .76)
        for _ in range(2): c = long_snap(c, way, axis_held, pts)
        c_ = c / S
        def axis(j):
            t = at(j) % T
            if t <= t_hit or t >= t_catch: return axis_held
            if t < t_back: return rot(X, -900 * (t - t_hit)) @ unit(axis_held)
            return rot(X, 560 * (t_catch - t)) @ unit(axis_held)
        show_oval(g, lambda j: path(at(j), c_) * S, axis, 'rugby-punt')
    clip('rugby-match', 'Rugby Match', 'q h.7 g.6 hf.6 co.4', T, pose, lambda t: {k: hand(t, k) for k in 'LR'}, gear, (-1, .18, .42))
punt()
