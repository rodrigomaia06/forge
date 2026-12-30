"""Forge: jumps in place, split jumps, a kneeling jump squat with a bar and a vertical dumbbell swing."""
from lib import *
import numpy as np
from body import MASS
from sets.n_power import seq, jump, fly, box_, BX, top, LO_, MID_, LN, SD, JK

def go(i, name, m, steps, sec, base={}, **kw): jump(name, steps, sec, m, base, id='forge-' + i, **kw)
def by_hand(i, name, m, steps, sec, base, **kw): seq(name, m, steps, sec, base, id='forge-' + i, **kw)

# --- two feet, up and down
def shorter(a, b, f, sec, steps):
    """The flight from share a to share b in f of its time; the rest keeps its pace."""
    at = lambda t: t - (min(t, b) - a) * (1 - f) if t > a else t; end = at(1.); return [(at(t) / end, k) for t, k in steps], sec * end
go('kinetic-rocket-jump', 'Rocket Jump', 'q ca.6 h.5', *shorter(.42, .70, .89, 3.0, [
    (0, SD), (.10, SD), (.30, dict(drop=.175, lean=34, u=(.22, -.85, -.45), eb=18, nod=-10)), (.42, dict(drop=-.016, lean=5, fp=30, u=(.20, -.35, 1), eb=14)),
    (.49, fly(.27, fp=36, u=(.20, .80, .55), eb=8, lean=-1)), (.56, fly(.38, fp=38, u=(.17, 1, .06), eb=4, lean=-2, nod=-10)), (.63, fly(.27, fp=30, u=(.20, 1, .20), eb=8)),
    (.70, {**LN, 'drop': .05, 'lean': 10, 'fp': 12, 'u': (.30, .35, 1)}), (.79, {**LN, 'drop': .13, 'lean': 30, 'u': (.24, -.6, .75)}), (.93, SD)]))

def star(h, **k): return dict(drop=-h / 1.82 - .012, fy=h + .05, fw=.215, fo=14, fp=34, lean=0, u=(.82, .68, .04), eb=4, tw=90, **k)
go('kinetic-star-jump', 'Star Jump', 'q ca.6 g.7 h.5 sd.6', *shorter(.42, .667, .91, 3.0, [
    (0, SD), (.10, SD), (.30, dict(drop=.160, lean=32, u=(.16, -.95, -.25), eb=40, nod=-8)), (.42, dict(drop=-.016, lean=5, fp=30, u=(.55, -.75, .35), eb=14)),
    (.483, {**star(.22), 'fw': .165, 'u': (1, .10, .10)}), (.545, star(.32)), (.607, {**star(.22), 'fw': .165, 'u': (1, .10, .10)}),
    (.667, dict(drop=.055, lean=12, fp=12, u=(.45, -.85, .25), eb=20)), (.76, dict(drop=.130, lean=28, u=(.22, -.9, .25), eb=40)), (.92, SD)]), camera=(.3, .14, 1))

# --- from a lunge
LUNGE = dict(fzR=.30, fzL=-.36, fpR=0, fpL=48, fyR=0, fyL=0, knL=(.05, -.3, 1), knR=(.10, 0, 1), drop=.232, lean=7, uL=(.20, -.95, .30), uR=(.20, -.90, -.40), eb=45)
OTHER = mirror(LUNGE)
SPLITB = dict(fw=.068, fo=5, hip=(0, 0, 0), el=(.35, 0, -1), tw=86)
SW_ = dict(fz=.0, knL=(.05, -.1, 1), knR=(.08, 0, 1))
def up(h, **k): return {**SW_, 'fyR': h, 'fyL': h, 'fpR': 34, 'fpL': 34, 'drop': -h / 1.82 - .045, 'lean': 1, 'u': (.22, .80, .75), 'eb': 16, **k}
RISE = dict(fzR=.30, fzL=-.36, fpR=36, fpL=62, knL=(.05, -.3, 1), drop=.050, lean=4, u=(.20, -.45, .90), eb=30)
DOWN = dict(drop=.120, lean=6, u=(.22, -.60, .75), eb=36)

# --- jumps written in seconds: every flight is a parabola of the body's centre, and the ankles are placed in the room (m at 1.82)
G_, FPS_, LEG, TIP = 9.81, 30, .868, .175
def ankle(fp=0.):
    """Height of an ankle over a foot that stands on its toes, the heel fp degrees up, and how far behind the flat ankle's place it is."""
    c, s = np.cos(np.radians(fp)), np.sin(np.radians(fp)); back = TIP + .066; return .085 * c + back * s, TIP - back * c + .085 * s
ARM = dict(u=(.20, -1, .05), el=(.35, 0, -1), eb=24, h=(-.145, -.58, .17))
def P(hy=.945, hz=-.015, L=(-.135, 0), R=(.135, 0), hx=0., fpL=0, fpR=0, lean=2, nod=0, knL=(.14, 0, 1), knR=(.14, 0, 1), foL=8, foR=8, turn=0, yawL=0, yawR=0, **arm):
    """A pose. L, R: (x, z) of a foot, (x, z, height) of one above the floor, or {'w': the ankle itself}. hy None: as high as the legs reach."""
    return dict(hy=hy, hz=hz, hx=hx, L=L, R=R, fpL=fpL, fpR=fpR, lean=lean, nod=nod, knL=knL, knR=knR, foL=foL, foR=foR, turn=turn, yawL=yawL, yawR=yawR, **{**ARM, **arm})
def _ankle(p, k):
    f = p[k]
    if isinstance(f, dict): return np.array(f['w'], float)
    y, dz = ankle(p['fp' + k]); a = np.radians(p['yaw' + k]); return np.array((f[0] + np.sin(a) * dz, y + (f[2] if len(f) > 2 else 0), f[1] + np.cos(a) * dz))
def _joint(p, sd): return np.array((p['hx'] + sd * .092, p['hy'] or 0, p['hz']))
def _reach(p, legs='LR'):
    """Hip height at which the first leg is straight."""
    out = []
    for k in legs:
        d = _ankle(p, k) - _joint(p, -1 if k == 'L' else 1); out.append(_ankle(p, k)[1] + np.sqrt(max(.05, LEG ** 2 - d[0] ** 2 - d[2] ** 2)))
    return float(min(out))
def _com(q, rel, ik):
    """Height of the body's centre above the hips. rel: the two ankles seen from their hip joints."""
    c, s = np.cos(np.radians(q['lean'])), np.sin(np.radians(q['lean'])); sh = .475 * c
    if ik: grip = sh + q['h'][1]; elbow = (sh + grip) / 2
    else:
        u = unit(V(*q['u'])); el = V(*q['el']); el = unit(el - u * (el @ u)); e = np.radians(q['eb']); fore = np.cos(e) * u - np.sin(e) * el
        up = lambda v: v[1] * c - v[2] * s; elbow = sh + .30 * up(u); grip = elbow + .33 * up(fore)
    pts = [(MASS['trunk'], .31 * c), (MASS['head'], .69 * c), (2 * MASS['upper'], .56 * sh + .44 * elbow), (2 * MASS['fore'], .4 * elbow + .6 * grip)]
    for a in rel:
        d = np.linalg.norm(a); t = float(np.clip(d, .05, .872)); along = (.427 ** 2 - .446 ** 2 + t * t) / (2 * t); off = np.sqrt(max(0, .427 ** 2 - along ** 2)); n = a / max(d, 1e-9); side = unit(V(0, n[2], -n[1])); side = side if side[2] >= 0 else -side
        knee = n * along + side * off; pts += [(MASS['thigh'], .43 * knee[1]), (MASS['shin'], .57 * knee[1] + .43 * a[1]), (MASS['foot'], a[1] - .05)]
    return float(sum(m * y for m, y in pts) / sum(m for m, _ in pts))
def _curve(ts, vs, total, slopes={}):
    """Smooth periodic curve through (ts, vs) that does not overshoot."""
    ts, vs = list(ts), [float(v) for v in vs]; n = len(ts); T = [ts[-1] - total] + ts + [ts[0] + total, ts[1] + total]; Y = [vs[-1]] + vs + [vs[0], vs[1]]
    d = [(Y[j + 1] - Y[j]) / max(T[j + 1] - T[j], 1e-9) for j in range(len(T) - 1)]; m = [0.] * len(T)
    for j in range(1, len(T) - 1):
        a, b = d[j - 1], d[j]
        if a * b > 0: m[j] = 2 * a * b / (a + b)
        if (j - 1) % n in slopes: m[j] = slopes[(j - 1) % n]
    def f(t):
        t = t % total
        if t < ts[0]: t += total
        j = max(q for q in range(len(T) - 1) if T[q] <= t + 1e-9); h = T[j + 1] - T[j]; s = (t - T[j]) / h
        return float((2 * s ** 3 - 3 * s * s + 1) * Y[j] + (s ** 3 - 2 * s * s + s) * h * m[j] + (-2 * s ** 3 + 3 * s * s) * Y[j + 1] + (s ** 3 - s * s) * h * m[j + 1])
    return f
def _turning(ts, vs, total):
    """A heading that only goes on: eased from one value to the next, a full circle equals none."""
    T = list(ts) + [total]; Y = list(vs) + [vs[0] + 360 * round((vs[-1] - vs[0]) / 360)]
    def f(t):
        j = max(q for q in range(len(T) - 1) if T[q] <= t + 1e-9); s = min(1., (t - T[j]) / max(T[j + 1] - T[j], 1e-9)); return float(Y[j] + (Y[j + 1] - Y[j]) * s * s * (3 - 2 * s))
    return f
def air(rise, land, *mid):
    """A flight from the pose before it to the pose `land`: the centre rises `rise` m above the higher end. mid: (share of the time, arms, lean and ankles there).
    rL, rR: the ankle seen from its hip joint (out, up, forward)."""
    return ('air', rise, land, mid)
def motion(steps, close, ik=False, free=None):
    """steps: (seconds since the one before, pose) or air(...). The first pose is at 0; close: seconds from the last one back to it.
    free: (side, ankle from its hip joint) of a leg that is held up all the time. Returns (keys, seconds, flights as shares of the loop)."""
    legs = 'LR' if not free else 'LR'.replace(free[0], ''); knots, flights, t = [], [], 0.
    sd_ = dict(L=-1, R=1); rel = lambda p, k: _ankle(p, k) - _joint(p, sd_[k]) if not free or k != free[0] else np.array(free[1], float) * (sd_[k], 1, 1)
    for step in steps:
        if step[0] == 'air':
            _, rise, b, mid = step; t0, a = knots[-1]
            for p in (a, b):
                if p['hy'] is None: p['hy'] = _reach(p, legs)
            C0, C1 = [p['hy'] + _com(p, [rel(p, 'L'), rel(p, 'R')], ik) for p in (a, b)]; high = max(C0, C1) + rise
            frames = max(6, round((np.sqrt(2 * (high - C0) / G_) + np.sqrt(2 * (high - C1) / G_)) * FPS_)); T = frames / FPS_; t = t0 + T
            flights.append(dict(t0=t0, t1=t, T=T, C0=C0, v=(C1 - C0 + .5 * G_ * T * T) / T, a=a, b=b, mid=mid, i=len(knots) - 1)); knots.append((t, b))
        else: t = round((t + step[0]) * FPS_) / FPS_; knots.append((t, step[1]))
    n = round((knots[-1][0] + close) * FPS_); total = n / FPS_; ts = [k[0] for k in knots]; poses = [k[1] for k in knots]
    for p in poses:
        if p['hy'] is None: p['hy'] = _reach(p, legs)
    slopes = {}
    for f in flights: slopes[f['i']] = f['v']; slopes[f['i'] + 1] = f['v'] - G_ * f['T']
    S_ = {q: _curve(ts, [p[q] for p in poses], total, slopes if q == 'hy' else {}) for q in ('hy', 'hz', 'hx', 'fpL', 'fpR', 'foL', 'foR')}
    Y_ = {q: _turning(ts, [p[q] for p in poses], total) for q in ('turn', 'yawL', 'yawR')}
    room = {k: [_curve(ts, [_ankle(p, k)[j] for p in poses], total) for j in range(3)] for k in legs}
    pts = [(tt, p) for tt, p in knots]      # arms, lean and knees also run through the poses in the air
    for f in flights:
        for share, q in f['mid']: pts.append((f['t0'] + share * f['T'], {**f['a'], **q}))
    pts.sort(key=lambda a: a[0]); at = [a[0] for a in pts]
    for q in ('fpL', 'fpR'):      # the foot turns with the shin in the air
        more = [(f['t0'] + share * f['T'], m[q]) for f in flights for share, m in f['mid'] if q in m]; both = sorted([(tt, p[q]) for tt, p in knots] + more)
        if more: up_ = _curve([a for a, _ in both], [b for _, b in both], total); S_[q] = (lambda up_, on_: lambda t: up_(t) if any(f['t0'] < t < f['t1'] for f in flights) else on_(t))(up_, S_[q])      # on the floor as before
    A = {q: [_curve(at, [(unit(V(*p[q])) if q != 'h' else p[q])[j] for _, p in pts], total) for j in range(3)] for q in ('u', 'el', 'knL', 'knR', 'h')}
    E_ = {q: _curve(at, [p[q] for _, p in pts], total) for q in ('eb', 'lean', 'nod')}
    for q in ('uL', 'uR'):        # one arm each, where the poses give them
        if any(q in p for _, p in pts): A[q] = [_curve(at, [unit(V(*p.get(q, p['u'])))[j] for _, p in pts], total) for j in range(3)]
    keys = []
    for i in range(n):
        t = i / FPS_; p = {q: f(t) for q, f in S_.items()}; y = {q: f(t) for q, f in Y_.items()}
        vec = {q: tuple(f(t) for f in c) for q, c in A.items()}; sc = {q: f(t) for q, f in E_.items()}
        fl = next((f for f in flights if f['t0'] + 1e-6 < t < f['t1'] - 1e-6), None); ank = {}
        if fl:
            tau = t - fl['t0']; s = tau / fl['T']; rr = []
            for k in 'LR':
                path = [(0, rel(fl['a'], k))] + [(m[0], np.array(m[1]['r' + k]) * (sd_[k], 1, 1)) for m in fl['mid'] if 'r' + k in m[1]] + [(1, rel(fl['b'], k))]
                xs = [x for x, _ in path]; rr.append(np.array([_curve(xs + [2], [v[d] for _, v in path] + [path[0][1][d]], 3)(s) for d in range(3)]))
            p['hy'] = fl['C0'] + fl['v'] * tau - .5 * G_ * tau * tau - _com({**sc, **vec}, rr, ik); p['hz'] = fl['a']['hz'] + (fl['b']['hz'] - fl['a']['hz']) * s
            for k, r in zip('LR', rr): ank[k] = r + _joint(p, sd_[k])
        else:
            for k in legs: ank[k] = np.array([f(t) for f in room[k]])
            if free: k = free[0]; ank[k] = rel(None, k) + _joint(p, sd_[k])
        for k in 'LR': ank[k][1] = max(ank[k][1], ankle(p['fp' + k])[0])      # no toes under the floor
        hip = np.array((p['hx'], p['hy'], p['hz'])); back = yaw(-y['turn'])
        key = dict(hip=tuple(float(v) for v in hip), turn=y['turn'], fpL=p['fpL'], fpR=p['fpR'], **vec, **sc)
        for k in 'LR':
            d = back @ (ank[k] - hip); key['ft' + k] = (float(sd_[k] * d[0]), float(d[1]), float(d[2])); key['fo' + k] = p['fo' + k] + sd_[k] * (y['yaw' + k] - y['turn'])
        keys.append(key)
    return keys, total, [(f['t0'] / total, f['t1'] / total) for f in flights]
def leap(i, name, m, moved, base={}, **kw):
    keys, sec, _ = moved; ex(name, m, keys, sec, [j / len(keys) for j in range(len(keys))], {**base}, **{'flow': True, 'id': 'forge-' + i, 'root': 'fix', 'leg': 'ik', 'lf': 'w', 'fast': True, **kw})
ST = P()

SPLITB_IK = dict(tw=86)
# --- butt kicks
KICK = dict(knL=(.10, -1, .45), knR=(.10, -1, .45))
def heels(y, z, fp, **k): return dict(rL=(.02, y, z), rR=(.02, y, z), fpL=fp, fpR=fp, **KICK, **k)
DIP = P(hy=.80, hz=-.10, lean=28, nod=-8, u=(.32, -.85, -.45))
OFF = P(hy=None, hz=0, fpL=32, fpR=32, lean=5, u=(.2, -.6, .85))
DOWN_ = P(hy=None, hz=-.03, fpL=28, fpR=28, lean=8, u=(.24, -.2, 1))
SOFT = P(hy=.81, hz=-.11, lean=27, u=(.22, -.7, .72))
leap('kinetic-double-leg-butt-kick', 'Double Leg Butt Kick', 'q ab.4 ad.4 ca.6 g.7 h.8', motion([
    (0, ST), (.34, ST), (.45, DIP), (.24, OFF),
    air(.29, DOWN_, (.28, heels(-.52, -.24, 88, u=(.22, .15, 1), eb=36)), (.50, heels(-.07, -.19, 152, u=(.22, .55, 1), eb=40, lean=1)), (.74, heels(-.54, -.19, 80, u=(.22, .2, 1), eb=30))),
    (.26, SOFT), (.55, ST)], .25), dict(tw=86), camera=(.9, .24, 1))
ONE_ = dict(hx=.055, R=(.085, 0))
def one(**k): return P(**{**ONE_, 'hz': -.02, 'u': (.24, -1, .05), **k})
def heel(y, z, fp, **k): return dict(rR=(-.04, y, z), fpR=fp, knR=(.08, -1, .45), **k)
S1 = one()
leap('kinetic-single-leg-butt-kick', 'Single Leg Butt Kick', 'q ca.6 h.8', motion([
    (0, S1), (.34, S1), (.45, one(hy=.83, hz=-.09, lean=24, nod=-8, u=(.30, -.85, -.5))), (.24, one(hy=None, fpR=32, hz=-.005, lean=5, u=(.28, -.55, .85))),
    air(.22, one(hy=None, fpR=28, hz=-.04, lean=9, u=(.3, -.3, 1)), (.28, heel(-.55, -.22, 86, u=(.30, .15, 1), eb=36)), (.50, heel(-.09, -.19, 150, u=(.32, .5, 1), eb=40, lean=2)), (.74, heel(-.58, -.17, 76, u=(.30, .15, 1), eb=30))),
    (.26, one(hy=.83, hz=-.10, lean=25, u=(.30, -.7, .72))), (.55, S1)], .25, free=('L', (.083, -.575, .17))), dict(tw=86), camera=(.9, .24, 1))

# --- from a lunge
def lunge(front, long=False, **k):
    if long: k = {**dict(hy=.55, R=(.124, .40) if front == 'R' else (.124, -.59), L=(-.124, -.59) if front == 'R' else (-.124, .40)), 'fp' + ('L' if front == 'R' else 'R'): 55, **k}
    f, b = (dict(R=(.124, .30), L=(-.124, -.36), fpL=48, knL=(.05, -.3, 1), knR=(.10, 0, 1)) if front == 'R' else dict(L=(-.124, .30), R=(.124, -.36), fpR=48, knR=(.05, -.3, 1), knL=(.10, 0, 1))), k
    return P(**{**dict(hy=.533, hz=0, lean=7, foL=5, foR=5, u=(.20, -.95, .12), eb=45), **f, **b})
def off(front, long=False): r = 'L' if front == 'R' else 'R'; return lunge(front, long, hy=None, lean=4, u=(.20, -.55, .85), eb=30, **{'fp' + front: 34, 'fp' + r: 62})
def on(front, long=False): r = 'L' if front == 'R' else 'R'; return lunge(front, long, hy=.80 if long else .84, lean=6, u=(.22, -.45, .9), eb=30, **{'fp' + front: 12, 'fp' + r: 56})
UP2 = dict(u=(.22, .80, .70), eb=18, lean=1)
def legs2(l, r, **k): return dict(rL=(-.01, l[0], l[1]), rR=(-.01, r[0], r[1]), knL=(.06, -.1, 1), knR=(.08, 0, 1), **k)
A_, B_ = lunge('R'), lunge('L')
leap('kinetic-split-jump', 'Split Jump', 'q ca.6 g.8 h.5', motion([
    (0, A_), (.45, A_), (.36, off('R')),
    air(.36, on('R'), (.28, legs2((-.83, -.07), (-.83, .07), u=(.22, .1, 1), eb=22)), (.50, legs2((-.86, -.02), (-.86, .02), **UP2)), (.72, legs2((-.83, -.09), (-.83, .09), u=(.22, .1, 1), eb=22))),
    (.36, A_), (.55, A_)], .30), SPLITB_IK, camera=(1, .16, .45))
# split squat jumps: the long stance of the lunge itself, a low jump, legs change under the body, arms opposite to the legs, no stop
FWD, AFT = (.17, -.70, .70), (.20, -.85, -.48)
def arms(front): return dict(uL=FWD, uR=AFT) if front == 'R' else dict(uL=AFT, uR=FWD)
def split(front, hy=.55, fp=(0, 55), **k):
    f, r = (.124, .40), (.124, -.59); b = 'L' if front == 'R' else 'R'
    return P(**{**{front: (f[0] if front == 'R' else -f[0], f[1]), b: (r[0] if b == 'R' else -r[0], r[1]), 'fp' + front: fp[0], 'fp' + b: fp[1], 'kn' + front: (.10, 0, 1), 'kn' + b: (.05, -.3, 1)},
                'hy': hy, 'hz': -.01, 'lean': 4, 'foL': 5, 'foR': 5, 'u': (.19, -1, .14), 'eb': 85, **arms(front), **k})
def change(front, land):      # in the air: the front leg goes back stretched behind, the rear one comes through with the knee folded
    back = 'L' if front == 'R' else 'R'; mids = []
    for share, was, comes in ((.25, (-.72, .26), (-.68, -.30)), (.50, (-.70, -.04), (-.56, -.03)), (.75, (-.64, -.30), (-.68, .26))):
        r = {'r' + front: (-.02, *was), 'r' + back: (-.02, *comes), 'kn' + front: (.07, -.2, 1), 'kn' + back: (.07, -.1, 1)}
        mids.append((share, r))
    mids[1][1].update(uL=(.19, -1, .10), uR=(.19, -1, .10))
    return air(.13, land, *mids)
SA, SB = split('R'), split('L')
def lift(f): return split(f, None, (34, 62), hz=0)
def land(f): return split(f, .80, (12, 56))
leap('kinetic-split-squats', 'Split Squats', 'h ca.6 g.9 q.9', motion([
    (0, SA), (.10, SA), (.34, lift('R')), change('R', land('L')), (.32, SB), (.10, SB), (.34, lift('L')), change('L', land('R'))], .32), SPLITB_IK, camera=(1, .16, .45))

def swap(front):     # the front leg goes back under the body, the rear one comes forward with the knee bent
    fwd, bwd = ((-.80, -.22), (-.82, .22)), None
    a = legs2((-.76, -.36), (-.79, .34), u=(.22, .1, 1), eb=22); m = legs2((-.68, -.02), (-.85, .02), **UP2); c = legs2((-.76, .34), (-.79, -.36), u=(.22, .1, 1), eb=22)
    if front == 'L': a, m, c = [{**q, 'rL': q['rR'], 'rR': q['rL']} for q in (a, m, c)]
    return (.25, a), (.50, m), (.75, c)
C_, D_ = lunge('R', True), lunge('L', True)
leap('kinetic-scissors-jump', 'Scissors Jump', 'q g.8 h.6', motion([
    (0, C_), (.30, C_), (.36, off('R', True)), air(.42, on('L', True), *swap('R')), (.36, D_), (.75, D_), (.36, off('L', True)), air(.42, on('R', True), *swap('L')), (.36, C_)], .45), SPLITB_IK, camera=(1, .16, .45))

# --- hops forward with the hands behind the head: the body stays, the ground moves back during every flight
D, GAP = .80, .40
FEET = dict(L=(-.19, 0), R=(.19, 0), foL=18, foR=18, knL=(.45, 0, 1), knR=(.45, 0, 1), u=(.7, .6, .3), eb=140, el=(1, -.25, .50))
SQ = P(hy=.53, hz=-.13, lean=30, nod=-18, **FEET); ROCK = P(hy=.56, hz=-.02, lean=34, nod=-18, **FEET)
GO = P(hy=None, hz=.17, fpL=40, fpR=40, lean=20, nod=-12, **FEET); COME = P(hy=.83, hz=-.15, fpL=14, fpR=14, lean=22, nod=-10, **FEET)
TUCKF = dict(rL=(.10, -.62, .03), rR=(.10, -.62, .03), lean=18, knL=(.25, .2, 1), knR=(.25, .2, 1))
hop = [(.42, SQ), (.40, ROCK), (.36, GO), air(.16, COME, (.5, TUCKF)), (.28, SQ)]
moved = motion([(0, SQ)] + hop + hop, .10)
def ground(g):
    n = g.n - 1
    def gone(t): return D * sum(float(np.clip((t - a) / (b - a), 0, 1)) for a, b in moved[2])
    for j in range(6):
        def at(i, s, j=j):
            z = (j * GAP - gone(i / n) + 1.2) % (6 * GAP) - 1.2; w = .30 * float(np.clip((1.05 - abs(z)) / .10, 0, 1)); return V(s * w, .002, z)
        g.move(1, .004, .012, 0xB7BEC5, lambda i, at=at: at(i, -1), lambda i, at=at: at(i, 1))
leap('kinetic-frog-hops', 'Frog Hops', 'q ca.6 g.8 h.5', moved, {**HEAD, 'tw': 86}, gear=ground, camera=(1, .18, .45))

# --- onto the box, straight off its far side, and a walk round it back to the start
TOPF = dict(L=(-.135, .68, BX), R=(.135, .68, BX))
FAR = 1.50
END = dict(L=(-.135, FAR), R=(.135, FAR))
def walk(path, heads, steps, sec):
    """Footfalls along a path: path, heads = points (share, value). Returns the poses of the walk, the last one in the start place."""
    ts = [a for a, _ in path]; xz = [_curve(ts + [1.5], [q[j] for _, q in path] + [path[0][1][j]], 2) for j in (0, 1)]; head = lambda s: float(np.interp(s, [a for a, _ in heads], [b for _, b in heads]))
    def place(s, sd):
        h = np.radians(head(s)); return (xz[0](s) + sd * .11 * np.cos(h), xz[1](s) - sd * .11 * np.sin(h))
    feet = dict(L=(-.135, FAR), R=(.135, FAR)); yaws = dict(L=0, R=0); hips = (0., FAR - .015); out = []
    for i in range(steps):
        k = 'RL'[i % 2]; sd = 1 if k == 'R' else -1; s = min(1., (i + 1) / (steps - 1))
        to = (sd * .135, 0.) if i >= steps - 2 else place(s, sd); a1 = 360 if i >= steps - 2 else head(s); o = 'L' if k == 'R' else 'R'
        for half in (.5, 1.):
            f = dict(feet); y = dict(yaws)
            mx = tuple(feet[k][j] + (to[j] - feet[k][j]) * half for j in (0, 1)); f[k] = (mx[0], mx[1], .09) if half < 1 else to; y[k] = yaws[k] + (a1 - yaws[k]) * half
            mid = ((f['L'][0] + f['R'][0]) / 2, (f['L'][1] + f['R'][1]) / 2); turn = (y['L'] + y['R']) / 2
            out.append((sec / 2, P(hy=.915 if half < 1 else .895, hx=mid[0], hz=mid[1] - .015 * np.cos(np.radians(turn)), L=f['L'], R=f['R'], lean=4, turn=turn, yawL=y['L'], yawR=y['R'], u=(.2, -1, .05))))
        feet[k] = to; yaws[k] = a1
    return out
way = walk([(0, (0, FAR)), (.2, (.52, 1.36)), (.36, (.70, 1.08)), (.62, (.70, .42)), (.8, (.48, .02)), (1, (0, 0))], [(0, 0), (.22, 110), (.36, 180), (.62, 180), (.82, 260), (1, 360)], 8, .34)
TOP_END = P(turn=360, yawL=360, yawR=360)
leap('kinetic-quick-leap', 'Quick Leap', 'q ca.6 h.5', motion([
    (0, ST), (.30, ST), (.48, P(hy=.68, hz=-.11, lean=36, nod=-8, u=(.22, -.85, -.45))), (.26, P(hy=None, hz=.06, fpL=34, fpR=34, lean=8, u=(.2, -.4, 1))),
    air(.10, P(hy=BX + .80, hz=.63, lean=24, u=(.2, -.5, 1), fpL=8, fpR=8, **TOPF), (.28, dict(rL=(.04, -.52, -.12), rR=(.04, -.52, -.12), knL=(.15, .4, 1), knR=(.15, .4, 1))), (.55, dict(rL=(.04, -.50, .06), rR=(.04, -.50, .06), lean=18, u=(.18, .1, 1), eb=30, knL=(.15, .4, 1), knR=(.15, .4, 1)))),
    (.20, P(hy=BX + .66, hz=.60, lean=34, u=(.22, -.85, -.35), **TOPF)), (.27, P(hy=None, hz=.76, fpL=34, fpR=34, lean=4, u=(.18, .1, 1), eb=14, **TOPF)),
    air(.36, P(hy=None, hz=FAR - .08, fpL=26, fpR=26, lean=12, u=(.3, .1, 1), **END), (.22, dict(rL=(.04, -.66, -.06), rR=(.04, -.66, -.06), u=(.17, .9, .45), eb=8, lean=0)), (.48, dict(rL=(.04, -.66, .10), rR=(.04, -.66, .10), u=(.17, 1, .05), eb=6, lean=-2)), (.75, dict(rL=(.04, -.84, .16), rR=(.04, -.84, .16), u=(.2, .9, .5), eb=10, lean=2))),
    (.26, P(hy=.70, hz=FAR - .11, lean=32, u=(.30, -.8, .4), **END)), (.40, P(hz=FAR - .015, **END))] + way[:-1] + [(way[-1][0], TOP_END)], .12), dict(tw=86), root='fix', gear=box_(BX, .74), camera=(1, .2, .55))

# --- from the knees to the feet with a bar on the back
KZ = -.20      # where the knees are on the floor
SHIN = (.13, .072, KZ - .44)
def W(x, y, z, sd): return {'w': (sd * x, y, z)}
def kn(hy, hz, L=SHIN, R=SHIN, fpL=150, fpR=150, lean=2, knL=(.16, -.6, 1), knR=(.16, -.6, 1)):
    return P(hy=hy, hz=hz, L=W(*L, -1), R=W(*R, 1), fpL=fpL, fpR=fpR, lean=lean, knL=knL, knR=knR, foL=7, foR=7, u=(.5, -.8, -.2), eb=140, el=(.25, -1, -.55))
def flat(x, z=0.): y, dz = ankle(0); return (x, y, z + dz)
OUT = dict(knL=(.30, .1, 1), knR=(.30, .1, 1)); HK = dict(knL=(.2, 0, 1), knR=(.14, -.6, 1))
def stood(x): return flat(x)
SEAT = kn(.31, KZ - .375, lean=14)
TALLK = kn(.52, KZ - .02)
L1 = flat(.19)      # the front foot stays where it landed while the other goes back
STOOD = kn(.935, -.02, stood(.19), stood(.19), 0, 0, 2, **OUT)
land = kn(.66, -.22, stood(.19), stood(.19), 0, 0, 34, **OUT)
T = 7.0
KB = [(0, SEAT), (.09, SEAT), (.135, kn(.41, KZ - .30, lean=30)), (.175, kn(.54, KZ - .08, lean=12)),
      ('air', .13, .0, land), (.035, kn(.56, -.25, stood(.19), stood(.19), 0, 0, 44, **OUT)), (.09, STOOD), (.085, STOOD),
      (.035, kn(.89, -.08, L1, (.15, .27, -.20), 0, 40, 9, (.2, 0, 1), (.12, -.2, 1))), (.033, kn(.80, -.17, L1, (.14, .28, -.50), 0, 55, 14, (.2, 0, 1), (.12, -.4, 1))),
      (.045, kn(.66, -.19, L1, (.14, .28, -.66), 0, 85, 12, **HK)), (.027, kn(.57, -.20, L1, (.135, .24, -.66), 0, 115, 8, **HK)), (.023, kn(.50, KZ - .02, L1, SHIN, 0, 150, 4, **HK)), (.055, kn(.50, KZ - .02, L1, SHIN, 0, 150, 3, **HK)),
      (.025, kn(.49, -.25, (.17, .27, -.15), SHIN, 30, 150, 8, (.16, -.1, 1), (.14, -.6, 1))), (.025, kn(.47, -.27, (.14, .34, -.34), SHIN, 75, 150, 10, (.14, -.3, 1), (.14, -.6, 1))),
      (.026, kn(.49, -.235, (.135, .25, -.56), SHIN, 112, 150, 6, (.15, -.5, 1), (.14, -.6, 1))), (.024, TALLK), (.040, TALLK), (.040, kn(.475, KZ - .20, lean=10)), (.040, SEAT)]
steps = [(0, SEAT)]
for i, q in enumerate(KB[1:], 1):
    if q[0] == 'air': steps.append(air(q[1], q[3], (.35, dict(rL=(.07, -.36, -.24), rR=(.07, -.36, -.24), lean=16, knL=(.2, -.4, 1), knR=(.2, -.4, 1))), (.66, dict(rL=(.08, -.45, -.04), rR=(.08, -.45, -.04), lean=26, **OUT))))
    else: steps.append(((q[0] - KB[i - 1][0] if i < 4 else q[0]) * T, q[1]))
leap('kinetic-kneeling-jump-squat', 'Kneeling Jump Squat', 'g ca.4 h.6 q.9', motion(steps, .065 * T), {**back_bar(), 'tw': 90}, arm='bar', barf='back', rig='grip', prop='bar', load=.4, gear=lambda g: g.mat(-1.0, .35), camera=(1, .18, .55))

# --- one dumbbell in both hands: between the legs, then a jump with it overhead
HELD['forge-jump-dumbbell'] = G('dumbbell', UPRIGHT, (-.04, .060, 0))
def sw(drop=None, lean=0, hz=0, h=(0, 0, 0), fp=0, nod=0, el=(.8, -.6, -.2), x=-.15):
    return P(hy=None if drop is None else .955 - drop * 1.82, hz=hz, h=(x,) + h, el=el, fpL=fp, fpR=fp, lean=lean, nod=nod, L=(-.2275, 0), R=(.2275, 0), foL=18, foR=18, knL=(.4, 0, 1), knR=(.4, 0, 1))
HG = sw(.02, 6, -.04, (-.55, .18), x=-.164)
leap('kinetic-vertical-swing', 'Vertical Swing', 'h g q.8 sd.6', motion([
    (0, HG), (.30, HG), (.55, sw(.090, 62, -.19, (-.43, -.42), nod=-18)), (.40, sw(.070, 30, -.10, (-.55, .10), nod=-10)), (.27, sw(None, 0, 0, (-.22, .54), fp=30)),
    air(.28, sw(.045, 6, -.03, (.30, .40), fp=16), (.28, dict(h=(-.15, .34, .46), lean=-3, rL=(.13, -.84, 0), rR=(.13, -.84, 0))), (.52, dict(h=(-.139, .58, .08), lean=-2, el=(1, -.1, .2), rL=(.13, -.82, -.02), rR=(.13, -.82, -.02))), (.78, dict(h=(-.14, .52, .22), el=(1, -.2, .2), rL=(.13, -.84, .02), rR=(.13, -.84, .02)))),
    (.28, sw(.095, 18, -.10, (-.04, .34))), (.40, sw(.012, 2, -.04, (-.16, .25))), (.40, HG)], .27, ik=True),
    dict(fw=.125, fo=18, th=(-1, 0, 0)), prop='forge-jump-dumbbell', held='R', arm='ik', rig='grip', load=.15, camera=(1, .2, .6))
