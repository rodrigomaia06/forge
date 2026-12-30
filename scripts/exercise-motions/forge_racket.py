"""Forge's racket sports: one typical stroke of tennis, padel and badminton for each exercise, one player, right-handed.

Everything is written as tracks over time in (right of the player, up, forward), metres of a 1.82 m body: hips and trunk,
the balls of the feet (so that a turning foot pivots and does not slide), the racket hand with the way and the face of the
racket, and the free hand. Note that the library's side 'L' is the player's right hand. The ball is computed afterwards from
the racket the body really holds: it meets the middle of the strings at one stored frame and leaves along the face. It comes
from far in front and goes back out there, out of the picture, so the loop closes.
"""
from lib import *
import numpy as np
from body import Body, two_bone, around, rot, yaw as YAW, pitch, roll
from rig import Rig
from sets.forge_props import racket, hand, put, BALLS, _shuttle, aim
from flow import slerp

FPS = 15      # stored frames a second
_B = Body(Rig('body-grip-male'))
FLAT = _B.ball[2] - _B.p['ankleR'][2]      # ankle to the ball of the foot
W = lambda v: V(-v[0], v[1], v[2])      # (right, up, forward) -> room axes

def track(keys, sec):
    """[(second, value)] -> f(second), periodic and smooth; where two keys are equal the value stands still."""
    T = [t for t, _ in keys]; P = [np.atleast_1d(np.asarray(v, float)) for _, v in keys]; n = len(T)
    def key(j): q, r = divmod(j, n); return T[r] + q * sec, P[r]
    def slope(j):
        (a, x), (_, y), (c, z) = key(j - 1), key(j), key(j + 1)
        if np.allclose(x, y) or np.allclose(y, z): return 0 * y
        return (z - x) / (c - a)
    def f(t):
        t = t % sec; j = max((i for i in range(-1, n) if key(i)[0] <= t + 1e-9), default=-1)
        (a, x), (b, y) = key(j), key(j + 1); h = b - a; s = (t - a) / h; m, o = slope(j) * h, slope(j + 1) * h
        return (2 * s ** 3 - 3 * s * s + 1) * x + (s ** 3 - 2 * s * s + s) * m + (3 * s * s - 2 * s ** 3) * y + (s ** 3 - s * s) * o
    return f

# hips (right, down, forward), hy / cy: hips and shoulders turned to the right, look: gaze turned to the right
# br, bl: ball of the right and left foot (right, up, forward), ar, al: toes turned to the right, hr, hl: heel raised
# rp: racket hand, rd: way of the racket, rn: face, re: right elbow; lp: left hand, two: how much it is on the handle
# (off: how far up from the right hand), ld: its thumb, le: left elbow
def pose(v):
    """One key of the engine from the values of the tracks."""
    s = lambda n: float(v[n][0]); S = _B.h / 1.82
    out = dict(drop=float(v['hips'][1]) / 1.82, hip=(-v['hips'][0], 0, v['hips'][2]), lean=s('lean'), side=s('side'), bend=s('bend'), pturn=-s('hy'), twist=s('hy') - s('cy'), look=s('cy') - s('look'), nod=s('nod'))
    for k, f, sd in (('L', 'r', -1), ('R', 'l', 1)):
        yawd = float(v['a' + f][0]); a = np.radians(yawd); b = W(v['b' + f]) * S
        base = b - V(-np.sin(a), 0, np.cos(a)) * FLAT
        out.update({'fw' + k: sd * base[0] / _B.h, 'fz' + k: (base[2] - _B.p['ankleR'][2]) / S, 'fy' + k: float(v['b' + f][1]), 'fo' + k: -sd * yawd,
                    'fp' + k: max(0., float(v['h' + f][0])), 'kn' + k: (-sd * np.sin(a) + .08, 0, np.cos(a))})
    out.update(elL=tuple(v['re']), elR=tuple(v['le']), rp=tuple(v['rp']), rd=tuple(v['rd']), rn=tuple(v['rn']), lp=tuple(v['lp']), two=s('two'), off=s('off'), ld=tuple(v['ld']))
    return out

def chest(p):
    """Roughly where the waist is and how the chest is turned."""
    b, S = p['b'], p['S']; h = V(p['hip'][0] * S, b.p['hips'][1] - p['drop'] * b.h, b.p['hips'][2] + p['hip'][2] * S); P = pitch(p['lean']) @ YAW(p['pturn'])
    return h + P @ (b.p['waist'] - b.p['hips']), P @ YAW(p['twist']) @ roll(p['side']) @ pitch(p['bend'])

def trunk(p):
    """Two ends of the line down the middle of the trunk."""
    b = p['b']; waist, C = chest(p); return waist - V(0, .12, 0), waist + C @ (b.p['neck'] - b.p['waist'])

def hold(k, sw, p):
    """Place and thumb of a fist, in metres of the room."""
    return grasp(k, p)[:2]

def grasp(k, p):
    """The same, and the shoulder they were worked out from."""
    b, S = p['b'], p['S']; rd = unit(W(p['rd'])); sd = -1 if k == 'L' else 1
    if k == 'L': at = W(p['rp']) * S; d, w = rd, 1.
    else:
        w = float(np.clip(p['two'], 0, 1)); on = W(p['rp']) * S + rd * p['off'] * S; at = W(p['lp']) * S * (1 - w) + on * w; d = unit(unit(W(p['ld'])) * (1 - w) + rd * w)
    # the handle lies some degrees from the thumb end towards the knuckles: the thumb is that far behind it, away from the forearm
    waist, C = chest(p); sh = waist + C @ (b.p['shoulder' + k] - b.p['waist']); pole = unit(V(sd, 1, 1) * np.asarray(p['el' + k], float))
    elbow, _ = two_bone(sh, at, b.upper, b.fore + .06, pole); fa = unit(at - elbow); u = fa - d * (fa @ d)
    u = unit(u) if np.linalg.norm(u) > .05 else unit(np.cross(d, Y))
    lean = np.radians(np.clip(90 - np.degrees(np.arccos(np.clip(fa @ d / np.linalg.norm(fa), -1, 1))), *LEAN))
    t = d * np.cos(lean) - u * np.sin(lean)
    if w < 1:      # a free hand: the thumb as near to `ld` as a straight wrist allows
        f = unit(fa); free = unit(W(p['ld'])); free = free - f * (free @ f); free = unit(free if np.linalg.norm(free) > .15 else np.cross(f, X)); t = unit(free * (1 - w) + t * w)
    return at, t, sh
LEAN = (-10., 38.)      # how far the handle may tip from the thumb end towards the knuckles, so that the wrist stays near straight

def unstick(keys):
    """A foot that turns or moves is taken off the floor by a few millimetres or centimetres, as a player's adjusting steps are: it never drags.
    Only one foot at a time: the two are off the floor together only where the tracks jump."""
    n = len(keys); S = _B.h / 1.82; lifts = {}
    for k in 'LR':
        P = [np.array([key['fw' + k] * _B.h / S, key['fz' + k], np.radians(key['fo' + k]) * .16]) for key in keys]
        move = np.array([max(np.linalg.norm((P[(i + d) % n] - P[(i + d - 1) % n])) for d in (0, 1)) for i in range(n)])
        lift = np.clip((move - .0025) * 2.1, 0, .03)
        lifts[k] = np.array([max(lift[i], .5 * lift[i - 1], .5 * lift[(i + 1) % n]) for i in range(n)])
    own = {k: np.array([key['fy' + k] for key in keys]) for k in 'LR'}
    for i, key in enumerate(keys):
        for k, o in (('L', 'R'), ('R', 'L')):
            if own[o][i] > .006 or lifts[o][i] > lifts[k][i] or (k == 'R' and lifts[o][i] == lifts[k][i]): continue
            key['fy' + k] = max(key['fy' + k], float(lifts[k][i]))

def clamp_free(keys, emax, amax=38., soft=.09):
    """The raised free arm goes up in front of the chest, not out to the side or back, and keeps a soft elbow: further, and the skin over the
    lat opens behind the armpit. `emax` is how far from hanging it may be raised, in degrees. `soft` is the part of its
    full reach it keeps back; below 0 the elbow may straighten."""
    for key in keys:
        p = {**key, 'b': _B, 'S': _B.h / 1.82}; waist, C = chest(p); sh = waist + C @ (_B.p['shoulderR'] - _B.p['waist'])
        v = C.T @ (W(key['lp']) * p['S'] - sh); r = np.linalg.norm(v); u = v / r
        w = float(np.clip((u[1] + .8) / .5, 0, 1) * (1 - np.clip(key['two'], 0, 1)))      # a hanging arm is left as it is
        if w <= 0: continue
        el = np.arccos(np.clip(-u[1], -1, 1)); az = np.arctan2(u[0], u[2]); h = np.hypot(u[0], u[2])
        az2 = min(az, np.radians(amax)); el2 = min(el, np.radians(emax))
        g = np.sin(el2) if el2 != el else h
        u2 = V(g * np.sin(az2), -np.cos(el2), g * np.cos(az2)); u = unit(u * (1 - w) + u2 * w)
        r = min(r, (1 - soft * w) * (_B.upper + _B.fore + .06))
        key['lp'] = tuple(W(sh + C @ (u * r)) / p['S'])

def elbows(keys, strict=False, calm=11., tuck=True):
    """Turns each elbow about the line from shoulder to hand where the arm would go through the trunk, the forearm be twisted past what it can
    or the wrist bent hard. The thumb depends on the elbow, so the library's own easing of elbows cannot do this afterwards. One smooth way round the loop."""
    n = len(keys); A = np.arange(-150, 151, 10)
    for k in 'LR':
        sd = -1 if k == 'L' else 1; cost = np.zeros((n, len(A))); poles = np.zeros((n, len(A), 3)); thumbs = np.zeros((n, len(A), 3))
        for i, key in enumerate(keys):
            p = {**key, 'b': _B, 'S': _B.h / 1.82}; at, _, sh = grasp(k, p); ax = unit(at - sh); base = V(sd, 1, 1) * np.asarray(key['el' + k], float); base = base - ax * (base @ ax); base = unit(base if np.linalg.norm(base) > .2 else np.cross(ax, V(sd, 0, 0)))
            low, up = trunk(p)
            near = lambda q: np.linalg.norm(q - low - (up - low) * np.clip((q - low) @ (up - low) / ((up - low) @ (up - low)), 0, 1))
            for j, a in enumerate(A):
                pole = unit(rot(ax, a) @ base); poles[i, j] = pole; p['el' + k] = pole * V(sd, 1, 1); _, t, _ = grasp(k, p)
                thumbs[i, j] = t; elbow, bend, tw = _B.arm_at(k, sh, at, around(k, t, _B), pole); mid = (elbow + at) / 2
                hung = strict and at[1] < sh[1] - .2; cost[i, j] = (max(0, bend - 35) / 12) ** 2 + (max(0, -tw, tw - 180) / (25 if hung else 8)) ** 2 + (a / 90) ** 2 + (max(0, .19 - near(elbow)) / .025) ** 2 + (max(0, .19 - near(mid)) / .025) ** 2
                if strict:
                    cost[i, j] += (max(0, .19 - near((sh + 2 * elbow) / 3)) / .025) ** 2
                    if k == 'R' and at[1] > sh[1] - .12: cost[i, j] += (max(0, .02 - (chest(p)[1].T @ (elbow - sh))[2]) / .035) ** 2
                    elif tuck and k == 'R' and key['two'] < .5: cost[i, j] += (1 - 2 * key['two']) * ((max(0, elbow[1] - (sh[1] - .15)) / .04) ** 2 + (max(0, .02 - (chest(p)[1].T @ (elbow - sh))[2]) / .035) ** 2)
                    elif hung and k == 'L': cost[i, j] += (max(0, elbow[1] - (sh[1] - .17)) / .04) ** 2 + (max(0, (chest(p)[1].T @ (elbow - sh))[0] - .08) / .04) ** 2
        turned = lambda v, i: np.degrees(np.arccos(np.clip(v[i - 1] @ v[i].T, -1, 1)))
        steps = [.5 * (turned(poles, i) / calm) ** 2 + (np.maximum(0, turned(thumbs, i) - 30) / 15.) ** 2 for i in range(n)]
        best = np.zeros(len(A)); back = []
        for i in range(3 * n): t = best[:, None] + steps[i % n]; back.append(t.argmin(0)); best = t.min(0) + cost[i % n]; best -= best.min()
        j = int(best.argmin()); path = np.zeros(3 * n, int)
        for i in range(3 * n - 1, -1, -1): path[i] = j; j = back[i][j]
        for i, key in enumerate(keys): key['el' + k] = tuple(poles[i, path[n + i]] * V(sd, 1, 1))
    free = [i for i, key in enumerate(keys) if key['two'] < .001]      # an empty hand: its thumb is turned so that the forearm rests near thumb-up
    for i in free:
        p = {**keys[i], 'b': _B, 'S': _B.h / 1.82}; at, t, sh = grasp('R', p); pole = V(1, 1, 1) * np.asarray(p['elR'], float)
        elbow, _ = two_bone(sh, at, _B.upper, _B.fore + .06, unit(pole)); fa = unit(at - elbow)
        def score(a):
            v = unit(rot(fa, a) @ t); tw = _B.arm_at('R', sh, at, around('R', v, _B), pole)[2]; return max(0, abs(tw - 85) - 60) + abs(a) / 60, a, v
        keys[i]['ld'] = tuple(V(-1, 1, 1) * min((score(a) for a in range(-150, 151, 15)), key=lambda x: x[:2])[2])

# ---------------------------------------------------------------- balls and shuttle
G = V(0, -9.81, 0)

def aimed(g, kind, i, sec, speed):
    """Where the ball is when the strings meet it at frame i, and the way it leaves: the face of the racket."""
    c, d, n = RACKET(g)(i); r = .033 if kind != 'shuttle' else .014
    spot = c + d * dict(tennis=.42, padel=.245, badminton=.46)[g.sport]
    return spot + n * (r + .004), n * speed

def fly(p0, p1, t0, t1):
    """Ball under gravity from p0 at t0 to p1 at t1."""
    T = t1 - t0; v = (p1 - p0) / T - G * T / 2
    return lambda t: p0 + v * (t - t0) + G * (t - t0) ** 2 / 2, v

def out_(p0, v, t0, far=14.):
    """After the hit: flies on; once far out of the picture it waits there."""
    def f(t):
        u = t - t0; stop = (far - abs(p0[2])) / max(abs(v[2]), 1.)
        u = min(u, stop); q = p0 + v * u + G * u * u / 2
        return V(q[0], max(q[1], .04), q[2])
    return f

def bounced(pc, tc, bounce, tb, vz_in):
    """A ball that comes from in front, bounces at `bounce` (tb) and rises into the racket (tc)."""
    up, v = fly(bounce, pc, tb, tc); down_v = V(v[0] * 1.2, -v[1] / .75, vz_in)      # before the bounce it was faster
    def f(t):
        if t >= tb: return up(t)
        u = max(t - tb, -(14. - bounce[2]) / abs(vz_in)); q = bounce + down_v * u + G * u * u / 2
        return V(q[0], max(q[1], .033), q[2])
    return f

def drag_path(p0, v0, T, vt=6.8, dt=.004):
    """Shuttlecock: gravity and drag, sampled."""
    q, v = p0.copy(), v0.copy(); out = [q.copy()]
    for _ in range(int(round(T / dt))):
        v = v + (G - 9.81 / vt ** 2 * np.linalg.norm(v) * v) * dt; q = q + v * dt; out.append(q.copy())
    return lambda t: out[int(np.clip(t / dt, 0, len(out) - 1))]

def shoot(p0, p1, T, v):
    """The start velocity that brings a shuttle from p0 to p1 in T seconds."""
    for _ in range(30):
        e = drag_path(p0, v, T)(T) - p1
        J = np.stack([(drag_path(p0, v + dv, T)(T) - p1 - e) / .05 for dv in np.eye(3) * .05], 1)
        v = v - np.linalg.solve(J, e) * .8
    return v

def carried(g, kind, path, sec):
    """Puts the ball in, without a mark: the camera does not follow it, so that it can leave the picture."""
    at = lambda i: path(i / (g.n - 1) * sec)
    if kind != 'shuttle': put(g, BALLS['tennis'][0], at); return
    def way(i):
        t = i / (g.n - 1) * sec; v = path(t + .02) - path(t - .02)
        return v if np.linalg.norm(v) > 1e-3 else -Y
    g.carry(saved_shuttle(), lambda i: (aim(way(i), Z), np.asarray(at(i), float)))

def saved_shuttle():
    from sets.forge_props import saved
    return saved(_shuttle)

def RACKET(g):
    """f(i) -> where the racket is: in the right fist, pointing as the track says as far as the fist allows, the face as the track says."""
    def f(i):
        c, t, _, _ = hand(g, 'L', i)
        p = g.P[i % len(g.P)]; d = unit(W(p['rd'])); off = np.degrees(np.arccos(np.clip(d @ t, -1, 1)))
        if off > 42: d = unit(slerp(t, d, 42 / off))
        w = float(np.clip((p['two'] - .9) * 10, 0, 1))
        if w > 0:      # both fists on it: the handle goes through both
            to = g.grip('R', i) - c
            if np.linalg.norm(to) > .05 and to @ d > 0: d = unit(unit(to) * w + d * (1 - w))
        n = W(p['rn']); n = unit(n - d * (n @ d))
        return c, d, n
    return f

# ---------------------------------------------------------------- the strokes
STROKES = {}

def stroke(id, name, muscle, sport, frames, camera, tr, ball, strict=False, skin='grip', free=None):
    sec = frames / FPS; tracks = {n: track(k, sec) for n, k in tr.items()}
    keys = [pose({n: f(j / FPS) for n, f in tracks.items()}) for j in range(frames)]; unstick(keys)
    if strict:
        clamp_free(keys, *(free or ((125, 18) if 'serve' in id else (118, 38))))
        for key in keys: up = float(np.clip((key['lp'][1] - 1.35) * .12, 0, .045)); key['shR'] = (0, up, up * .3)
    elbows(keys, strict, 6. if id == 'forge-badminton-match' else 11., 'serve' not in id)
    def gear(g):
        g.sport = sport; g.P = keys
        racket(g, sport, RACKET(g)); ball(g, sec)
    STROKES[id] = dict(sec=sec, keys=keys, sport=sport)
    ex(name, muscle, keys, sec, None, {}, id=id, flow=True, rig=skin, arm='on', hold=hold, stiff=True, root='high', fast=True, camera=camera, gear=gear)

def hits(kind, tc, speed, incoming):
    """ball(g, sec) for a stroke: incoming(pc, tc) gives the path up to the strings."""
    def ball(g, sec):
        i = int(round(tc * FPS)); pc, v = aimed(g, kind, i, sec, speed); before = incoming(pc, tc)
        if kind == 'shuttle':
            after = drag_path(pc, v, sec - tc)
            def path(t):
                if t <= tc: return before(t)
                q = after(t - tc)
                return V(q[0], max(q[1], .04), min(q[2], 14.))
        else:
            after = out_(pc, v, tc)
            path = lambda t: before(t) if t <= tc else after(t)
        carried(g, kind, path, sec)
    return ball

def bounce_in(dx, depth, lead, vz):
    """Incoming ball that bounces `depth` in front of the contact, `lead` seconds before it."""
    def f(pc, tc):
        return bounced(pc, tc, V(pc[0] + dx, .033, pc[2] + depth), tc - lead, vz)
    return f

def volley_in(start, lead):
    """Incoming ball without a bounce: from far in front, `lead` seconds in the air."""
    def f(pc, tc):
        p0 = V(pc[0] + start[0], start[1], start[2]); fn, _ = fly(p0, pc, tc - lead, tc)
        return lambda t: fn(max(t, tc - lead))
    return f

def shuttle_in(start, lead, guess):
    def f(pc, tc):
        p0 = V(pc[0] + start[0], start[1], start[2]); path = drag_path(p0, shoot(p0, pc, lead, V(*guess)), lead)
        return lambda t: path(max(t - (tc - lead), 0))
    return f

def still(*times, v): return [(t, v) for t in times]

# ---- tennis: forehand from the bounce
ready = dict(hips=(0, .085, -.02), lean=20, hy=0, cy=0, rp=(.07, 1.04, .36), rd=(-.38, .38, .84), rn=(.92, 0, .4), lp=(-.05, 1.12, .50))
R0 = ready
stroke('forge-tennis-drills', 'Tennis Drills', 'q g.8 co.7 ob.7 fd.6 ca.5 fa.4', 'tennis', 48, (-.95, .24, .62), {
    'hips': [(0, R0['hips']), (.35, (0, .085, -.02)), (.8, (.10, .11, -.04)), (1.2, (.13, .15, -.04)), (1.4, (.08, .14, .0)), (1.6, (.0, .09, .04)), (1.85, (-.03, .06, .07)), (2.15, (-.03, .06, .08)), (2.65, (0, .085, -.02))],
    'lean': [(0, 20), (.35, 20), (1.2, 16), (1.6, 10), (2.1, 6), (2.7, 20)], 'side': [(0, 0), (.35, 0), (1.2, 6), (1.6, 3), (2.1, -4), (2.7, 0)], 'bend': [(0, 4), (1.6, 2)],
    'hy': [(0, 0), (.35, 0), (.85, 42), (1.2, 48), (1.4, 20), (1.6, -8), (1.85, -22), (2.15, -24), (2.7, 0)],
    'cy': [(0, 0), (.35, 0), (.85, 75), (1.2, 98), (1.4, 62), (1.6, 8), (1.85, -38), (2.1, -52), (2.7, 0)],
    'look': [(0, 0), (1.0, 18), (1.45, 24), (1.65, 28), (1.95, 0), (2.7, 0)], 'nod': [(0, 6), (1.2, 8), (1.6, 18), (2.0, 4), (2.6, 6)],
    'br': [(0, (.27, 0, .06)), (.40, (.27, 0, .06)), (.60, (.38, .07, -.02)), (.80, (.45, 0, -.08)), *still(2.05, 2.25, v=(.45, 0, -.08)), (2.48, (.36, .08, .0)), (2.68, (.27, 0, .06))],
    'bl': [(0, (-.27, 0, .06)), (.75, (-.27, 0, .06)), (.95, (-.20, .07, .22)), (1.15, (-.12, 0, .36)), *still(2.30, 2.70, v=(-.12, 0, .36)), (2.83, (-.22, .07, .2)), (2.98, (-.27, 0, .06))],
    'ar': [(0, 12), (.40, 12), (.80, 62), (1.3, 62), (1.6, 34), (1.95, 8), (2.25, 8), (2.68, 12)], 'al': [(0, -12), (.75, -12), (1.15, 40), (2.70, 40), (2.98, -12)],
    'hr': [(0, 8), (.4, 8), (.8, 6), (1.35, 8), (1.6, 34), (1.9, 52), (2.2, 40), (2.68, 8)], 'hl': [(0, 8), (.75, 8), (1.15, 4), (2.2, 4), (2.45, 8)],
    'rp': [(0, R0['rp']), (.35, R0['rp']), (.75, (.38, 1.18, .12)), (1.15, (.42, 1.18, -.34)), (1.40, (.52, .86, -.20)), (1.533, (.55, .90, .12)), (1.6, (.50, .99, .32)), (1.733, (.24, 1.22, .50)), (1.95, (-.16, 1.44, .30)), (2.15, (-.18, 1.42, .26)), (2.65, R0['rp'])],
    'rd': [(0, R0['rd']), (.35, R0['rd']), (.75, (.15, .95, .1)), (1.15, (.25, .55, -.8)), (1.40, (.35, -.35, -.87)), (1.533, (.95, -.3, -.2)), (1.6, (.93, -.05, .36)), (1.733, (.1, .45, .89)), (1.95, (-.75, .35, -.55)), (2.15, (-.62, .1, -.78)), (2.65, R0['rd'])],
    'rn': [(0, R0['rn']), (.35, R0['rn']), (.75, (.9, -.1, .3)), (1.15, (.4, -.85, -.3)), (1.40, (-.1, -.9, .4)), (1.533, (-.2, -.3, .93)), (1.6, (-.08, .14, .99)), (1.733, (-.75, .2, .6)), (1.95, (-.6, -.7, -.2)), (2.15, (-.6, -.7, -.2)), (2.65, R0['rn'])],
    're': [(0, (.6, -1, -.2)), (.75, (.7, -.8, -.5)), (1.15, (.5, -.7, -.8)), (1.6, (.5, -1, -.3)), (1.95, (.2, -.5, 1)), (2.15, (.2, -.6, 1)), (2.65, (.6, -1, -.2))],
    'lp': [(0, R0['lp']), (.35, R0['lp']), (.75, (.22, 1.20, .42)), (1.15, (.30, 1.30, .36)), (1.40, (.05, 1.30, .52)), (1.6, (-.34, 1.16, .26)), (1.85, (-.34, 1.14, .08)), (2.2, (-.30, 1.16, .16)), (2.65, R0['lp'])],
    'two': [(0, 1), (.35, 1), (.55, 1), (.95, 0), (2.25, 0), (2.62, 1)], 'off': [(0, .22)], 'ld': [(0, (-.3, .5, .8)), (1.15, (-.6, .7, .3)), (1.85, (.3, .8, .5)), (2.65, (-.3, .5, .8))],
    'le': [(0, (.6, -1, -.1)), (1.15, (.3, -1, .1)), (1.85, (.8, -.8, -.4)), (2.65, (.6, -1, -.1))],
}, hits('tennis', 24 / FPS, 24, bounce_in(.0, 1.6, .333, -10)))

# ---- tennis match: two-handed backhand off the bounce, the right foot steps across
stroke('forge-tennis-match', 'Tennis Match', 'q g.8 co.8 ob.8 la.5 fd.5 fa.4', 'tennis', 48, (.95, .24, .66), {
    'hips': [(0, R0['hips']), (.35, R0['hips']), (.8, (-.10, .11, -.04)), (1.2, (-.14, .14, .03)), (1.4, (-.13, .15, .12)), (1.6, (-.10, .09, .17)), (1.9, (-.07, .055, .18)), (2.15, (-.07, .06, .17)), (2.7, R0['hips'])],
    'lean': [(0, 20), (.35, 20), (1.2, 18), (1.6, 12), (2.1, 5), (2.7, 20)], 'side': [(0, 0), (.35, 0), (1.3, -4), (1.6, -3), (2.1, 3), (2.7, 0)], 'bend': [(0, 4), (1.6, 3)],
    'hy': [(0, 0), (.35, 0), (.85, -48), (1.2, -55), (1.4, -32), (1.6, -12), (1.85, 8), (2.15, 12), (2.7, 0)],
    'cy': [(0, 0), (.35, 0), (.85, -78), (1.2, -100), (1.4, -70), (1.6, -26), (1.85, 25), (2.15, 36), (2.7, 0)],
    'look': [(0, 0), (1.0, -20), (1.45, -28), (1.65, -28), (2.0, 0), (2.7, 0)], 'nod': [(0, 6), (1.2, 8), (1.6, 18), (2.0, 4), (2.6, 6)],
    'bl': [(0, (-.27, 0, .06)), (.40, (-.27, 0, .06)), (.60, (-.38, .07, .0)), (.80, (-.44, 0, -.05)), *still(2.20, 2.30, v=(-.44, 0, -.05)), (2.50, (-.36, .08, .0)), (2.68, (-.27, 0, .06))],
    'br': [(0, (.27, 0, .06)), (.80, (.27, 0, .06)), (1.02, (.02, .09, .34)), (1.25, (-.28, 0, .48)), *still(2.30, 2.70, v=(-.28, 0, .48)), (2.85, (.05, .09, .28)), (3.02, (.27, 0, .06))],
    'al': [(0, -12), (.40, -12), (.80, -72), (1.45, -72), (1.8, -40), (2.3, -40), (2.68, -12)], 'ar': [(0, 12), (.80, 12), (1.25, -48), (2.70, -48), (3.02, 12)],
    'hl': [(0, 8), (.4, 8), (.8, 6), (1.3, 12), (1.6, 32), (1.9, 55), (2.25, 45), (2.68, 8)], 'hr': [(0, 8), (.8, 8), (1.25, 2), (2.3, 2), (2.42, 8)],
    'rp': [(0, R0['rp']), (.35, R0['rp']), (.8, (-.30, 1.08, .12)), (1.15, (-.42, 1.06, -.16)), (1.40, (-.46, .86, .02)), (1.533, (-.42, .89, .28)), (1.6, (-.24, .97, .39)), (1.733, (-.06, 1.18, .48)), (1.95, (.16, 1.40, .30)), (2.15, (.17, 1.42, .28)), (2.7, R0['rp'])],
    'rd': [(0, R0['rd']), (.35, R0['rd']), (.8, (-.3, .9, -.2)), (1.15, (-.25, .45, -.86)), (1.40, (-.55, -.35, -.76)), (1.533, (-.95, -.3, -.05)), (1.6, (-.95, -.04, .30)), (1.733, (-.35, .5, .8)), (1.95, (.65, .55, -.5)), (2.15, (.7, .3, -.65)), (2.7, R0['rd'])],
    'rn': [(0, R0['rn']), (.35, R0['rn']), (.8, (-.9, 0, .4)), (1.15, (-.5, -.8, -.3)), (1.40, (.1, -.9, .4)), (1.533, (.15, -.3, .94)), (1.6, (.08, .14, .99)), (1.733, (.75, .2, .6)), (1.95, (.6, -.6, .3)), (2.15, (.6, -.6, .3)), (2.7, R0['rn'])],
    're': [(0, (.6, -1, -.2)), (.8, (.2, -1, .2)), (1.15, (.1, -1, -.2)), (1.6, (.5, -1, -.1)), (1.95, (.3, -.6, 1)), (2.15, (.3, -.6, 1)), (2.7, (.6, -1, -.2))],
    'lp': [(0, R0['lp'])], 'two': [(0, 1)], 'off': [(0, .22), (.35, .22), (.75, .10), (2.2, .10), (2.6, .22)], 'ld': [(0, (-.3, .5, .8))],
    'le': [(0, (.6, -1, -.1)), (1.15, (.7, -.8, -.3)), (1.6, (.5, -1, -.2)), (1.95, (.3, -.8, .7)), (2.15, (.3, -.8, .7)), (2.7, (.6, -1, -.1))],
}, hits('tennis', 24 / FPS, 24, bounce_in(.0, 1.6, .333, -10)))

# ---- tennis serve practice: toss, trophy, racket down behind the back, up to the ball, land on the front foot; the next ball is thrown in
def serve_ball(g, sec):
    i = 34; r = .033; pc, v = aimed(g, 'tennis', i, sec, 30); tr, tc, tin = 25 / FPS, 34 / FPS, 63 / FPS
    def held(j):
        c, _, palm, _ = hand(g, 'R', j); return c + palm * .03
    toss, _ = fly(held(25), pc, tr, tc); after = out_(pc, v, tc); arrive = held(63)
    into = bounced(arrive, tin, V(arrive[0], r, arrive[2] + 1.5), tin - .333, -8)
    def path(t):
        j = int(round(t * FPS))
        if t <= tr or t >= tin - 1e-6: return held(j % (g.n - 1))
        if t <= tc: return toss(t)
        return after(t) if t < 2.9 else into(t)
    carried(g, 'tennis', path, sec)

S0 = dict(hips=(0, .055, .0), rp=(.10, 1.10, .28), rd=(-.3, .2, .93), rn=(.95, 0, .3), lp=(-.08, 1.14, .42))
stroke('forge-tennis-serve-practice', 'Tennis Serve Practice', 'fd tr.9 co.8 ob.6 q.5 g.5 ca.4 sd.4', 'tennis', 66, (-.95, .2, .5), {
    'hips': [(0, S0['hips']), (.55, S0['hips']), (1.0, (.02, .065, -.06)), (1.667, (-.01, .14, .09)), (1.867, (-.02, .17, .12)), (2.067, (-.02, .07, .15)), (2.267, (-.02, -.04, .22)), (2.45, (-.02, .0, .32)), (2.667, (-.02, .12, .40)), (2.95, (.0, .09, .34)), (3.4, (.02, .06, .14)), (3.95, S0['hips'])],
    'lean': [(0, 10), (.55, 10), (1.0, 14), (1.667, -8), (1.867, -9), (2.067, -4), (2.267, 4), (2.45, 18), (2.667, 28), (2.95, 20), (3.6, 10)],
    'side': [(0, 0), (1.0, 0), (1.667, 14), (1.867, 17), (2.067, 6), (2.267, -18), (2.45, -12), (2.667, -5), (3.3, 0)], 'bend': [(0, 3), (1.667, -6), (2.067, -8), (2.667, 10), (3.3, 3)],
    'hy': [(0, 60), (.55, 60), (1.0, 58), (1.667, 70), (1.867, 66), (2.067, 45), (2.267, 25), (2.45, 5), (2.667, -5), (3.0, 15), (3.6, 60)],
    'cy': [(0, 68), (.55, 68), (1.0, 66), (1.667, 92), (1.867, 92), (2.067, 62), (2.267, 25), (2.45, -10), (2.667, -30), (3.0, -30), (3.35, -5), (3.75, 68)],
    'look': [(0, 5), (1.0, 5), (1.667, 10), (2.267, 5), (2.667, -5), (3.6, 5)], 'nod': [(0, 8), (1.0, 6), (1.45, -18), (1.667, -28), (2.067, -30), (2.267, -26), (2.45, 0), (2.667, 8), (3.6, 8)],
    'bl': [(0, (-.03, 0, .26)), *still(2.0, 2.133, v=(-.03, 0, .26)), (2.267, (-.03, .07, .36)), (2.40, (-.04, 0, .52)), *still(3.0, 3.4, v=(-.04, 0, .52)), (3.6, (-.03, .07, .39)), (3.8, (-.03, 0, .26))],
    'br': [(0, (.12, 0, -.18)), *still(1.5, 2.133, v=(.12, 0, -.18)), (2.267, (.14, .09, -.10)), (2.467, (.20, .26, -.18)), (2.70, (.20, .24, .02)), (2.933, (.22, 0, .30)), (3.067, (.22, 0, .30)), (3.25, (.18, .08, .06)), (3.45, (.12, 0, -.18))],
    'al': [(0, 45), (.55, 45), (2.133, 45), (2.40, 30), (3.6, 30), (3.8, 45)], 'ar': [(0, 78), (2.067, 78), (2.467, 30), (2.933, 25), (3.067, 25), (3.45, 78)],
    'hl': [(0, 0), (1.75, 0), (2.133, 18), (2.267, 32), (2.467, 8), (2.7, 0)], 'hr': [(0, 0), (1.40, 10), (1.867, 28), (2.067, 40), (2.267, 45), (2.7, 30), (2.933, 8), (3.067, 8), (3.45, 0)],
    'rp': [(0, S0['rp']), (.55, S0['rp']), (1.0, (.24, .92, .20)), (1.40, (.50, 1.10, -.22)), (1.667, (.42, 1.46, -.18)), (1.8667, (.34, 1.58, -.14)), (1.9333, (.33, 1.64, -.13)), (2.0000, (.31, 1.68, -.11)), (2.0667, (.30, 1.68, -.08)), (2.1333, (.31, 1.78, -.02)), (2.2000, (.29, 1.90, .06)), (2.2667, (.20, 2.07, .42)), (2.3333, (.09, 1.86, .70)), (2.4000, (.02, 1.58, .80)), (2.60, (.11, 1.21, .90)), (2.80, (-.02, .96, .84)), (3.10, (-.04, 1.00, .66)), (3.35, (.06, 1.06, .56)), (3.65, (.18, 1.08, .44)), (3.95, S0['rp'])],
    'rd': [(0, S0['rd']), (.55, S0['rd']), (1.0, (.0, -.6, .8)), (1.40, (.35, -.5, -.8)), (1.667, (.25, .65, -.72)), (1.8667, (-.1, .99, -.05)), (1.9333, (.25, .45, -.85)), (2.0000, (.3, -.45, -.84)), (2.0667, (.15, -.98, -.12)), (2.1333, (.75, -.35, -.56)), (2.2000, (.62, .5, -.6)), (2.2667, (-.08, .996, .02)), (2.3333, (-.16, .55, .82)), (2.4000, (-.3, .05, .95)), (2.60, (-.85, -.4, .35)), (2.80, (-.55, -.65, .52)), (3.10, (-.6, -.45, .65)), (3.6, S0['rd'])],
    'rn': [(0, S0['rn']), (1.0, (1, 0, 0)), (1.867, (-.5, 0, .85)), (2.067, (-.9, -.1, .3)), (2.2000, (-.5, -.05, .86)), (2.267, (0, -.02, 1)), (2.3333, (-.6, -.25, .75)), (2.467, (-.95, -.2, .2)), (2.80, (-.6, .5, -.6)), (3.6, S0['rn'])],
    're': [(0, (.6, -1, -.2)), (1.0, (.6, -1, -.3)), (1.667, (1, -.5, -.5)), (1.867, (1, -.3, -.3)), (2.067, (1, .5, .2)), (2.267, (1, -.2, -.3)), (2.467, (.6, .2, -.6)), (2.80, (.5, -.3, 1)), (3.10, (.8, -.7, .1)), (3.6, (.6, -1, -.2))],
    'lp': [(0, S0['lp']), (.55, S0['lp']), (1.0, (-.10, .94, .34)), (1.40, (-.06, 1.60, .55)), (1.667, (-.05, 2.00, .36)), (1.867, (-.05, 1.98, .36)), (2.067, (-.12, 1.50, .40)), (2.267, (-.24, 1.20, .60)), (2.667, (-.42, 1.06, .72)), (3.0, (-.44, 1.06, .70)), (3.6, (-.32, 1.36, .62)), (4.0, (-.12, 1.22, .50))],
    'two': [(0, 0)], 'off': [(0, .2)], 'ld': [(0, (.4, .6, .7)), (1.40, (.4, .6, .7)), (1.667, (.5, .1, .85)), (2.067, (.5, .5, .7)), (2.667, (.6, .7, .3)), (3.6, (.4, .6, .7))],
    'le': [(0, (.6, -1, -.1)), (1.40, (.7, -.3, -.6)), (1.667, (.6, 0, -1)), (2.067, (.6, -.6, -.5)), (2.667, (.8, -1, -.2)), (3.6, (.6, -1, -.1))],
}, serve_ball, strict=True, skin='overhead', free=(170, 90, -.09))

# ---- badminton match: the smash with a small scissor jump
B0 = dict(hips=(0, .09, .02), rp=(.18, 1.22, .36), rd=(-.2, .75, .62), rn=(.5, -.2, .85), lp=(-.28, 1.16, .34))
stroke('forge-badminton-match', 'Badminton Match', 'q g.8 ca.8 co.8 ob.6 fd.6 tr.5', 'badminton', 48, (-.95, .2, .55), {
    'hips': [(0, B0['hips']), (.45, B0['hips']), (.90, (.06, .10, -.12)), (1.20, (.07, .15, -.14)), (1.40, (.03, .04, -.08)), (1.60, (.0, -.085, -.02)), (1.667, (.0, -.09, .0)), (1.867, (.0, .09, .0)), (2.0, (.0, .13, .0)), (2.4, (.0, .08, .02)), (2.85, B0['hips'])],
    'lean': [(0, 16), (.45, 16), (1.2, 0), (1.4, -4), (1.667, 6), (1.9, 22), (2.1, 24), (2.8, 16)], 'side': [(0, 0), (.45, 0), (1.2, 12), (1.4, 8), (1.667, -16), (1.9, -8), (2.4, 0)], 'bend': [(0, 3), (1.2, -5), (1.4, -8), (1.9, 8), (2.4, 3)],
    'hy': [(0, 0), (.45, 0), (.9, 58), (1.2, 62), (1.4, 42), (1.667, 6), (1.9, -18), (2.1, -20), (2.8, 0)],
    'cy': [(0, 0), (.45, 0), (.9, 80), (1.2, 90), (1.4, 66), (1.667, 14), (1.9, -28), (2.1, -36), (2.8, 0)],
    'look': [(0, 0), (.9, 12), (1.667, 5), (2.0, -8), (2.8, 0)], 'nod': [(0, 0), (.45, 0), (.9, -28), (1.4, -34), (1.667, -28), (2.0, 4), (2.8, 0)],
    'br': [(0, (.24, 0, .06)), (.45, (.24, 0, .06)), (.65, (.26, .08, -.16)), (.90, (.24, 0, -.38)), *still(1.30, 1.467, v=(.24, 0, -.38)), (1.60, (.24, .11, -.16)), (1.667, (.23, .12, .02)), (1.80, (.20, 0, .24)), *still(2.25, 2.35, v=(.20, 0, .24)), (2.55, (.23, .07, .16)), (2.75, (.24, 0, .06))],
    'bl': [(0, (-.24, 0, .06)), *still(1.30, 1.467, v=(-.24, 0, .06)), (1.60, (-.24, .12, -.08)), (1.667, (-.24, .13, -.20)), (1.80, (-.24, 0, -.32)), *still(2.0, 2.75, v=(-.24, 0, -.32)), (2.90, (-.24, .07, -.14)), (3.05, (-.24, 0, .06))],
    'al': [(0, -10), (.9, -10), (1.2, 45), (1.467, 45), (1.80, -10)], 'ar': [(0, 10), (.45, 10), (.9, 78), (1.4, 78), (1.867, 5), (2.75, 10)],
    'hr': [(0, 12), (.45, 12), (.9, 5), (1.3, 5), (1.467, 40), (1.667, 30), (1.867, 6), (2.35, 8), (2.75, 12)],
    'hl': [(0, 12), (.9, 20), (1.2, 18), (1.467, 30), (1.667, 30), (1.867, 25), (2.4, 30), (2.85, 12)],
    'rp': [(0, B0['rp']), (.45, B0['rp']), (.90, (.46, 1.40, -.14)), (1.20, (.52, 1.46, -.24)), (1.40, (.42, 1.72, -.20)), (1.533, (.34, 1.82, -.06)), (1.667, (.22, 2.10, .26)), (1.80, (.10, 1.72, .58)), (2.0, (-.08, 1.22, .50)), (2.2, (-.14, 1.08, .48)), (2.8, B0['rp'])],
    'rd': [(0, B0['rd']), (.45, B0['rd']), (.90, (.05, .95, -.3)), (1.20, (-.15, .97, .1)), (1.40, (-.2, -.5, -.85)), (1.533, (.1, -.6, -.8)), (1.667, (-.02, .975, .22)), (1.80, (-.25, .1, .96)), (2.0, (-.45, -.89, -.05)), (2.2, (-.75, -.35, .55)), (2.8, B0['rd'])],
    'rn': [(0, B0['rn']), (.9, (-.4, 0, .9)), (1.4, (-.9, 0, .3)), (1.667, (0, -.26, .97)), (1.80, (-.8, -.5, .2)), (2.0, (-.5, .6, -.6)), (2.8, B0['rn'])],
    're': [(0, (.6, -1, -.2)), (.9, (1, -.5, -.5)), (1.2, (1, -.3, -.5)), (1.4, (1, .5, .2)), (1.667, (1, -.2, -.3)), (2.0, (.7, -.8, .4)), (2.8, (.6, -1, -.2))],
    'lp': [(0, B0['lp']), (.45, B0['lp']), (.90, (.18, 1.70, .36)), (1.20, (.24, 1.74, .32)), (1.40, (.08, 1.62, .44)), (1.667, (-.30, 1.28, .26)), (2.0, (-.48, 1.10, .12)), (2.8, B0['lp'])],
    'two': [(0, 0)], 'off': [(0, .2)], 'ld': [(0, (.2, .8, .6)), (1.2, (.3, .4, .85)), (2.0, (.2, .5, .85))],
    'le': [(0, (.8, -1, -.1)), (1.2, (.6, -1, .3)), (2.0, (.7, -1, -.1)), (2.8, (.8, -1, -.1))],
}, hits('shuttle', 25 / FPS, 34, shuttle_in((.0, 4.4, 7.0), 1.5, (0, 8, -10))), strict=True, skin='overhead')

# ---- badminton drills: lunge to the net and lift the shuttle high to the back
N0 = dict(hips=(0, .09, .0), rp=(.16, 1.08, .40), rd=(-.15, .45, .88), rn=(.5, .3, .8), lp=(-.30, 1.08, .30))
stroke('forge-badminton-drills', 'Badminton Drills', 'q g.9 h.6 ca.6 co.6 fd.4 fa.4', 'badminton', 48, (-1, .2, .32), {
    'hips': [(0, N0['hips']), (.40, N0['hips']), (.70, (.04, .12, .10)), (1.00, (.07, .13, .28)), (1.267, (.08, .25, .46)), (1.467, (.08, .29, .50)), (1.75, (.08, .27, .48)), (2.05, (.06, .16, .34)), (2.40, (.02, .09, .08)), (2.65, N0['hips'])],
    'lean': [(0, 14), (.4, 14), (1.267, 16), (1.467, 20), (1.8, 14), (2.5, 14)], 'side': [(0, 0)], 'bend': [(0, 3), (1.467, 6), (2.4, 3)],
    'hy': [(0, 0), (.4, 0), (1.0, 12), (1.467, 14), (2.0, 10), (2.6, 0)], 'cy': [(0, 0), (.4, 0), (1.0, 20), (1.467, 24), (2.0, 14), (2.6, 0)],
    'look': [(0, 0)], 'nod': [(0, 0), (.8, 6), (1.467, 4), (1.75, -18), (2.2, -6)],
    'br': [(0, (.24, 0, .06)), (.60, (.24, 0, .06)), (.867, (.22, .14, .55)), (1.20, (.20, 0, 1.02)), *still(1.80, 1.93, v=(.20, 0, 1.02)), (2.17, (.22, .12, .55)), (2.467, (.24, 0, .06))],
    'bl': [(0, (-.24, 0, .06))], 'al': [(0, -28)], 'ar': [(0, 10), (.6, 10), (1.2, 8), (1.9, 8), (2.5, 10)],
    'hr': [(0, 10), (.6, 25), (.867, 0), (1.2, 0), (1.9, 0), (2.467, 10)], 'hl': [(0, 10), (.6, 15), (1.0, 40), (1.467, 52), (1.9, 50), (2.3, 30), (2.65, 10)],
    'rp': [(0, N0['rp']), (.40, N0['rp']), (.867, (.22, 1.06, .68)), (1.1333, (.20, .99, .76)), (1.2000, (.20, .95, .80)), (1.2667, (.20, .91, .85)), (1.3333, (.20, .87, .92)), (1.4000, (.19, .91, 1.02)), (1.4667, (.18, 1.04, 1.08)), (1.5333, (.18, 1.20, 1.06)), (1.75, (.18, 1.30, 1.00)), (2.10, (.18, 1.20, .72)), (2.65, N0['rp'])],
    'rd': [(0, N0['rd']), (.40, N0['rd']), (.867, (.5, -.15, .85)), (1.1333, (.9, -.35, .1)), (1.2000, (.9, -.4, -.15)), (1.2667, (.85, -.5, -.2)), (1.3333, (.8, -.6, .15)), (1.4000, (.45, -.5, .74)), (1.4667, (.2, -.05, .98)), (1.5333, (.08, .42, .9)), (1.75, (.0, .80, .60)), (2.10, (-.1, .65, .75)), (2.65, N0['rd'])],
    'rn': [(0, N0['rn']), (.867, (0, 1, 0)), (1.20, (0, .65, -.76)), (1.3333, (0, .5, .86)), (1.40, (0, .85, .52)), (1.4667, (0, .65, .76)), (1.75, (0, -.2, 1)), (2.65, N0['rn'])],
    're': [(0, (.6, -1, -.2)), (1.2, (.5, -1, -.2)), (2.65, (.6, -1, -.2))],
    'lp': [(0, N0['lp']), (.40, N0['lp']), (.867, (-.42, 1.08, .28)), (1.267, (-.50, .92, .28)), (1.90, (-.50, .92, .30)), (2.65, N0['lp'])],
    'two': [(0, 0)], 'off': [(0, .2)], 'ld': [(0, (.0, .6, .8))], 'le': [(0, (.8, -1, -.3)), (1.3, (.5, -.3, -1)), (1.9, (.5, -.3, -1)), (2.65, (.8, -1, -.3))],
}, hits('shuttle', 21 / FPS, 45, shuttle_in((.0, 7.0, 6.0), 1.4, (0, 1, -7))), strict=True)

# ---- padel match: the bandeja, side on under the lob
P0 = dict(hips=(0, .09, .0), rp=(.10, 1.18, .34), rd=(-.3, .65, .7), rn=(.8, 0, .6), lp=(-.02, 1.20, .42))
stroke('forge-padel-match', 'Padel Match', 'fd q.8 g.7 co.8 ob.7 tr.5 ca.4', 'padel', 48, (-.95, .22, .6), {
    'hips': [(0, P0['hips']), (.40, P0['hips']), (.90, (.07, .10, -.10)), (1.30, (.08, .13, -.12)), (1.55, (.04, .10, -.04)), (1.733, (.0, .065, .03)), (2.0, (-.02, .09, .10)), (2.3, (-.02, .10, .10)), (2.9, P0['hips'])],
    'lean': [(0, 14), (.4, 14), (1.3, 2), (1.733, 4), (2.2, 14), (2.9, 14)], 'side': [(0, 0), (.4, 0), (1.3, 6), (1.733, -8), (2.2, -3), (2.8, 0)], 'bend': [(0, 3), (1.3, -3), (2.2, 5), (2.8, 3)],
    'hy': [(0, 0), (.4, 0), (.9, 55), (1.3, 62), (1.55, 42), (1.733, 22), (2.0, 4), (2.3, 0), (2.9, 0)],
    'cy': [(0, 0), (.4, 0), (.9, 85), (1.3, 92), (1.55, 62), (1.733, 34), (2.0, 4), (2.3, -10), (2.9, 0)],
    'look': [(0, 0), (.9, 12), (1.733, 15), (2.1, 0)], 'nod': [(0, 2), (.4, 0), (.9, -22), (1.5, -24), (1.733, -16), (2.2, 2)],
    'br': [(0, (.26, 0, .06)), (.40, (.26, 0, .06)), (.60, (.30, .08, -.12)), (.85, (.28, 0, -.32)), *still(2.1, 2.3, v=(.28, 0, -.32)), (2.55, (.28, .08, -.12)), (2.8, (.26, 0, .06))],
    'bl': [(0, (-.26, 0, .06))], 'al': [(0, -10), (.85, -10), (1.15, 45), (2.8, 45), (3.1, -10)], 'ar': [(0, 10), (.4, 10), (.85, 75), (1.5, 75), (1.9, 45), (2.3, 45), (2.8, 10)],
    'hr': [(0, 10), (.4, 10), (.85, 4), (1.55, 8), (1.733, 25), (2.0, 38), (2.3, 25), (2.8, 10)], 'hl': [(0, 10), (.85, 12), (1.3, 14), (1.733, 4), (2.8, 10)],
    'rp': [(0, P0['rp']), (.40, P0['rp']), (.90, (.44, 1.50, -.08)), (1.30, (.50, 1.56, -.16)), (1.55, (.56, 1.60, .02)), (1.733, (.46, 1.68, .40)), (1.867, (.24, 1.54, .55)), (2.10, (-.08, 1.20, .46)), (2.35, (-.10, 1.18, .42)), (2.9, P0['rp'])],
    'rd': [(0, P0['rd']), (.40, P0['rd']), (.90, (.05, .97, -.2)), (1.30, (-.2, .88, -.43)), (1.55, (.2, .72, -.66)), (1.733, (.42, .88, .22)), (1.867, (-.25, .72, .65)), (2.10, (-.82, .25, .5)), (2.35, (-.8, .3, .52)), (2.9, P0['rd'])],
    'rn': [(0, P0['rn']), (.9, (-.2, .1, 1)), (1.55, (.1, .5, .86)), (1.733, (-.06, -.06, 1)), (1.867, (-.35, .3, .9)), (2.1, (-.2, .9, .35)), (2.9, P0['rn'])],
    're': [(0, (.6, -1, -.2)), (.9, (1, -.7, -.3)), (1.3, (1, -.6, -.4)), (1.733, (1, -.5, -.2)), (2.1, (.4, -1, .3)), (2.9, (.6, -1, -.2))],
    'lp': [(0, P0['lp']), (.40, P0['lp']), (.90, (.20, 1.58, .42)), (1.30, (.24, 1.62, .42)), (1.55, (.06, 1.50, .48)), (1.733, (-.30, 1.28, .34)), (2.1, (-.50, 1.06, .34)), (2.9, P0['lp'])],
    'two': [(0, 1), (.40, 1), (.60, 0), (2.4, 0), (2.85, 1)], 'off': [(0, .15)], 'ld': [(0, (-.3, .7, .65)), (.9, (.2, .6, .75)), (2.1, (.3, .6, .75)), (2.9, (-.3, .7, .65))],
    'le': [(0, (.6, -1, -.1)), (.9, (.8, -.8, -.2)), (2.1, (.8, -1, -.3)), (2.9, (.6, -1, -.1))],
}, hits('padel', 26 / FPS, 17, volley_in((.0, 4.0, 15.0), 26 / FPS)), strict=True, skin='overhead')

# ---- padel drills: the forehand volley, stepping in with the front foot
stroke('forge-padel-drills', 'Padel Drills', 'q g.7 co.7 ob.6 fd.6 fa.5 ca.4', 'padel', 36, (-.9, .24, .7), {
    'hips': [(0, P0['hips']), (.25, (0, .09, .0)), (.45, (.03, .13, .0)), (.70, (.05, .12, .08)), (.933, (.03, .13, .20)), (1.133, (.01, .14, .25)), (1.40, (.0, .13, .27)), (1.65, (.0, .11, .18)), (2.0, P0['hips'])],
    'lean': [(0, 14), (.45, 18), (1.133, 14), (2.0, 14)], 'side': [(0, 0)], 'bend': [(0, 3)],
    'hy': [(0, 0), (.45, 0), (.75, 34), (.933, 32), (1.133, 24), (1.4, 18), (2.0, 0)], 'cy': [(0, 0), (.45, 0), (.75, 55), (.933, 50), (1.133, 30), (1.4, 16), (2.0, 0)],
    'look': [(0, 0), (.75, 8), (1.133, 14), (1.5, 0)], 'nod': [(0, 4), (1.133, 10), (1.6, 4)],
    'br': [(0, (.26, 0, .06))], 'bl': [(0, (-.26, 0, .06)), (.55, (-.26, 0, .06)), (.75, (-.10, .09, .36)), (.967, (.0, 0, .60)), *still(1.35, 1.45, v=(.0, 0, .60)), (1.65, (-.14, .08, .34)), (1.85, (-.26, 0, .06))],
    'al': [(0, -10), (.55, -10), (.967, 25), (1.55, 25), (2.0, -10)], 'ar': [(0, 10), (.25, 10), (.55, 55), (1.85, 55), (2.2, 10)],
    'hr': [(0, 10), (.45, 6), (.75, 8), (1.133, 28), (1.4, 36), (1.6, 28), (2.0, 10)], 'hl': [(0, 10), (.45, 6), (.967, 0), (1.55, 0), (2.0, 10)],
    'rp': [(0, P0['rp']), (.40, (.10, 1.20, .34)), (.55, (.28, 1.23, .34)), (.75, (.44, 1.26, .18)), (.933, (.46, 1.24, .22)), (1.133, (.40, 1.18, .56)), (1.267, (.32, 1.11, .66)), (1.50, (.28, 1.14, .58)), (2.0, P0['rp'])],
    'rd': [(0, P0['rd']), (.40, P0['rd']), (.75, (.2, .96, .2)), (.933, (.6, .8, -.05)), (1.133, (.68, .72, .14)), (1.267, (.45, .72, .53)), (1.50, (.0, .85, .52)), (2.0, P0['rd'])],
    'rn': [(0, P0['rn']), (.75, (-.1, .1, 1)), (1.133, (-.03, .05, 1)), (1.267, (0, .4, .92)), (2.0, P0['rn'])],
    're': [(0, (.6, -1, -.2)), (.75, (.8, -1, -.3)), (1.133, (.5, -1, -.2)), (2.0, (.6, -1, -.2))],
    'lp': [(0, P0['lp']), (.40, P0['lp']), (.75, (.08, 1.18, .50)), (.933, (-.02, 1.14, .62)), (1.133, (-.34, 1.08, .66)), (1.5, (-.38, 1.08, .66)), (2.0, P0['lp'])],
    'two': [(0, 1), (.40, 1), (.60, 0), (1.55, 0), (1.95, 1)], 'off': [(0, .15)], 'ld': [(0, (-.3, .7, .65)), (.75, (.2, .7, .7)), (1.5, (.3, .7, .65)), (2.0, (-.3, .7, .65))], 'le': [(0, (.6, -1, .2))],
}, hits('padel', 17 / FPS, 14, volley_in((.1, 1.7, 14.0), 17 / FPS)), strict=True)
