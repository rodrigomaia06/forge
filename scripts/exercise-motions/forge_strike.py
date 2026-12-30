"""Forge's striking arts: one combination each for boxing, kickboxing and Muay Thai, orthodox (left foot and left hand lead; the library's 'R' is the body's left).

Every clip is written in seconds. The trunk is sampled per frame into the keys; fists and feet are placed in the room
(arm='on', leg='on'), so a planted foot turns about its ball without sliding and a blow ends where its target is."""
import numpy as np
from body import V, X, Y, Z, unit, pitch, yaw, roll, rot, turn, two_bone, ease, track
from flow import blend
from lib import ex
from sets.forge_props import gloves, heavy_bag, bag_swing

SD = dict(L=-1, R=1)
def bump(t, a, b, c, d):
    """0, up to 1 between a and b, held to c, back to 0 at d."""
    return float(track(t, [(a, 0.), (b, 1.), (c, 1.), (d, 0.)]))

def punch(t, a, b, c, d):
    """As bump, on a sine: a straight blow without the fast middle of an eased one, so the elbow opens evenly."""
    x = min(np.clip((t - a) / (b - a), 0, 1), np.clip((d - t) / (d - c), 0, 1)); return float((1 - np.cos(np.pi * x)) / 2)

def trunk(q):
    P = yaw(q['turn']) @ pitch(q['lean'])
    return P, P @ yaw(q['twist']) @ roll(q['side']) @ pitch(q['bend'])

def hips_at(b, S, q): return V(q['hip'][0] * S, b.p['hips'][1] - q['drop'] * b.h, b.p['hips'][2] + q['hip'][2] * S)

def shoulder(b, S, q, k, u=None):
    """The shoulder joint. u: way of the upper arm; the girdle follows it, as in flow.Flow.shift."""
    P, C = trunk(q); hips = hips_at(b, S, q); at = b.p['shoulder' + k] - b.p['waist']
    if u is not None:
        c = C.T @ u; up = ease((np.degrees(np.arccos(np.clip(-c[1], -1, 1))) - 50) / 115)
        at = at + V(-SD[k] * .020 * up, .040 * up, .012 * max(0, c[2]) * (1 - up) - .024 * max(0, -c[2]))
    return hips + P @ (b.p['waist'] - b.p['hips']) + C @ at, C

def span(b, k, angle):
    """Shoulder to fist with a straight wrist and the elbow at this inner angle."""
    a, c = b.upper, b.fore + np.linalg.norm(b.grip[k]); return np.sqrt(a * a + c * c - 2 * a * c * np.cos(np.radians(angle)))

# ---------------------------------------------------------------- hands
# a pose of one fist: at (from the shoulder, chest axes: out, up, forward), th (thumb), el (elbow)
def P_(at=None, th=(-.35, .1, -1), el=(.12, -1, .1), aim=None, hit=None, bones=None): return dict(at=at, th=th, el=el, aim=aim, hit=hit, bones=bones)
GUARD = P_((-.045, .09, .2))
HIGH = P_((-.038, .128, .205), el=(.18, -1, .15))
JAB = P_(th=(-1, .15, 0), el=(.7, -.7, 0), aim=(.01, .02))              # aim: (x of the target, height above the shoulder); the arm nearly straight
UP = (-.3, 1, 0)
HOOK_LOAD = P_((.05, .03, .27), th=(-.3, 1, 0), el=(1, -.25, -.1))
HOOK = P_((-.17, .07, .34), th=(-.3, 1, -.1), el=(1, .12, 0))            # elbow bent about 90 and level with the fist
# bones: the ways of the upper arm and the forearm in the room (out, up, forward): the elbow leads
ELBOW_LOAD = P_(th=(-1, 0, 0), bones=((.95, -.08, .2), (-.7, .1, .7)))
ELBOW = P_(th=(0, 1, 0), bones=((-.2, .12, .97), (-.8, -.18, -.55)))
SWING = P_((.2, -.5, -.02), th=(-.2, .35, 1), el=(.5, -.2, -1))          # the arm on the kicking side swings down

SWUNG = P_((.17, -.14, .27), th=(-.3, .8, .5), el=(.8, -.6, -.3))
def swung(w):
    """The share w of the swung arm, on a curve that goes round the trunk."""
    return [(SWING, lambda t: w * w), (SWUNG, lambda t: 2 * w * (1 - w))]

def fist(b, S, q, k, pose, t):
    sh, C = shoulder(b, S, q, k); sd = SD[k]
    if pose['bones'] is not None:
        u, f = (unit(V(sd * d[0], d[1], d[2])) for d in pose['bones']); return sh + u * b.upper + f * (b.fore + np.linalg.norm(b.grip[k]))
    if pose['hit'] is not None: c, short = pose['hit'](S, t); d = c - sh; return c - unit(d) * short
    if pose['aim'] is not None:      # straight ahead, the elbow almost open
        x, y = pose['aim']; d = unit(V(x * S, sh[1] + y * S, sh[2] + .6) - sh); sh, _ = shoulder(b, S, q, k, d); return sh + unit(V(x * S, sh[1] + y * S, sh[2] + .6) - sh) * span(b, k, 169 if k == 'R' else 165)
    a = pose['at']; return sh + C @ (V(sd * a[0], a[1], a[2]) * S)

def elbow(q, k, pose):
    """Where the elbow looks, in the chest's axes."""
    if pose['bones'] is None: return unit(V(*pose['el']))
    d = pose['bones'][0]; return trunk(q)[1].T @ unit(V(SD[k] * d[0], d[1], d[2])) * V(SD[k], 1, 1)

def thumb(C, k, pose):
    """Where the thumb points, in the room. An elbow blow gives it in the room, not in the chest's axes."""
    d = unit(V(SD[k] * pose['th'][0], pose['th'][1], pose['th'][2])); return d if pose['bones'] is not None else C @ d

def mixed(t, plan, rest):
    """plan: [(pose, weight over time)] -> the poses with their shares; what is left is the guard."""
    out = [(p, w(t)) for p, w in plan]; left = 1 - sum(w for _, w in out)
    return [(rest, max(0., left))] + [(p, w) for p, w in out if w > 1e-6]

# ---------------------------------------------------------------- feet
def foot(x, z, fo, fp=0., lift=0.): return dict(x=x, z=z, fo=fo, fp=fp, lift=lift)

def planted(b, S, k, f):
    """The ankle and the turn of a foot whose ball is at x, z: it turns about the ball."""
    F = yaw(SD[k] * f['fo']) @ pitch(f['fp']); y = b.stand(k, F, 0, 0)[1]
    ball = F @ V(0, 0, b.ball[2] - b.p['ankle' + k][2]); return V(f['x'] * S - ball[0], y + f['lift'] * S, f['z'] * S - ball[2]), F

def stance(q, k, f): return yaw(q['turn'] * .4) @ yaw(SD[k] * f['fo'] * .8) @ unit(V(SD[k] * .08, 0, 1))

def spline(x, xs, ys):
    """Smooth through the values ys at xs, at rest at the last one."""
    i = max(0, min(len(xs) - 2, int(np.searchsorted(xs, x, 'right')) - 1)); h = xs[i + 1] - xs[i]; u = (x - xs[i]) / h
    def slope(j): return 0 * ys[0] if j == len(xs) - 1 else (ys[1] - ys[0]) / (xs[1] - xs[0]) if j == 0 else (ys[j + 1] - ys[j - 1]) / (xs[j + 1] - xs[j - 1])
    return (2 * u ** 3 - 3 * u * u + 1) * ys[i] + (u ** 3 - 2 * u * u + u) * h * slope(i) + (-2 * u ** 3 + 3 * u * u) * ys[i + 1] + (u ** 3 - u * u) * h * slope(i + 1)

def looks(q, k, f, kick):
    """Way the kneecap looks at this point of the kick."""
    s = kick['s']
    if s <= 0: return stance(q, k, f)
    way = kick['way']; return unit(spline(s, [0] + [w[0] for w in way], [stance(q, k, f)] + [unit(V(*w[3])) for w in way]))

def kicked(b, S, q, k, f, kick):
    """kick: s 0 (on the floor) .. 1 (at the target), way [(s, way of the thigh, knee bend in degrees, way the kneecap looks)], ap: toes down from
    square to the shin (60 pointed, -12 pulled up). The foot hangs on the shin, so it turns as the shin turns."""
    ankle, F = planted(b, S, k, f); s = kick['s']; front = looks(q, k, f, kick)
    if s <= 0: return ankle, F, front
    P, _ = trunk(q); hip = hips_at(b, S, q) + P @ (b.p['hip' + k] - b.p['hips'])
    def leg(t, a, pole):
        """Shin and its front for a thigh along t bent by a, the kneecap towards pole."""
        n = unit(pole - t * (pole @ t)); return np.cos(a) * t - np.sin(a) * n, np.sin(a) * t + np.cos(a) * n
    knee, end = two_bone(hip, ankle, b.thigh, b.shin, stance(q, k, f)); end = unit(ankle - knee); t0 = unit(knee - hip); a0 = np.degrees(np.arccos(np.clip(t0 @ end, -1, 1)))
    way = kick['way']; xs = [0] + [w[0] for w in way]; t = unit(spline(s, xs, [t0] + [unit(V(*w[1])) for w in way])); a = np.radians(spline(s, xs, [a0] + [float(w[2]) for w in way]))
    shin, ahead = leg(t, a, front); rest = b.p['ankle' + k] - b.p['knee' + k]
    R0 = turn(rest, Z, *leg(t0, np.radians(a0), stance(q, k, f))).T @ F
    at = hip + t * b.thigh + shin * b.shin
    return at, turn(rest, Z, shin, ahead) @ blend(R0, pitch(kick['ap']), float(ease(min(1, s / .6)))), front

# ---------------------------------------------------------------- a whole clip
BASE = dict(turn=-22, twist=-8, lean=6, bend=9, side=0, nod=9, drop=.04, hip=(0, 0, -.02))
LEAD, REAR = (.10, .25, -6, 4), (-.13, -.22, 42, 20)

def fight(id, name, muscle, sec, state, rest=(GUARD, GUARD), camera=(1, .16, .55), extra=(), glove=True):
    """state(t in seconds) -> trunk values that differ from BASE, footR/footL, kickR/kickL, handR/handL = [(pose, share)]."""
    cache = {}
    def at(t):
        t = round(float(t), 5)
        if t not in cache:
            s = state(t); q = {**BASE, **{n: s[n] for n in BASE if n in s}}
            q['foot'] = dict(R=s.get('footR', foot(*LEAD)), L=s.get('footL', foot(*REAR)))
            q['kick'] = {k: s.get('kick' + k) for k in 'LR'}
            q['hand'] = dict(R=s.get('handR', [(rest[0], 1.)]), L=s.get('handL', [(rest[1], 1.)]))
            cache[t] = q
        return cache[t]
    def legs(k, p):
        b, S = p['b'], p['S']; q = at(p['t'] * sec); f = q['foot'][k]
        if q['kick'][k]: return kicked(b, S, q, k, f, q['kick'][k])
        ankle, F = planted(b, S, k, f); return ankle, F, None
    def step(k, sw, p):
        ankle, F, _ = legs(k, p); b = p['b']
        return ankle - F @ (b.p['ankle' + k] * V(0, 1, 1) - V(0, .003, .5 * (b.toe + b.heel))), F[:, 1], F[:, 2]
    def hold(k, sw, p):
        b, S, t = p['b'], p['S'], p['t'] * sec; q = at(t); _, C = trunk(q); parts = q['hand'][k]
        at_ = [(pose, w, fist(b, S, q, k, pose, t)) for pose, w in parts if w > 1e-6]; total = sum(w for _, w, _ in at_)
        pos = sum(f * w for _, w, f in at_) / total; th = unit(sum(thumb(C, k, pose) * w for pose, w, _ in at_))
        L = b.fore + np.linalg.norm(b.grip[k]); el = unit(C @ (unit(sum(elbow(q, k, pose) * w for pose, w in parts)) * V(SD[k], 1, 1)))
        if any(pose['bones'] is not None for pose, _, _ in at_):      # an elbow blow turns the upper arm and the forearm, not the fist on a line
            sh, _ = shoulder(b, S, q, k); u, f = V(0, 0, 0), V(0, 0, 0)
            for pose, w, to in at_:
                e, _s = two_bone(sh, to, b.upper, L, unit(C @ (elbow(q, k, pose) * V(SD[k], 1, 1)))); u = u + unit(e - sh) * w; f = f + unit(to - e) * w
            u, f = unit(u), unit(f); c = float(u @ f)
            if c < -.77: f = unit(unit(f - u * c) * .638 - u * .77)      # never folded beyond what an elbow does
            pos = sh + u * b.upper + f * L
        sh, _ = shoulder(b, S, q, k)
        for _ in range(3):
            e, _s = two_bone(sh, pos, b.upper, L, el); sh, _ = shoulder(b, S, q, k, unit(e - sh))
        f = unit(pos - two_bone(sh, pos, b.upper, L, el)[0])
        return pos, unit(th - f * (th @ f))      # the thumb square to the forearm: the wrist stays straight
    N = round(sec * 30); keys = []; cache0 = {}
    for j in range(N):
        t = j / N * sec; q = at(t); key = {n: q[n] for n in BASE}
        key['look'] = float(np.clip(-(q['turn'] + q['twist']), -65, 65))
        for k in 'LR':
            parts = q['hand'][k]; el = sum(elbow(q, k, pose) * w for pose, w in parts); key['el' + k] = tuple(float(x) for x in unit(el))
            f = q['foot'][k]; d = looks(q, k, f, q['kick'][k]) if q['kick'][k] else stance(q, k, f)
            d = yaw(-q['turn']) @ d; key['kn' + k] = (float(SD[k] * d[0]), float(d[1]), float(d[2]))
        keys.append(key)
    gear = [gloves] if glove else []
    gear += list(extra)
    ex(name, muscle, keys, sec, None, dict(BASE), flow=True, root='high', leg='on', arm='on', af='c', rig='overhead', step=step, hold=hold, fast=95, stiff=True, camera=camera,
       gear=(lambda g: [f(g) for f in gear]) if gear else None, id=id)

BOX = 'fd co.8 sd.6 tr.6 ch.5 ob.7 ca.4'
KICK = 'fd q.9 g.6 co.7 ob.7 hf.6 ca.5'

def bounce(t, sec, n, a=.006): return a * (1 - np.cos(2 * np.pi * n * t / sec)) / 2

def add(q, w, **d):
    for n, v in d.items():
        if n == 'hip': q['hip'] = tuple(x + w * y for x, y in zip(q['hip'], v))
        else: q[n] = q[n] + w * v
def pivot(f, w, fo=None, fp=None):
    if fo is not None: f['fo'] += (fo - f['fo']) * w
    if fp is not None: f['fp'] += (fp - f['fp']) * w

def start(t, sec, n=4):
    q = dict(BASE); q['drop'] += bounce(t, sec, n, .007); q['footR'], q['footL'] = foot(*LEAD), foot(*REAR); return q

def jab_(q, t, t0):
    w = punch(t, t0, t0 + .27, t0 + .3, t0 + .6); add(q, w, twist=-14, turn=-6, hip=(0, 0, .05), lean=2); return w
def cross_(q, t, t0, hold=.06):
    w = punch(t, t0 + .02, t0 + .3, t0 + .3 + hold, t0 + .6 + hold); body = bump(t, t0 - .03, t0 + .24, t0 + .27 + hold, t0 + .6 + hold)
    add(q, body, turn=26, twist=22, hip=(.015, 0, .09), lean=4); pivot(q['footL'], body, fo=4, fp=42); return w
def lead_hook_(q, t, t0):
    """Returns the shares of the loading and of the blow."""
    load = bump(t, t0, t0 + .18, t0 + .18, t0 + .44); w = bump(t, t0 + .18, t0 + .43, t0 + .47, t0 + .79)
    add(q, load, twist=14, turn=10, drop=.012, hip=(.03, 0, .01)); add(q, w, turn=-16, twist=-14, hip=(-.03, 0, 0)); pivot(q['footR'], w, fo=-42, fp=24); return load * (1 - w), w

# ---- Boxing Padwork: jab, cross, lead hook, cross
def padwork(t):
    q = start(t, 4.0, 5)
    j = jab_(q, t, .35); c1 = cross_(q, t, .75); hl, h = lead_hook_(q, t, 1.3); c2 = cross_(q, t, 1.95, .12)
    q['handR'] = mixed(t, [(JAB, lambda t: j), (HOOK_LOAD, lambda t: hl), (HOOK, lambda t: h)], GUARD)
    q['handL'] = mixed(t, [(JAB, lambda t: min(1, c1 + c2))], GUARD)
    return q
fight('forge-boxing-padwork', 'Boxing Padwork', BOX, 4.0, padwork)

# ---- Boxing Sparring: slip outside the jab, cross back, roll under a hook, jab, step out and in
def sparring(t):
    q = start(t, 5.0, 8)
    slip = bump(t, .35, .6, .72, 1.0); add(q, slip, side=18, twist=-14, turn=-8, bend=12, drop=.035, hip=(-.04, 0, 0))
    c = cross_(q, t, .95)
    # roll: down, across under the hook from the lead side to the rear side, up
    down = bump(t, 1.95, 2.25, 2.55, 2.9); across = float(track(t, [(1.95, 0.), (2.18, 1.), (2.62, -1.), (2.95, 0.)]))
    add(q, down, drop=.13, bend=18, lean=6); add(q, 1., side=-19 * across, twist=-9 * across, hip=(.075 * across, 0, 0))
    j = jab_(q, t, 3.2)
    # a small step back out of range and in again, one foot after the other
    for k, t0, t1 in (('footL', 3.75, 4.45), ('footR', 3.95, 4.25)):
        f = q[k]; f['z'] -= .16 * float(track(t, [(t0, 0.), (t0 + .2, 1.), (t1, 1.), (t1 + .2, 0.)]))
        f['lift'] = .035 * (np.sin(np.pi * np.clip((t - t0) / .2, 0, 1)) + np.sin(np.pi * np.clip((t - t1) / .2, 0, 1)))
    add(q, bump(t, 3.8, 4.15, 4.4, 4.7), hip=(0, 0, -.14))
    q['handR'] = mixed(t, [(JAB, lambda t: j)], HIGH); q['handL'] = mixed(t, [(JAB, lambda t: c)], HIGH)
    return q
fight('forge-boxing-sparring', 'Boxing Sparring', BOX, 5.0, sparring, rest=(HIGH, HIGH), camera=(.8, .14, 1))

# ---- Heavy Bag: cross to the head, step in, lead and rear hooks to the body, step out
BAG = (0., 1.065)      # the axis of the bag; its leather is .17 round it
def onbag(angle, y, hits, sec, short=.112):
    """A target on the bag: angle from the side facing the boxer (towards +x), at height y, where the swinging bag is then."""
    a = np.radians(angle)
    def f(S, t):
        sx, sz = bag_swing(t / sec, hits, sec); R = rot(X, -sz) @ rot(Z, sx); pivot_ = V(BAG[0], 2.35, BAG[1]) * S
        p = V(BAG[0] + .17 / S * np.sin(a), y, BAG[1] - .17 / S * np.cos(a)) * S
        return pivot_ + R @ (p - pivot_), short      # how far the glove reaches beyond the fist, the way it lands
    return f
HB = 4.6
HB_HITS = [(.66 / HB, 4.5, (0, 1)), (1.57 / HB, 3.8, (-1, .4)), (2.19 / HB, 4.2, (1, .5))]
CROSS_BAG = P_(th=(-1, .15, 0), el=(.7, -.7, 0), hit=onbag(-8, 1.42, HB_HITS, HB))
HOOK_BODY_L = P_(th=(-.2, 1, -.1), el=(1, -.1, -.1), hit=onbag(62, 1.14, HB_HITS, HB, .17))
HOOK_BODY_R = P_(th=(-.2, 1, -.1), el=(1, -.1, -.1), hit=onbag(-62, 1.16, HB_HITS, HB, .152))
WIDE = P_((.07, -.16, .24), th=(-.3, 1, 0), el=(1, -.3, -.4))
STEP = .22
def heavy(t):
    q = start(t, HB, 6)
    c = cross_(q, t, .37)
    for k, t0, t1 in (('footR', .85, 3.0), ('footL', 1.0, 2.82)):      # in: lead first. out: rear first
        f = q[k]; f['z'] += STEP * float(track(t, [(t0, 0.), (t0 + .2, 1.), (t1, 1.), (t1 + .22, 0.)]))
        f['lift'] = .03 * (np.sin(np.pi * np.clip((t - t0) / .2, 0, 1)) + np.sin(np.pi * np.clip((t - t1) / .22, 0, 1)))
    add(q, float(track(t, [(.9, 0.), (1.2, 1.), (2.85, 1.), (3.2, 0.)])), hip=(0, 0, STEP))
    low = bump(t, 1.15, 1.4, 2.25, 2.6); add(q, low, drop=.05, bend=6)
    # lead hook to the body
    l1 = bump(t, 1.18, 1.38, 1.38, 1.55); h1 = bump(t, 1.38, 1.55, 1.62, 1.9)
    add(q, l1, twist=16, turn=8, hip=(.04, 0, 0), side=-10); add(q, h1, turn=-14, twist=-12, side=-4); pivot(q['footR'], h1, fo=-40, fp=22)
    l2 = bump(t, 1.69, 1.89, 1.89, 2.13); h2 = bump(t, 1.9, 2.15, 2.22, 2.5)
    add(q, l2, side=10, twist=-12, hip=(-.03, 0, 0)); add(q, h2, turn=30, twist=20, side=-2, hip=(.02, 0, .02)); pivot(q['footL'], h2, fo=0, fp=42)
    q['handR'] = mixed(t, [(WIDE, lambda t: l1 * (1 - h1)), (HOOK_BODY_L, lambda t: h1)], GUARD)
    q['handL'] = mixed(t, [(CROSS_BAG, lambda t: c), (WIDE, lambda t: l2 * (1 - h2)), (HOOK_BODY_R, lambda t: h2)], GUARD)
    return q
fight('forge-heavy-bag', 'Heavy Bag', BOX, HB, heavy, camera=(-1, .14, .2), extra=[lambda g: heavy_bag(g, *BAG, hits=HB_HITS, sec=HB)])

# ---- Kickboxing Drills: jab, cross, front kick off the rear leg
def drills(t):
    q = start(t, 4.2, 5)
    j = jab_(q, t, .3); c = cross_(q, t, .65)
    s = float(track(t, [(1.55, 0.), (2.05, 1.), (2.12, 1.), (2.7, 0.)])); w = bump(t, 1.4, 2.0, 2.15, 2.8)
    add(q, w, turn=22, twist=-10, lean=-20, bend=-4, hip=(.10, 0, .24), drop=-.03); pivot(q['footR'], w, fo=34, fp=0); pivot(q['footL'], bump(t, 1.4, 1.6, 2.5, 2.8), fp=44)
    if s > 0: q['kickL'] = dict(s=s, ap=-10, way=[(.28, (-.16, -.5, .87), 105, (.12, .7, .7)), (.56, (-.04, .12, 1), 118, (0, 1, .1)), (1., (0, .06, 1), 8, (0, 1, -.05))])
    q['handR'] = mixed(t, [(JAB, lambda t: j)], GUARD); q['handL'] = mixed(t, [(JAB, lambda t: c)], GUARD)
    return q
fight('forge-kickboxing-drills', 'Kickboxing Drills', KICK, 4.2, drills)

# ---- Kickboxing Padwork: cross, lead hook, rear low kick
def lowkick(t):
    q = start(t, 4.2, 5)
    c = cross_(q, t, .3); hl, h = lead_hook_(q, t, .8)
    s = float(track(t, [(1.72, 0.), (2.2, 1.), (2.27, 1.), (2.88, 0.)])); w = bump(t, 1.6, 2.16, 2.3, 2.95)
    add(q, w, turn=88, twist=-22, side=-20, lean=-6, hip=(.13, 0, .17), drop=-.015); pivot(q['footR'], w, fo=88, fp=10); pivot(q['footL'], bump(t, 1.6, 1.8, 2.7, 2.95), fp=44)
    if s > 0: q['kickL'] = dict(s=s, ap=55, way=[(.35, (-.5, -.75, .45), 85, (.2, .3, 1)), (.68, (-.2, -.6, .78), 62, (.85, .15, .45)), (1., (.3, -.46, .84), 25, (.95, .05, -.3))])
    q['handR'] = mixed(t, [(HOOK_LOAD, lambda t: hl), (HOOK, lambda t: h)], GUARD)
    q['handL'] = mixed(t, [(JAB, lambda t: c)] + swung(w), GUARD)
    return q
fight('forge-kickboxing-padwork', 'Kickboxing Padwork', KICK, 4.2, lowkick, camera=(.95, .16, .65))

# ---- Kickboxing Sparring: lead-leg side kick, land, jab
def sidekick(t):
    q = start(t, 4.2, 6)
    s = float(track(t, [(.82, 0.), (1.48, 1.), (1.56, 1.), (2.22, 0.)])); w = bump(t, .6, 1.4, 1.6, 2.35)
    add(q, w, turn=-60, twist=4, side=30, lean=-4, bend=-6, hip=(-.06, 0, -.05), drop=-.03); pivot(q['footL'], w, fo=120, fp=2)
    if s > 0: q['kickR'] = dict(s=s, ap=-8, way=[(.3, (.15, -.5, .85), 100, (-.3, .6, .75)), (.58, (-.05, .16, 1), 118, (-.65, .75, .1)), (1., (0, .1, 1), 10, (-.97, -.22, 0))])
    j = jab_(q, t, 2.75)
    q['handR'] = mixed(t, [(JAB, lambda t: j), (P_((.01, -.05, .31), th=UP, el=(.5, -1, 0)), lambda t: w)], GUARD)
    return q
fight('forge-kickboxing-sparring', 'Kickboxing Sparring', KICK, 4.2, sidekick, camera=(1, .15, .35))

# ---- Muay Thai Heavy Bag: rear roundhouse, the shin on the bag
MT = 3.6
MT_HITS = [(1.22 / MT, 6.0, (1, .7))]
MT_BAG = (.30, .94)
def thaibag(t):
    q = start(t, MT, 4)
    q['turn'], q['lean'] = -16, 2
    q['footR'] = foot(.12, .24, -4, 2); q['footL'] = foot(-.15, -.20, 40, 16)
    s = float(track(t, [(.7, 0.), (1.22, 1.), (1.27, 1.), (2.02, 0.)])); w = bump(t, .62, 1.17, 1.3, 2.1)
    # a short step of the lead foot out to the side opens the hips
    st = float(track(t, [(.45, 0.), (.72, 1.), (2.15, 1.), (2.45, 0.)])); q['footR']['x'] += .09 * st; q['footR']['fo'] += 30 * st
    q['footR']['lift'] = .03 * (np.sin(np.pi * np.clip((t - .45) / .27, 0, 1)) + np.sin(np.pi * np.clip((t - 2.15) / .3, 0, 1)))
    add(q, st, hip=(.06, 0, .02))
    add(q, w, turn=94, twist=-24, side=-27, lean=-4, hip=(.08, 0, .15), drop=-.035); pivot(q['footR'], w, fo=115, fp=14); pivot(q['footL'], bump(t, .6, .8, 1.85, 2.1), fp=44)
    if s > 0: q['kickL'] = dict(s=s, ap=55, way=[(.35, (-.75, -.45, .5), 100, (.2, .2, 1)), (.68, (-.55, .1, .83), 70, (.7, .1, .7)), (1., (.08, .17, .98), 18, (.95, -.25, -.1))])
    q['handL'] = mixed(t, swung(w), HIGH)
    q['handR'] = [(HIGH, 1.)]
    return q
fight('forge-muay-thai-heavy-bag', 'Muay Thai Heavy Bag', KICK, MT, thaibag, rest=(HIGH, HIGH), camera=(-1, .16, .45),
      extra=[lambda g: heavy_bag(g, *MT_BAG, hits=MT_HITS, sec=MT)])

# ---- Muay Thai Padwork: lead elbow, then rear knee
def elbowknee(t):
    q = start(t, 4.2, 5); q['turn'] = -18
    el = bump(t, .3, .62, .62, .94); e = bump(t, .62, .94, 1.04, 1.5)
    add(q, el, twist=16, turn=8, hip=(.03, 0, 0)); add(q, e, turn=-10, twist=-14, hip=(.0, 0, .08), lean=5); pivot(q['footR'], e, fo=-36, fp=20); pivot(q['footL'], e, fp=30)
    s = float(track(t, [(1.85, 0.), (2.35, 1.), (2.5, 1.), (3.1, 0.)])); w = bump(t, 1.75, 2.32, 2.52, 3.2)
    add(q, w, turn=34, twist=-12, lean=-19, bend=-10, hip=(.09, 0, .30), drop=-.045); pivot(q['footR'], w, fo=34, fp=24); pivot(q['footL'], bump(t, 1.7, 1.9, 2.95, 3.2), fp=46)
    if s > 0: q['kickL'] = dict(s=s, ap=55, way=[(.33, (-.05, -.8, .6), 100, (0, .5, .87)), (.66, (-.03, -.3, .95), 125, (0, .95, .3)), (1., (0, .2, .98), 130, (0, 1, -.2))])
    reach = P_((-.14, .09, .44), th=UP, el=(.8, -.7, 0))
    q['handR'] = mixed(t, [(ELBOW_LOAD, lambda t: el * (1 - e)), (ELBOW, lambda t: e), (reach, lambda t: w)], HIGH)
    q['handL'] = mixed(t, [(P_((-.05, -.04, .30), th=UP, el=(.5, -1, 0)), lambda t: w)], HIGH)
    return q
fight('forge-muay-thai-padwork', 'Muay Thai Padwork', KICK, 4.2, elbowknee, rest=(HIGH, HIGH), camera=(.55, .2, 1))

# ---- Muay Thai Sparring: check a low kick with the lead shin, then teep with the same leg
def checkteep(t):
    q = start(t, 4.4, 6); q.update(turn=-14, twist=-6, lean=2); q['drop'] -= .006
    q['footR'] = foot(.11, .20, 2, 12); q['footL'] = foot(-.13, -.20, 40, 10)
    ch = float(track(t, [(.5, 0.), (.82, 1.), (1.12, 1.), (1.48, 0.)])); te = float(track(t, [(2.3, 0.), (2.8, 1.), (2.9, 1.), (3.45, 0.)]))
    wc = bump(t, .4, .8, 1.15, 1.55); wt = bump(t, 2.1, 2.78, 2.92, 3.6)
    add(q, wc, turn=-8, bend=10, hip=(-.09, 0, -.14), drop=-.015); add(q, wt, turn=-6, lean=-20, bend=-6, hip=(-.07, 0, -.03), drop=-.03); pivot(q['footL'], wc, fp=0, fo=48); pivot(q['footL'], wt, fp=14, fo=58)
    if ch > 0: q['kickR'] = dict(s=ch, ap=35, way=[(.5, (.25, -.45, .86), 95, (.1, .7, .7)), (1., (.45, 0, .89), 100, (-.2, .97, .1))])
    if te > 0: q['kickR'] = dict(s=te, ap=-10, way=[(.28, (.05, -.5, .86), 105, (0, .7, .7)), (.56, (.05, .18, 1), 115, (0, 1, .1)), (1., (0, .1, 1), 14, (0, 1, -.1))])
    q['handR'] = mixed(t, [(P_((-.05, .02, .24), th=UP, el=(.25, -1, .5)), lambda t: wc), (P_((.02, -.10, .26), th=UP, el=(.5, -1, 0)), lambda t: wt)], HIGH)
    q['handL'] = [(HIGH, 1.)]
    return q
fight('forge-muay-thai-sparring', 'Muay Thai Sparring', KICK, 4.4, checkteep, rest=(HIGH, HIGH))
