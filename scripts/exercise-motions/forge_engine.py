"""Forge: road cycling, sculling, double-unders, skating, carioca, battle rope circles and slams, prowler sprint and sledgehammer swings.

The body stays in place; where an exercise travels, marks on the floor go by under it.
"""
import numpy as np
from lib import *
from gear import FRAME, STEEL, RUBBER, STRAP, BLUE
from sets import forge_props
from sets.forge_props import road_bike, bike_keys, BIKE_BASE, BIKE_KW, scull, sledgehammer, tyre, saved

TAU = 2 * np.pi
s_ = lambda x: float(np.sin(TAU * x))
c_ = lambda x: float(np.cos(TAU * x))
mix = lambda a, b, t: a + (b - a) * t
soft = lambda t: t * t * (3 - 2 * t)
clip01 = lambda t: float(min(1., max(0., t)))

def track(p, pts):
    """Smooth value through (phase, value) points round the cycle."""
    p = p % 1; n = len(pts); T = [t for t, _ in pts]; j = max([q for q in range(n) if T[q] <= p + 1e-9] or [-1]); a = pts[j]; b = pts[(j + 1) % n]
    ta = a[0] - (1 if j == -1 else 0); tb = b[0] + (1 if j == n - 1 else 0); return mix(a[1], b[1], soft((p - ta) / (tb - ta)))

def both(l, r): return {**{k + 'L': v for k, v in l.items()}, **{k + 'R': v for k, v in r.items()}}

def ground(g, along, dist, side=.62, reach=1.1, marks=2, y=-.004):
    """Thin stripes on the floor that move `dist` (m, signed) per loop along x or z. A stripe comes in and leaves whole, within one stored frame, and
    has no length while it jumps back, so the player hides it."""
    step = abs(dist) / marks; n = max(1, g.n - 1); count = int(np.ceil(2 * (reach + abs(dist) / n + .02) / step)); L = count * step
    u = X if along == 'x' else Z; w = Z if along == 'x' else X; edge = .9 * abs(dist) / n
    for j in range(count):
        def end(i, s, j=j):
            q = (j * step + dist * i / n) % L - L / 2
            return u * q + w * s * side * clip01((reach - abs(q)) / edge) + V(0, y, 0)
        g.move(1, .018, .002, 0xB9BFC6, lambda i, f=end: f(i, -1), lambda i, f=end: f(i, 1))

# --- on the road. The shared bike's bottom bracket is taken LOW metres down: the saddle is fixed, so this gives the long leg of a road rider
LOW, BALL = .08, .045      # BALL: the foot sits this much further back on the pedal, so that the ball is over its axle
def low_key(p):
    k = bike_keys(p); return {**k, 'fyL': k['fyL'] - LOW, 'fyR': k['fyR'] - LOW, 'fzL': k['fzL'] - BALL, 'fzR': k['fzR'] - BALL}
def low_bike(g):
    old, sole = forge_props.BOTTOM, g.sole; forge_props.BOTTOM = old - V(0, LOW, 0); g.sole = lambda k, i, up=0., fwd=0.: sole(k, i, up, fwd + BALL)
    try: road_bike()(g)
    finally: forge_props.BOTTOM, g.sole = old, sole
ex('Cycling', 'q g.8 h.6 ca.8 hf.4', [low_key(j / 16) for j in range(16)], .70, None, BIKE_BASE, gear=low_bike, id='forge-cycling', **BIKE_KW)

# --- on the water: legs, trunk, arms on the drive; arms, trunk, legs back. The arms stay long from the hands-away, through the catch and the leg drive
ROW_S, HY, REACH = 2.62, .385, .615      # loop, height of the hips, shoulder to fist with a straight arm
PIVOT = V(.78, .55, .55); BLADE = 1.29      # of the shared scull: the rowlock, and how far out the middle of a blade is from it
def ramp(t, a, b, k=1.):
    """0 before a, 1 after b, one smooth rise between (k skews it)."""
    return (1 - np.cos(np.pi * clip01((t - a) / (b - a)) ** k)) / 2
def row_key(t):
    # one curve each, overlapping, so that seat and hands stop only at the finish and the catch. Seconds and skews were fitted to that
    z = .42 - .64 * ramp(t, 0, .62, .99) + .64 * ramp(t, 1.32, 2.45)
    lean = 26 - 46 * ramp(t, .43, .88, 1.12) + 46 * ramp(t, 1.05, 1.88)
    bent = ramp(t, .75, 1.08, 1.07) - ramp(t, 1.15, 1.58)
    wet = 1 - ramp(t, 1.08, 1.44) + ramp(t, 2.18, ROW_S)      # blades in the water, or clear of it
    blade = mix(.25, .07, wet)      # height of the middle of the blade
    a = np.radians(lean); sy = HY + .468 * np.cos(a) + .038 * np.sin(a); sz = z + .468 * np.sin(a) - .038 * np.cos(a); sx = .193
    hx = float(np.interp(t, [0, .68, 1.58, 2.45, ROW_S], [.22, .15, .15, .22, .22])); hy, hz = .75, sz + .5
    for _ in range(12):      # the height of the hands that puts the blades there, and the hands a straight arm away from the shoulder
        long_ = sz + np.sqrt(max(.01, REACH ** 2 - (hx - sx) ** 2 - (hy - sy) ** 2)); hz = mix(long_, -.06, bent)
        hy = mix(hy, PIVOT[1] + (PIVOT[1] - blade) * np.linalg.norm(PIVOT - V(hx, hy, hz)) / BLADE, .7)
    return dict(hip=(0, HY, z), lean=lean, h=(hx, float(hy), float(hz)), el=(mix(.30, .55, bent), mix(-1, -.35, bent), mix(-.10, -1, bent)))
def water(g):
    """The clip's own water: a flat oval just wide enough for both blades all through the stroke, in the blue of the exercise mats (reads on a light and
    on a dark card), not shiny."""
    a = np.linspace(0, TAU, 97)[:-1]; n = len(a); y, z0, rx, rz, e = .078, .2, 2.34, 1.74, 2 / 2.4
    rim = np.stack([rx * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** e, np.full(n, y), z0 + rz * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** e], 1)
    g.mesh.add(np.concatenate([[[0, y, z0]], rim]), np.tile(Y, (n + 1, 1)), np.array([[0, 1 + (k + 1) % n, 1 + k] for k in range(n)]), BLUE)
def sculling(g): scull(g, water=False); water(g)
ROW_K = 40
ex('Outdoor Rowing', 'ub la.9 q.9 g.8 h.6 bi.5 lb.5 co.4', [row_key(ROW_S * j / ROW_K) for j in range(ROW_K)], ROW_S, None,
   dict(fw=.060, fo=4, fz=.72, fy=.18, fp=-42, kn=(.12, .9, .4), th=(-1, .1, 0), nod=-4),
   flow=True, root='fix', arm='ik', hand='w', soft=True, far=.997, rig='grip', gear=sculling, fast=True, camera=(1, .42, .35), id='forge-rowing-outdoor')

# --- double-unders: one higher jump, the rope goes under the feet twice
DU_S, AIR_S, HIGH = .64, .40, .20
PASS = (.09, .31)      # seconds at which the rope is under the feet
def rope_angle(t):
    """Turn of the rope in degrees at the time t: fast through the flight, slower while the feet are down."""
    a, b = PASS; v0, v1 = 360 / (b - a), 360 / (DU_S - (b - a))
    def herm(s, w, y0, y1): h = s / w; m = (v0 + v1) / 2; return (2 * h ** 3 - 3 * h * h + 1) * y0 + (h ** 3 - 2 * h * h + h) * w * m + (-2 * h ** 3 + 3 * h * h) * y1 + (h ** 3 - h * h) * w * m
    q = (t - a) % DU_S
    return herm(q, b - a, 0, 360) if q < b - a else herm(q - (b - a), DU_S - (b - a), 360, 720)

def du_rope(g):
    """One stiff bow that turns about the line between the handles, as the library of Forge's own rope does, twice per jump."""
    n = g.n - 1; tips = {}
    for k, s in (('L', -1), ('R', 1)):
        out = lambda i, k=k, s=s: g.across(k, i) * (s * np.sign(g.across(k, i)[0])); tips[k] = lambda i, k=k, out=out: g.grip(k, i) + out(i) * .095
        g.rod(lambda i, k=k, out=out: g.grip(k, i) - out(i) * .050, tips[k], .013, 0xC2553F)
    axle = lambda i: (tips['L'](i) + tips['R'](i)) / 2; half = (tips['R'](0) - tips['L'](0))[0] / 2
    R = np.mean([axle(int(round(t / DU_S * n)))[1] for t in PASS]) - .012
    def bow(m):
        a = np.linspace(0, np.pi, 90); c = np.stack([half * np.sign(np.cos(a)) * abs(np.cos(a)) ** (2 / 3), -R * np.sin(a) ** (2 / 3), 0 * a], 1); t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; u = np.cross(t, Z); q = np.linspace(0, TAU, 9)
        N = np.cos(q)[None, :, None] * u[:, None] + np.sin(q)[None, :, None] * Z; i = np.array([x * 9 + y for x in range(len(c) - 1) for y in range(8)]); m.add((c[:, None] + .0045 * N).reshape(-1, 3), N.reshape(-1, 3), np.concatenate([np.stack([i, i + 1, i + 9], 1), np.stack([i + 1, i + 10, i + 9], 1)]), 0x6B737C)
    def at(i): a = np.radians(rope_angle(DU_S * i / n)); c, s = np.cos(a), np.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]]), axle(i)
    g.carry(saved(bow), at)

def du_key(t):
    """The body at the time t (s): flight first, then a short contact on the balls of the feet."""
    wrist = TAU * (rope_angle(t) / 360 + .08); hand = (.150, -.475 - .018 * np.cos(wrist), .085 - .018 * np.sin(wrist))
    if t <= AIR_S:
        u = t / AIR_S; y = 4 * HIGH * u * (1 - u); w = np.sin(np.pi * u)
        m = dict(fy=y + .012 * w, fp=28 + 6 * w, drop=-y / 1.82 - .045, lean=1)
    else:
        u = (t - AIR_S) / (DU_S - AIR_S)
        m = dict(fy=0, fp=track(u, [(0, 28), (.45, 5), (.6, 8)]), drop=track(u, [(0, -.045), (.45, .024), (.6, .018)]), lean=track(u, [(0, 1), (.5, 3)]))
    return {**m, 'h': hand, 'fz': .085 * float(np.sin(np.radians(m['fp'])))}
DU_T = [0, .05, .10, .15, .20, .25, .30, .35, .40, .45, .50, .55, .59]
ex('Double-Unders', 'ca fd.6 fa.6 q.5 co.4', [du_key(t) for t in DU_T], DU_S, [t / DU_S for t in DU_T],
   dict(fw=.045, fo=6, kn=(.2, 0, 1), th=(1, 0, .30), el=(.15, -.2, -1), hip=(0, 0, .035)),
   flow=True, arm='ik', rig='grip', root='high', fast=True, gear=du_rope, camera=(.75, .16, 1), id='forge-double-unders')

# --- skating in a low crouch, without skates: push out to the side and back, bring the foot in under the body, arms across
SK_S, SK_N, SK_V = 2.0, 32, 1.3      # loop, keys, speed of the ground (m/s)
def sk_foot(p):
    """One foot over the cycle: set down under the hip (0), glide, push out to the side and back (to .66), come back low."""
    z = track(p, [(0, .05), (.45, -.02), (.66, -.19), (.82, -.15)])      # the skate rolls: it barely moves under the body while it stands
    w = track(p, [(0, .040), (.45, .055), (.66, .330), (.84, .040)])
    y = .11 * np.sin(np.pi * clip01((p % 1 - .66) / .34)) ** 1.2
    return dict(fz=z, fw=w, fy=float(y), fo=track(p, [(0, 4), (.40, 10), (.66, 34), (.84, 6)]), fp=track(p, [(0, 0), (.58, 0), (.68, 26), (.86, 10)]))
def skate(p):
    r, l = sk_foot(p), sk_foot(p + .5)
    sway = .130 * track(p, [(0, .25), (.22, 1), (.50, -.25), (.72, -1)])      # over the foot that glides, away from the one that pushes
    swing = c_(p - .62)      # +1: the right of the picture pushes, so the arm of the other side comes forward and across
    arm = lambda s: dict(u=(mix(.34, -.20, (1 + s) / 2), mix(-.60, -.82, (1 + s) / 2), mix(-.75, .55, (1 + s) / 2)), eb=mix(16, 52, (1 + s) / 2))
    return {**both(l, r), 'uL': arm(swing)['u'], 'ebL': arm(swing)['eb'], 'uR': arm(-swing)['u'], 'ebR': arm(-swing)['eb'],
            'hip': (sway, 0, -.09), 'drop': .150 + .012 * c_(2 * p - .2), 'lean': 42, 'nod': -26, 'twist': 9 * swing, 'pturn': -4 * swing, 'pside': 20 * sway}
ex('Skating', 'q g.9 ad.8 ab.8 h.6 ca.5', [skate(j / SK_N) for j in range(SK_N)], SK_S, None,
   dict(kn=(.12, 0, 1), el=(.4, -.3, -1), tw=80), flow=True, root='high', rig='palm', fast=True,
   gear=lambda g: ground(g, 'z', -SK_V * SK_S * g.S, side=.45, reach=.95, marks=3), camera=(.6, .28, 1), id='forge-kinetic-skating')

# --- carioca: moving to the side, the trailing leg (right of the picture) crosses in front with a high knee, then behind
CA_S, CA_N, TRAVEL = 1.6, 40, 1.0
def stepping(p, start, a, b, centre):
    """One foot that lands twice in a cycle: swings in (start, start + .22), stands .28, with the floor moving under it.
    Returns how far it is in its swing (0..1, or -1 on the floor), its sideways place and which of its two steps it is."""
    q = (p - start) % 1; j = 0 if q < .5 else 1; q %= .5; e = TRAVEL * .14
    if q < .22: u = q / .22; return u, centre + mix(e, -e, soft(clip01((u - .3) / .7))), j      # first past the other leg, then across
    return -1, centre - e + TRAVEL * (q - .22), j
def carioca(p):
    u, x, j = stepping(p, 0., 0, 0, .02)      # trailing foot: in front (step 0), behind (step 1)
    v, xl, jl = stepping(p, .25, 0, 0, -.07)
    ahead, back = .25, -.24
    z0, z1 = (back, ahead) if j == 0 else (ahead, back)
    if u < 0: z, y, fp = z1, 0., 0.
    else:
        z = mix(z0, z1, soft(clip01(u / .55)))
        y = (.40 if j == 0 else .13) * np.sin(np.pi * u) ** 1.1
        fp = (10 if j == 0 else 30) * np.sin(np.pi * u) + 6
    if v < 0: yl, fl = 0., 0.
    else: yl, fl = .09 * np.sin(np.pi * v), 16 * np.sin(np.pi * v)
    zl = track(p, [(.25, -.07), (.47, .07), (.75, .07), (.97, -.07)])      # behind when the other foot crosses in front, and the reverse; it moves only in the air
    hips = -32 * c_(p - .16)      # the right hip goes forward to cross in front, back to cross behind
    up = float(np.sin(np.pi * u)) if u >= 0 and j == 0 else 0.
    arm = (.62, -.62 + .30 * up, .42)
    return {'fzR': z, 'fyR': float(y), 'fpR': float(fp), 'fwR': x / 1.82, 'fzL': zl, 'fyL': float(yl), 'fpL': float(fl), 'fwL': -xl / 1.82,
            'hip': (track(p, [(.11, .0), (.36, -.05), (.61, .0), (.86, -.05)]), 0, 0), 'pturn': hips, 'twist': -hips * .9, 'look': -hips * .1,
            'drop': .055 - .015 * up + .010 * c_(4 * p), 'lean': 9, 'uL': arm, 'uR': arm, 'eb': 78 + 14 * up}
ex('Carioca Quick Step', 'ad ab.8 co.7 g.7 q.6 h.6 ca.6', [carioca(j / CA_N) for j in range(CA_N)], CA_S, None,
   dict(kn=(.06, .1, 1), fo=2, el=(.6, -.6, -.5), tw=80), flow=True, root='high', rig='palm', fast=True,
   gear=lambda g: ground(g, 'x', TRAVEL, side=.35, reach=.9, marks=1), camera=(.25, .24, 1), id='forge-kinetic-carioca-quick-step')

# --- battle ropes: whatever the hands do runs down the ropes to the anchor, later and smaller
def ropes(shape):
    """Two ropes from the fists to a post. shape(path) takes the way of one fist (one row per frame) and gives point(i, u, grip, anchor), u from 0 at the
    fist to 1 at the post."""
    def g_(g):
        N, Z_end = 32, 3.0; per = max(1, g.n - 1); g.box([0, .06, Z_end], [.30, .12, .12], FRAME)
        for s, k in ((-1, 'L'), (1, 'R')):
            point = shape(np.array([g.grip(k, i) for i in range(per)])); end = V(s * .07, .05, Z_end - .06)
            def pt(i, j, point=point, end=end, k=k): return point(i, j / N, g.grip(k, i), end) if j else g.grip(k, i)
            for j in range(N): g.move(0, .036, .036, 0x2B2F36, lambda i, j=j, p=pt: p(i, j), lambda i, j=j, p=pt: p(i, j + 1))
            for j in range(1, N): g.move(2, .036, .036, 0x2B2F36, lambda i, j=j, p=pt: p(i, j) - V(0, .018, 0), lambda i, j=j, p=pt: p(i, j) + V(0, .018, 0))
    return g_
def spiral(sec, lag):
    """Round waves of circling hands: the circle of the fist (its first harmonic, so without corners), later and smaller towards the post."""
    def shape(path):
        per = len(path); mean = path.mean(0); a = TAU * np.arange(per) / per; C, S = 2 / per * np.cos(a) @ path, 2 / per * np.sin(a) @ path
        at = lambda t: C * np.cos(TAU * t / per) + S * np.sin(TAU * t / per)
        def point(i, u, grip, end):
            base = mean + (end - mean) * u; base[1] = mix(mean[1], .05, 1 - (1 - u) ** 2.2); keep = (.8 + .7 * soft(min(1., 3 * u))) * (1 - u) ** .9
            wave = at(i - u * lag / sec * per) * keep
            wave[1] *= min(1., (base[1] - .022) / max(1e-6, np.hypot(C[1], S[1]) * keep))      # the floor flattens nothing: the wave gets lower there
            return base + wave + (grip - mean - .8 * at(i)) * (1 - u) ** 6      # ends in the fist
        return point
    return shape
def slam(sec, lag, high):
    """The rope hangs from the fists in a soft curve and lies on the floor from half way; what was lifted `lag` seconds ago is still up further along,
    so the slam sends one wave to the post."""
    def shape(path):
        per = len(path); low, top = path[:, 1].min(), path[:, 1].max()
        def up(t):
            a = int(np.floor(t)); f = t - np.floor(t); p0, p1, p2, p3 = (path[(a + d) % per, 1] for d in (-1, 0, 1, 2))      # a smooth curve through the frames
            return (p1 + .5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0))) - low) / (top - low)
        def point(i, u, grip, end):
            q = grip + (end - grip) * u; q[1] = .024 + (grip[1] - .024) * max(0., 1 - u / .46) ** 1.7
            rise = max(0., up(i - u * lag / sec * per) - up(i)); window = soft(min(1., u / .4)) * (1 - u) ** .5
            q[1] += high * rise * rise / (rise + .12) * window
            return q
        return point
    return shape
ROPE_BASE = dict(fw=.13, fo=16, kn=(.3, 0, 1), th=(-.45, .35, 1), el=(.6, -1, -.3), nod=-10)
def circles(p):
    """Both hands draw circles at once, up the middle and down outside."""
    a = TAU * p; h = (.055 - .125 * np.cos(a), -.34 + .19 * np.sin(a), .39)
    return {**both(dict(h=h), dict(h=h)), 'drop': .095 + .008 * c_(p - .2), 'lean': 27, 'hip': (0, 0, -.03)}
CI_S = .9
ex('Battle Rope Circles', 'fd co.8 sd.7 tr.5 fa.8 ub.5 q.4', [circles(j / 16) for j in range(16)], CI_S, None, ROPE_BASE,
   flow=True, root='bal', arm='ik', rig='grip', fast=True, gear=ropes(spiral(CI_S, .95)), camera=(1, .3, .5), id='forge-battle-rope-circles')
def slam_keys():
    """Up to full height with the hands at head height, then down hard into a half squat."""
    k = lambda h, lean, drop, fp=0, up=.45, fwd=1, el=(.6, -1, -.3): dict(h=h, th=(-.45, up, fwd), el=el, lean=lean, drop=drop, hip=(0, 0, -.02 - lean * .002), fp=fp, nod=-10 - lean * .2)
    low = k((-.01, -.50, .30), 36, .175); top = k((-.02, .30, .33), -3, -.002, 6, 1, .35)
    return [(0, low), (.16, k((-.01, -.48, .31), 34, .170)), (.42, k((.0, -.20, .46), 18, .07, 0, 1.0)), (.68, top), (.80, k((-.02, .31, .31), -4, -.004, 8, 1, .30)), (.93, k((.0, .02, .50), 10, .03, 0, 1.0))], 1.10
SL, SL_S = slam_keys()
ex('Battle Rope Slams', 'fd co.9 la.8 sd.5 tr.5 fa.7 q.5 g.5', [k for _, k in SL], SL_S, [t / SL_S for t, _ in SL], {**ROPE_BASE, 'fw': .10, 'fo': 14},
   flow=True, root='bal', arm='ik', rig='grip', fast=True, gear=ropes(slam(SL_S, .55, 1.05)), camera=(1, .25, .45), id='forge-battle-rope-slams')

# --- prowler: low and long behind the sled, short quick steps
PR_S, PR_B, PR_D, PR_L = .72, .73, .42, .0
PR_V = (PR_L + PR_B) / (PR_D * PR_S)      # speed of the ground
def pr_foot(q):
    q = q % 1; L, B = PR_L, PR_B
    if q < PR_D:
        s = q / PR_D; return dict(fz=mix(L, -B, s), fy=0., fp=track(q, [(0, 20), (PR_D * .4, 14), (PR_D, 52)]))
    s = (q - PR_D) / (1 - PR_D)
    return dict(fz=mix(-B, L, soft(s)) - .02 * np.sin(np.pi * s), fy=float(.16 * np.sin(np.pi * s ** .85) ** 1.3), fp=mix(52, 20, soft(s)) + 14 * np.sin(np.pi * s))
def prowler(p):
    return {**both(pr_foot(p + .5), pr_foot(p)), 'hip': (0, 0, -.08), 'drop': .085 + .010 * c_(2 * p - .1), 'lean': 55, 'pside': 2 * s_(p), 'nod': -26}
def sled(g):
    S = g.S; z0 = .86 * S
    for s in (-1, 1):
        g.box([s * .27, .04, z0 + .30], [.06, .06, 1.10], FRAME, .02); g.beam([s * .27, .06, z0], [s * .27, 1.06 * S, z0], .045); g.tube([s * .27, .40, z0], [s * .27, 1.08 * S, z0], .017, STEEL)
    g.box([0, .08, z0 + .32], [.56, .03, .60], FRAME); g.tube([0, .09, z0 + .34], [0, .50, z0 + .34], .024, STEEL)
    for j, c in enumerate((RUBBER, 0x35414D, RUBBER)): g.fix(0, .45, .45, c, [0, .10 + .06 * j, z0 + .34], [0, .15 + .06 * j, z0 + .34])
    ground(g, 'z', -PR_V * PR_S * S, side=.40, reach=1.1, marks=2)
ex('Prowler Sprint', 'h q g.9 ca.8 ch.5 sd.5 co.5', [prowler(j / 24) for j in range(24)], PR_S, None,
   dict(fw=.055, fo=4, kn=(.12, .2, 1), h=(.265, .93, .87), th=(0, 1, 0), el=(.5, -1, -.2)),
   flow=True, root='high', arm='ik', hand='w', soft=True, rig='grip', fast=True, gear=sled, camera=(1, .20, .45), id='forge-kinetic-prowler-sprint')

# --- sledgehammer on a tyre, right-handed: the left hand stays at the end of the handle, the right one slides up to lift and down to strike.
# The picture's left side (suffix L, negative x) is the right side of the body.
def swing_keys():
    def k(low, pitch_, gap, yaw_=0., lean=0., drop=0., hipz=0., twist=0., nod=0., el=(.6, -1, -.2)):
        """low: the lower hand (m). pitch_: the handle from forward (0) over up (90) to back (180). gap: hands apart."""
        a, b = np.radians(pitch_), np.radians(yaw_); d = V(np.sin(b) * np.cos(a), np.sin(a), np.cos(b) * np.cos(a)); d = unit(d); B = V(*low); T = B + d * gap
        return dict(hwR=tuple(B), hwL=tuple(T), ftR=tuple(d), ftL=tuple(d), lean=lean, drop=drop, hip=(0, 0, hipz), twist=twist, nod=nod, el=el)
    hit = k((.03, .74, .16), -19, .14, lean=42, drop=.125, hipz=-.14, nod=-20)
    return [(0, hit),
            (.10, k((.03, .77, .16), -10, .14, lean=39, drop=.110, hipz=-.13, nod=-18)),
            (.24, k((.03, .75, .16), -18, .15, lean=41, drop=.120, hipz=-.14, nod=-20)),
            (.50, k((.00, .92, .17), -6, .26, yaw_=-22, lean=24, drop=.070, hipz=-.08, twist=-10, nod=-10)),
            (.78, k((-.06, 1.20, .28), 62, .42, yaw_=-30, lean=6, drop=.030, hipz=-.03, twist=-18)),
            (1.04, k((-.15, 1.44, .20), 128, .46, yaw_=-12, lean=-4, drop=.025, twist=-20, el=(.9, -.4, .3))),
            (1.20, k((-.17, 1.48, .17), 146, .46, yaw_=-12, lean=-6, drop=.030, twist=-22, el=(.9, -.4, .3))),
            (1.40, k((-.13, 1.55, .27), 92, .36, yaw_=-8, lean=2, drop=.035, twist=-10, el=(.8, -.5, .2))),
            (1.52, k((.00, 1.20, .38), 30, .20, lean=22, drop=.070, hipz=-.07, nod=-12))], 1.64
SW, SW_S = swing_keys()
def on_handle(k, sw, p): return V(*p['hw' + k]) * p['S'], unit(V(*p['ft' + k]))
def hammer(g):
    def held(i):
        a, b = g.grip('R', i), g.grip('L', i); d = unit(b - a); return a + d * .45, d, unit(np.cross(X, d))
    sledgehammer(g, held); tyre(g, 0, 1.26, R=.56, r=.27)
ex('Sledgehammer Swings', 'co la.8 ob.8 ub.6 sd.6 fa.7 ca.3', [k for _, k in SW], SW_S, [t / SW_S for t, _ in SW],
   dict(fzR=.22, fzL=-.20, fw=.085, foR=4, foL=26, fpL=0, kn=(.2, 0, 1)),
   flow=True, root='high', arm='on', hold=on_handle, rig='grip', fast=True, stiff=True, gear=hammer, camera=(1, .20, .30), id='forge-kinetic-sledgehammer-swings')
