"""Forge: jumps and quick steps on, off and over a box or a bench.

A movement is written as a timeline in seconds (`Line`): where the hips are and where each sole is in the room, with its
height, so that "on the box" is the number of the box. Every channel is a curve without overshoot through its own keys
(equal keys stand perfectly still), and in the air the hips fly a parabola under gravity. The timeline is then sampled
once for every pose of the clip. Lengths are metres for the 1.82 m body; x is across (suffix L = negative x), z forward.
"""
import numpy as np
from lib import *
from body import yaw
from gear import WOOD

AZ = -.066      # the ankle stands this far behind the middle of the body
HIP = .955      # height of the hip joints when standing


class Line:
    def __init__(self, sec, **start):
        self.sec, self.keys, self.air = sec, {}, []
        base = dict(hx=0, hy=0, hz=0, lean=2, bend=0, side=0, twist=0, turn=0, nod=0, XL=-.13, XR=.13, ZL=0, ZR=0, YL=0, YR=0, PL=0, PR=0, WL=-9, WR=9,
                    FL=0, FR=0, AL=11, AR=11, EL=14, ER=14, KL=.2, KR=.2)
        self.base = {**base, **start}

    def at(self, t, **v):
        """Values at the second t. A name without L or R at the end that has both sides sets both."""
        for n, x in v.items():
            names = [n + 'L', n + 'R'] if n + 'L' in self.base else [n]
            for q in names: self.keys.setdefault(q, {})[round(t % self.sec, 4)] = float(x)

    def hold(self, a, b, **v): self.at(a, **v); self.at(b, **v)

    def fly(self, a, b):
        """The hips are in the air from a to b: they need hy (and hx, hz) keys at both."""
        self.air.append((round(a % self.sec, 4), round(b % self.sec, 4)))

    def curve(self, name, t):
        K = self.keys.get(name)
        if not K: return np.full(len(t), float(self.base[name]))
        T = np.array(sorted(K)); V_ = np.array([K[x] for x in T]); n = len(T)
        if n == 1: return np.full(len(t), V_[0])
        X_ = np.concatenate([T, [T[0] + self.sec]]); once = 360 * round((V_[-1] - V_[0]) / 360) if name == 'turn' or name[0] == 'W' else 0      # whole turns made in one loop
        Y_ = np.concatenate([V_, V_[:1] + once]); h = np.diff(X_); d = np.diff(Y_) / h
        m = np.zeros(n)
        for i in range(n):      # monotone slopes (Fritsch and Carlson)
            a, b, ha, hb = d[i - 1], d[i], h[i - 1], h[i]
            if a * b > 0: w1, w2 = 2 * hb + ha, hb + 2 * ha; m[i] = (w1 + w2) / (w1 / a + w2 / b)
        flights = []
        for a, b in self.air:      # the flight: a parabola up, straight across; the curve joins it at its speed
            if name not in ("hx", "hy", "hz") or name != "hy" and not (a in self.keys[name] and b in self.keys[name]): continue
            i, j = list(T).index(a), list(T).index(b); d_ = (b - a) % self.sec; g = 9.81 * d_ * d_ / 2 if name == 'hy' else 0
            m[i] = (V_[j] - V_[i] + g) / d_; m[j] = (V_[j] - V_[i] - g) / d_; flights.append((i, a, d_, V_[i], V_[j], g))
        out = np.empty(len(t))
        for q, x in enumerate(t):
            x = (x - T[0]) % self.sec + T[0]; i = min(np.searchsorted(X_, x, 'right') - 1, n - 1); s = (x - X_[i]) / h[i]
            out[q] = ((2 * s ** 3 - 3 * s * s + 1) * Y_[i] + (s ** 3 - 2 * s * s + s) * h[i] * m[i] + (3 * s * s - 2 * s ** 3) * Y_[i + 1] + (s ** 3 - s * s) * h[i] * m[(i + 1) % n])
            for _, a, d_, y0, y1, g in flights:
                s = ((x - a) % self.sec) / d_
                if s <= 1: out[q] = y0 + (y1 - y0) * s + g * s * (1 - s)
        return out

    def frames(self):
        n = round(self.sec * 30) // 2; t = np.arange(n) * self.sec / n
        C = {q: self.curve(q, t) for q in self.base}
        return [{q: float(C[q][i]) for q in C} for i in range(n)], [i / n for i in range(n)]


def pose(p):
    """One moment of a timeline as a key of the engine."""
    turn = p['turn']; R = yaw(-turn); k_ = dict(lean=p['lean'], bend=p['bend'], side=p['side'], twist=p['twist'], turn=turn, nod=p['nod'],
                                                drop=.004 - p['hy'] / 1.82, hip=(p['hx'], 0, p['hz']))
    for k, sd in (('L', -1), ('R', 1)):
        q = R @ V(p['X' + k], 0, p['Z' + k] + AZ)
        a, f = np.radians(p['A' + k]), np.radians(p['F' + k])
        k_.update({'fw' + k: sd * q[0] / 1.82, 'fz' + k: q[2] - AZ, 'fy' + k: p['Y' + k], 'fp' + k: p['P' + k], 'fo' + k: sd * (p['W' + k] - turn),
                   'u' + k: (np.sin(a), -np.cos(a) * np.cos(f), np.cos(a) * np.sin(f)), 'eb' + k: p['E' + k], 'kn' + k: (p['K' + k], 0, 1)})
    return k_


ARMS = dict(el=(.35, 0, -1), tw=86)


def clip(id, name, m, line, gear, camera=(1, .16, .55), arms=ARMS, **kw):
    P, times = line.frames()
    ex(name, m, [pose(p) for p in P], line.sec, times, arms, id=id, flow=True, root='high', fast=True, camera=camera, gear=gear, **kw)


# --- the box of the library's Box Jump, and a flat bench like the library's
def box(*specs):
    """(x, z, width, height, depth) of each box."""
    return lambda g: [g.box([x * g.S, h * g.S / 2, z * g.S], [w * g.S, h * g.S, d * g.S], WOOD, .015) for x, z, w, h, d in specs]


def bench(z, top, length=1.1):
    """A flat bench lying across, its pad from z-.15 to z+.15."""
    def g_(g):
        S = g.S; y = top * S; z_ = z * S; L = (length / 2 - .15) * S
        g.slab([0, y, z_], (0, 1, 0), (.30 * S, length * S, .08 * S), x=(0, 0, 1))
        g.beam([-L, y - .10 * S, z_], [L, y - .10 * S, z_], .06, .05); g.beam([-L, .10, z_], [L, .10, z_], .045)
        for x in (-L, L): g.beam([x, .03, z_], [x, y - .06 * S, z_], .06); g.box([x, .025, z_], [.06, .05, .30 * S])
    return g_


# --- pieces of a timeline
def stand(o, t, z=None, y=0, x=0, w=.13, hy=0., **v):
    """Standing still on both feet at (x, z), soles at the height y."""
    feet = {} if z is None else dict(ZL=z, ZR=z, hz=z, XL=x - w, XR=x + w, hx=x, Y=y, P=0)
    o.at(t, **{**feet, 'hy': y + hy, 'lean': 2, 'F': 0, 'A': 11, 'E': 14, **v})


def dip(o, t, z, y=0, depth=.26, **v):
    """The quick sink before a jump, hips back, arms behind."""
    o.at(t, **{'hy': y - depth, 'hz': z - .12, 'lean': 36, 'F': -30, 'E': 16, 'nod': -10, **v})


def soft(o, t, z, y=0, depth=.24, **v):
    """The bottom of a soft landing: hips back, knees over the toes."""
    o.at(t, **{'hy': y - depth, 'hz': z - .12, 'lean': 34, 'F': 48, 'E': 30, 'nod': -8, 'P': 0, **v})


def step(o, k, t0, t1, a, b, clear=.07, toe=24):
    """One foot from a=(x, y, z) to b. Up: first up, then over the edge. Down: first over the edge, then down."""
    d = t1 - t0; (x0, y0, z0), (x1, y1, z1) = a, b; top = max(y0, y1) + clear
    up, down = y1 - y0 > .08, y0 - y1 > .08
    mids = [(.38, y1 + clear * .7 if up else y0 + clear if down else top, .22 if up else .5 if down else .45),
            (.68, y1 + clear if up else y0 * .9 + clear * .4 if down else y1 + clear * .7, .76 if up else .92 if down else .82)]
    o.at(t0, **{f'X{k}': x0, f'Y{k}': y0, f'Z{k}': z0, f'P{k}': 0})
    for s, y, f in mids: o.at(t0 + s * d, **{f'X{k}': x0 + (x1 - x0) * f, f'Y{k}': y, f'Z{k}': z0 + (z1 - z0) * f, f'P{k}': toe * (1 - s * .6)})
    o.at(t1, **{f'X{k}': x1, f'Y{k}': y1, f'Z{k}': z1, f'P{k}': 0})


def arc(o, k, t0, t1, a, b, way):
    """One foot through the air from a=(x, y, z) to b. way: (share of the time, height, share of the way across)."""
    (x0, _, z0), (x1, y1, z1) = a, b
    for s, y, f in way: o.at(t0 + s * (t1 - t0), **{f'X{k}': x0 + (x1 - x0) * f, f'Y{k}': y, f'Z{k}': z0 + (z1 - z0) * f})
    o.at(t1, **{f'X{k}': x1, f'Y{k}': y1, f'Z{k}': z1})


def turn(o, t0, t1, c, y, th, hx=0., deg=180):
    """Turns on the spot (middle c, soles at y) from th by deg with four small steps. The foot on the +x side of the start leads."""
    d = t1 - t0
    def foot(k, a):
        sd = -1 if k == 'L' else 1; a_ = np.radians(a)
        return (hx + sd * .13 * np.cos(a_) + AZ * np.sin(a_), y, c - sd * .13 * np.sin(a_) + AZ * np.cos(a_) - AZ)
    lead, other = ('R', 'L') if round(th / 180) % 2 == 0 else ('L', 'R')
    at = {lead: th, other: th}
    for j, (k, a) in enumerate(((lead, th + deg * .35), (other, th + deg * .68), (lead, th + deg), (other, th + deg))):
        t = t0 + d * j / 4; a0, b0 = foot(k, at[k]), foot(k, a); sd = -1 if k == 'L' else 1
        o.at(t, **{f'X{k}': a0[0], f'Y{k}': y, f'Z{k}': a0[2], f'W{k}': at[k] + 9 * sd, f'P{k}': 0})
        o.at(t + d / 8, **{f'X{k}': (a0[0] + b0[0]) / 2, f'Y{k}': y + .05, f'Z{k}': (a0[2] + b0[2]) / 2, f'W{k}': (at[k] + a) / 2 + 9 * sd, f'P{k}': 14})
        o.at(t + d / 4, **{f'X{k}': b0[0], f'Y{k}': y, f'Z{k}': b0[2], f'W{k}': a + 9 * sd, f'P{k}': 0})
        at[k] = a
    for j in range(5):
        o.at(t0 + d * j / 4, turn=th + deg * min(1, j / 3.4), hz=c - .015 * np.cos(np.radians(th + deg * min(1, j / 3.4))) + .015,
             hx=hx, hy=y - .025, lean=4, F=0, A=11, E=20, nod=0)


# ---------------------------------------------------------------- burpee box jump
def burpee_box():
    H, ZB = .50, 1.01; o = {}
    def K(t, hy, hz, lean, fz, fy=0, fp=0, fl=0, h=(.11, -.555, .12), el=(.6, -.2, -.9), th=(-1, .1, 0), nod=0, kn=(.2, 0, 1), **more):
        k_ = dict(hip=(0, HIP + hy, hz - .015), lean=lean, fz=fz, fy=fy, fp=fp, fl=fl, h=h, el=el, th=th, nod=nod, kn=kn); k_.update(more); o[t] = k_
    hands = dict(fl=1, th=(0, .2, 1), nod=-14, kn=(.12, .2, 1))
    stand_ = dict(hy=-.005, hz=0, lean=2, fz=0, h=(.11, -.55, .12))
    K(0.0, **stand_); K(.30, **stand_)
    K(.80, -.475, -.265, 84, 0, 0, 36, **hands)
    K(1.06, -.47, -.19, 86, -.56, .10, 52, **hands)
    K(1.34, -.55, -.18, 78, -1.052, 0, 62, **{**hands, 'kn': (.05, -.3, 1)})
    K(1.66, -.72, -.14, 91, -1.052, 0, 64, **{**hands, 'kn': (.05, -.3, 1), 'el': (.75, .1, -.75)})
    K(1.98, -.55, -.18, 78, -1.052, 0, 62, **{**hands, 'kn': (.05, -.3, 1)})
    K(2.24, -.47, -.19, 86, -.56, .10, 52, **hands)
    K(2.48, -.475, -.265, 84, 0, 0, 36, **hands)
    up = dict(el=(.35, 0, -1), h=(.11, -.55, .12))
    K(2.92, -.06, -.02, 10, 0, **up)
    # a short step up to the box, one foot after the other
    def both(t, hy, hz, lean, L, R, h=(.11, -.555, .12), nod=0):
        K(t, hy, hz, lean, 0, h=h, el=(.35, 0, -1), nod=nod, fzL=L[0], fyL=L[1], fpL=L[2], fzR=R[0], fyR=R[1], fpR=R[2])
    both(3.08, -.05, .06, 10, (.18, .08, 18), (0, 0, 0)); both(3.24, -.06, .14, 10, (.35, 0, 0), (0, 0, 8))
    both(3.40, -.06, .22, 10, (.35, 0, 0), (.18, .08, 18)); both(3.56, -.06, .33, 6, (.35, 0, 0), (.35, 0, 0))
    both(3.84, -.27, .25, 36, (.35, 0, 0), (.35, 0, 0), h=(.08, -.52, -.18), nod=-8)
    both(4.02, .05, .45, 12, (.35, 0, 46), (.35, 0, 46), h=(.09, -.30, .45))
    both(4.14, .42, .60, 16, (.40, .46, 30), (.40, .46, 30), h=(.08, -.04, .54))
    both(4.24, .55, .73, 20, (.60, .72, 8), (.60, .72, 8), h=(.08, .06, .54))
    both(4.36, .53, .85, 26, (.86, .66, 0), (.86, .66, 0), h=(.08, .0, .55))
    both(4.48, H - .09, .92, 30, (ZB - .02, H, 0), (ZB - .02, H, 0), h=(.08, -.04, .55), nod=-6)
    both(4.68, H - .26, .89, 36, (ZB - .02, H, 0), (ZB - .02, H, 0), h=(.10, -.16, .50), nod=-8)
    both(5.10, H - .005, .99, 2, (ZB - .02, H, 0), (ZB - .02, H, 0)); both(5.40, H - .005, .99, 2, (ZB - .02, H, 0), (ZB - .02, H, 0))
    # steps down backwards and back to the start
    top = (ZB - .02, H, 0)
    both(5.56, H - .10, .90, 12, (.76, H + .09, 16), top)
    both(5.64, .36, .84, 16, (.60, H + .09, 20), top)      # the sole stays above the box until the toes are behind its edge
    both(5.72, .30, .78, 18, (.50, H * .8, 22), top)
    both(5.98, -.05, .62, 18, (.35, 0, 0), top)
    both(6.14, -.06, .49, 16, (.35, 0, 0), (.76, H + .09, 16))
    both(6.22, -.055, .45, 14, (.35, 0, 0), (.60, H + .09, 20))
    both(6.30, -.05, .41, 12, (.35, 0, 0), (.50, H * .75, 22))
    both(6.50, -.04, .35, 6, (.35, 0, 0), (.35, 0, 0))
    both(6.68, -.05, .22, 4, (.18, .07, 14), (.35, 0, 0)); both(6.84, -.04, .14, 3, (0, 0, 0), (.35, 0, 0))
    both(7.00, -.05, .07, 3, (0, 0, 0), (.18, .07, 14))
    sec = 7.2; times = [t / sec for t in o]; keys = list(o.values())
    for q in keys:      # every key has both feet by name
        for n in ('fz', 'fy', 'fp'):
            v = q.pop(n)
            for k in 'LR': q.setdefault(n + k, v)
    ex('Burpee Box Jump', 'q g.85 ch.7 fd.6 co.6 h.5 tr.5 ca.5', keys, sec, times, dict(fw=.075, fo=8, tw=85, hw=(.255, 0, .30)), id='forge-burpee-box-jump',
       flow=True, root='fix', arm='mix', palm=True, rig='palm-flat', fast=True, camera=(1, .20, .45), gear=box((0, ZB, .75, H, .55)))


# ---------------------------------------------------------------- jumps off a box
def drop_jump(o, t0, start, edge_z, land_z, h):
    """Steps off a box (soles at h) and falls to the floor, ready to rebound. Returns the moment of the landing."""
    step(o, 'L', t0, t0 + .40, (-.13, h, start), (-.13, h - .02, edge_z + .22), .05, 4)
    o.at(t0 + .40, hy=h - .05, hz=edge_z + .02, lean=8, F=-6, XR=.13, YR=h, ZR=start, PR=0)
    o.at(t0 + .48, hy=h - .07, hz=edge_z + .10, lean=10, PR=34, ZR=start, YR=h)
    land = t0 + .48 + .28; o.fly(t0 + .48, land)
    arc(o, 'L', t0 + .48, land, (-.13, 0, edge_z + .22), (-.13, 0, land_z), ((.5, h * .55, .8),))
    arc(o, 'R', t0 + .48, land, (.13, 0, start), (.13, 0, land_z), ((.3, h + .03, .35), (.65, h * .55, .8)))
    o.at(t0 + .40, PL=10); o.at(land, hy=-.04, hz=land_z - .06, P=26, F=-22, lean=20)
    return land


def back(c):
    """Where Z of a foot and hz are when the body stands with its middle at c, facing back."""
    return c - 2 * AZ, c + .03


def depth_jump():
    H = .40; C = -.40; S = -.36; L = .08; o = Line(7.0)
    stand(o, 0, S, H, turn=0, WL=-9, WR=9); stand(o, .45, S, H)
    land = drop_jump(o, .45, S, -.175, L, H)
    o.at(land + .14, hy=-.19, hz=L - .09, lean=30, P=0, nod=-8)
    off = land + .30; o.at(off, hy=.07, hz=L + .01, lean=6, F=48, P=46, Y=0, Z=L, nod=0)
    air = .52; down = off + air; o.fly(off, down)
    for k, x in (('L', -.13), ('R', .13)): arc(o, k, off, down, (x, 0, L), (x, 0, L), ((.25, .24, 0), (.5, .40, 0), (.75, .24, 0)))
    o.at(off + air * .5, F=105, P=30, lean=2); o.at(down, hy=.0, hz=L - .03, P=24, F=68, lean=12)
    soft(o, down + .22, L, depth=.28)
    stand(o, down + .72, L)
    a = down + .85; turn(o, a, a + .95, L, 0, 0)      # turns to the box, steps up and turns again
    b = a + .98; z0, h0 = back(L); z1, h1 = back(C)
    step(o, 'L', b, b + .42, (.13, 0, z0), (.13, H, z1), .09)
    o.at(b + .42, hy=-.03, hz=h0 - .14, lean=22)
    step(o, 'R', b + .60, b + 1.05, (-.13, 0, z0), (-.13, H, z1), .09)
    o.at(b + .60, hy=.02, hz=h0 - .28, lean=24, PR=30); o.at(b + .85, hy=H - .10, hz=h1 + .03, lean=18)
    stand(o, b + 1.15, C, H, turn=180); o.at(b + 1.15, hz=h1, ZL=z1, ZR=z1, XL=.13, XR=-.13)
    c_ = b + 1.20; turn(o, c_, c_ + .95, C, H, 180)
    e = c_ + 1.0
    step(o, 'R', e, e + .22, (.13, H, C), (.13, H, S), .04, 8); step(o, 'L', e + .20, e + .42, (-.13, H, C), (-.13, H, S), .04, 8)
    stand(o, e + .45, S, H, turn=360)
    return o


def two_boxes(h2, air2):
    """Drops off one box, rebounds onto a second one, steps down, goes back and climbs onto the first again."""
    H = .40 if h2 == .40 else .35; S = -.72; L = -.10; C = .74; M = .05; W_ = -.22; o = Line(8.4)
    stand(o, 0, S, H, turn=0, WL=-9, WR=9); stand(o, .45, S, H)
    land = drop_jump(o, .45, S, -.50, L, H)
    o.at(land + .14, hy=-.19, hz=L - .09, lean=30, P=0, nod=-8)
    off = land + .30; o.at(off, hy=.07, hz=L + .02, lean=10, F=48, P=46, Y=0, Z=L, nod=0)
    down = off + air2; o.fly(off, down)
    for k, x in (('L', -.13), ('R', .13)): arc(o, k, off, down, (x, 0, L), (x, h2, C), ((.2, h2 * .8, .05), (.42, h2 + .22, .34), (.72, h2 + .16, .8)))
    o.at(off + air2 * .5, F=105, P=25, lean=14); o.at(down, hy=h2 - .08, hz=C - .08, P=6, F=75, lean=26)
    soft(o, down + .20, C, h2); stand(o, down + .68, C, h2); stand(o, down + .80, C, h2)
    a = down + .80
    step(o, 'R', a, a + .45, (.13, h2, C), (.13, 0, M), .11); o.at(a + .18, hy=h2 - .10, hz=C - .10, lean=12)
    o.at(a + .45, hy=-.04, hz=M + .22, lean=16)
    step(o, 'L', a + .50, a + .92, (-.13, h2, C), (-.13, 0, M)); stand(o, a + 1.0, M)
    step(o, 'R', a + 1.05, a + 1.30, (.13, 0, M), (.13, 0, W_), .05, 8); o.at(a + 1.18, hz=(M + W_) / 2 + .06, hy=-.03)
    step(o, 'L', a + 1.30, a + 1.55, (-.13, 0, M), (-.13, 0, W_), .05, 8); stand(o, a + 1.62, W_)
    a += 1.68; turn(o, a, a + .95, W_, 0, 0)
    b = a + .98; z0, h0 = back(W_); z1, h1 = back(S)
    step(o, 'L', b, b + .42, (.13, 0, z0), (.13, H, z1), .09); o.at(b + .42, hy=-.03, hz=h0 - .14, lean=22)
    step(o, 'R', b + .60, b + 1.05, (-.13, 0, z0), (-.13, H, z1), .09)
    o.at(b + .60, hy=.02, hz=h0 - .26, lean=24, PR=30); o.at(b + .85, hy=H - .10, hz=h1 + .03, lean=18)
    stand(o, b + 1.15, S, H, turn=180); o.at(b + 1.15, hz=h1, ZL=z1, ZR=z1, XL=.13, XR=-.13)
    c_ = b + 1.20; turn(o, c_, c_ + .95, S, H, 180)
    stand(o, c_ + 1.15, S, H, turn=360)
    return o, box((0, -.75, .75, H, .50), (0, .75, .75, h2, .50))


def lateral():
    H = .35; X0 = .70; o = Line(6.2); half = 3.1
    for n, sg in ((0, 1), (1, -1)):
        t = n * half; x = -X0 * sg
        F = lambda k: (-.13 if k == 'L' else .13)
        stand(o, t, 0, 0, x); stand(o, t + .25, 0, 0, x)
        dip(o, t + .62, 0, depth=.24, hx=x); off = t + .84; down = off + .46
        o.at(off, hy=.06, hz=0, hx=x + .09 * sg, lean=10, F=50, P=46, XL=x - .13, XR=x + .13, Y=0, Z=0, side=0)
        o.fly(off, down)
        for k in 'LR': arc(o, k, off, down, (x + F(k), 0, 0), (F(k), H, 0), ((.25, H + .10, .16), (.5, H + .23, .5), (.75, H + .18, .82)))
        o.at(off + .23, F=95, P=10, lean=18); o.at(down, hy=H - .08, hz=-.06, hx=0, P=4, F=75, lean=24)
        soft(o, down + .18, 0, H, hx=0); stand(o, down + .55, 0, H, 0)
        dip(o, down + .78, 0, H, depth=.14, hx=0, F=-18, lean=22)
        off = down + .98; down = off + .42
        o.at(off, hy=H + .05, hz=-.01, hx=.10 * sg, lean=10, F=35, P=36, Y=H, Z=0, XL=-.13, XR=.13)
        o.fly(off, down)
        for k in 'LR': arc(o, k, off, down, (F(k), H, 0), (-x + F(k), 0, 0), ((.28, H + .13, .24), (.56, H + .10, .66), (.82, H * .6, .93)))
        o.at(off + .2, F=68, lean=12); o.at(down, hy=-.05, hz=-.05, hx=-x * .96, P=24, F=60, lean=18)
        soft(o, down + .20, 0, hx=-x); stand(o, down + .62, 0, 0, -x)
    return o


def shuffle():
    H = .30; o = Line(1.3); half = .65
    for n, s in ((0, 1), (1, -1)):
        t = n * half; bx, fx = .07 * s, .40 * s; b, f = ('L', 'R') if s > 0 else ('R', 'L')      # b: the foot on the box
        o.at(t, **{'X' + b: bx, 'Y' + b: H, 'X' + f: fx, 'Y' + f: 0, 'P': 6, 'Z': 0}, hx=.22 * s, hy=-.09, hz=-.05, lean=16, F=-10, E=35, nod=-5)
        o.at(t + .17, **{'P' + f: 0, 'P' + b: 0}, hy=-.13, lean=20, F=-14)
        off = t + .37; o.at(off, **{'X' + b: bx, 'Y' + b: H, 'X' + f: fx, 'Y' + f: 0, 'P': 40}, hx=.16 * s, hy=.05, hz=-.02, lean=10, F=28)
        down = t + half; o.fly(off, down)
        # the foot on the box goes out to the floor on the far side, the other one comes up onto the box
        arc(o, b, off, down, (bx, H, 0), (-fx, 0, 0), ((.3, H + .11, .25), (.66, H + .07, .72), (.86, H * .6, .94)))
        arc(o, f, off, down, (fx, 0, 0), (-bx, H, 0), ((.3, H + .07, .24), (.66, H + .12, .76)))
        o.at(off + .14, F=40, P=18, lean=12)
    return o


def on_box(o, t, s, H, hz=-.05, **v):
    """Standing to one side of the box (s: 1 on the +x side), one foot on it."""
    b, f = ('L', 'R') if s > 0 else ('R', 'L')
    o.at(t, **{'X' + b: .07 * s, 'Y' + b: H, 'X' + f: .40 * s, 'Y' + f: 0, 'P': 0, 'Z': 0, 'hx': .22 * s, 'hy': -.07, 'hz': hz, 'lean': 10, 'F': 0, 'E': 20, 'nod': 0, **v})


def stride(cross):
    """A high jump off the leg on the box with the other knee driven up; cross: lands on the other side."""
    H = .30; half = 2.3; o = Line(half * 2 if cross else half)
    for n in range(2 if cross else 1):
        t = n * half; s = -1 if n else 1; e = -s if cross else s
        b, f = ('L', 'R') if s > 0 else ('R', 'L')
        on_box(o, t, s, H); on_box(o, t + .42, s, H)
        o.at(t + .80, hx=.21 * s, hy=-.20, hz=-.14, lean=32, F=-45, E=22, nod=-10, **{'Y' + b: H, 'Y' + f: 0, 'P': 0})
        leave = t + 1.00; o.at(leave, hy=.09, hz=-.06, lean=14, F=45, **{'X' + f: .40 * s, 'Y' + f: 0, 'P' + f: 48, 'Z' + f: 0, 'P' + b: 12})
        off = t + 1.14; down = off + .50
        o.at(off, hx=.14 * s, hy=.33, hz=.0, lean=6, F=90, **{'X' + b: .07 * s, 'Y' + b: H, 'P' + b: 46, 'Z' + b: 0})
        o.fly(off, down)
        mid = off + .24
        o.at(mid, F=135, lean=4, **{'X' + b: (.07 * s + (-.40 * s if cross else .07 * s)) / 2, 'Y' + b: H + .33, 'Z' + b: -.02, 'P' + b: 30,
                                   'X' + f: .02 * s if cross else .36 * s, 'Y' + f: 1.00, 'Z' + f: .32, 'P' + f: 12})
        o.at(off, F=90)
        # the free knee drives up and stays high over the top of the jump
        for d_, y in ((-.08, .93), (.07, .99)): o.at(mid + d_, **{'Y' + f: y, 'Z' + f: .32, 'X' + f: (.14 if d_ < 0 else -.04) * s if cross else .37 * s, 'P' + f: 12})
        if cross:
            o.at(off + .39, **{'X' + b: -.33 * s, 'Y' + b: H + .16, 'Z' + b: 0, 'X' + f: -.07 * s, 'Y' + f: H + .24, 'Z' + f: .06})
            o.at(down, **{'X' + f: -.07 * s, 'Y' + f: H, 'Z' + f: 0, 'P' + f: 4, 'X' + b: -.39 * s, 'Y' + b: .06, 'Z' + b: 0, 'P' + b: 26})
            o.at(down, hx=-.18 * s, hy=.12, hz=-.04, lean=14, F=70)
            o.at(down + .10, **{'X' + b: -.40 * s, 'Y' + b: 0, 'P' + b: 8})
        else:
            o.at(off + .39, **{'X' + f: .40 * s, 'Y' + f: .34, 'Z' + f: .08, 'X' + b: .07 * s, 'Y' + b: H + .16, 'Z' + b: 0})
            o.at(down, **{'X' + b: .07 * s, 'Y' + b: H, 'P' + b: 8, 'X' + f: .40 * s, 'Y' + f: .08, 'Z' + f: 0, 'P' + f: 30})
            o.at(down, hx=.20 * s, hy=.12, hz=-.04, lean=14, F=70)
            o.at(down + .10, **{'Y' + f: 0, 'P' + f: 10, 'X' + f: .40 * s, 'Z' + f: 0})
        o.at(down + .30, hx=.22 * e, hy=-.19, hz=-.14, lean=30, F=25, E=30, P=0, nod=-8)
        on_box(o, down + .66, e, H)
    return o


def push_off():
    H = .35; o = Line(2.3); zb, zf = .32, -.16
    def rest(t, **v): o.at(t, **{'XL': -.11, 'XR': .11, 'ZL': zb, 'YL': H, 'ZR': zf, 'YR': 0, 'P': 0, 'hy': -.07, 'hz': .08, 'lean': 12, 'F': 0, 'E': 20, 'nod': 0, **v})
    rest(0); rest(.42)
    rest(.80, hy=-.20, hz=.02, lean=30, F=-45, nod=-10)
    o.at(1.00, hy=.07, hz=.12, lean=14, F=45, YR=0, ZR=zf, PR=48, PL=12)
    off = 1.14; down = off + .50; o.at(off, hy=.33, hz=.20, lean=6, F=90, ZL=zb, YL=H, PL=46); o.fly(off, down)
    o.at(off + .24, F=135, lean=3, ZL=zb - .02, YL=H + .42, PL=28, ZR=-.09, YR=.66, PR=40)
    o.at(off + .39, ZL=zb, YL=H + .16, ZR=zf, YR=.34)
    o.at(down, ZL=zb, YL=H, PL=8, ZR=zf, YR=.08, PR=30, hy=.12, hz=.14, lean=14, F=70)
    o.at(down + .10, YR=0, PR=10, ZR=zf)
    o.at(down + .30, hy=-.19, hz=-.02, lean=30, F=25, E=30, P=0, nod=-8)
    rest(down + .68)
    return o


def sprint():
    H = .40; o = Line(.92); half = .46; zb, zf = .32, -.02
    for n in range(2):
        t = n * half; b, f = ('L', 'R') if n == 0 else ('R', 'L'); X = lambda k: (-.12 if k == 'L' else .12)
        swing = lambda k, fwd: {'F' + k: 45 if fwd else -30, 'E' + k: 92}
        feet = {'X' + b: X(b), 'X' + f: X(f), 'Y' + b: H, 'Z' + b: zb, 'Y' + f: 0, 'Z' + f: zf}
        o.at(t, **feet, **swing(f, True), **swing(b, False), **{'P' + b: 4, 'P' + f: 18}, hy=-.04, hz=.10, lean=14, nod=-6)
        o.at(t + .10, **{'P' + f: 8, 'P' + b: 0}, hy=-.07)
        off = t + .22; down = t + half
        o.at(off, **feet, **{'P' + b: 34, 'P' + f: 46}, hy=.05, hz=.12, lean=12)
        o.fly(off, down)
        arc(o, b, off, down, (X(b), H, zb), (X(b), 0, zf), ((.30, H + .11, .32), (.64, H + .05, .97), (.82, H * .62, 1.0)))
        arc(o, f, off, down, (X(f), 0, zf), (X(f), H, zb), ((.17, H * .6, 0), (.36, H + .10, .06), (.68, H + .13, .7)))
        o.at(off + .12, P=20)
    return o


def bench_jump():
    H = .42; a = .62; half = 3.4; o = Line(half * 2)
    for n in range(2):
        t = n * half; s = -1 if n else 1; th = 180 * n
        Z = lambda z: z if n == 0 else -z - 2 * AZ
        HZ = lambda z: z if n == 0 else .03 - z
        XL, XR = -.13 * s, .13 * s
        def both(tt, z, **v): o.at(tt, XL=XL, XR=XR, Z=Z(z), **v)
        for tt in (t, t + .25): both(tt, -a, Y=0, P=0, hy=0, hz=HZ(-a), lean=2, F=0, A=11, E=14, turn=th, nod=0, WL=th - 9, WR=th + 9)
        both(t + .62, -a, Y=0, P=0, hy=-.28, hz=HZ(-a - .12), lean=38, F=-30, E=18, nod=-10)
        off = t + .86; air = .64; down = off + air
        both(off, -a, Y=0, P=48, hy=.07, hz=HZ(-a + .12), lean=14, F=55, nod=0)
        o.fly(off, down)
        for k, x in (('L', XL), ('R', XR)):
            for share, y, f in ((.19, H + .11, .17), (.34, H + .21, .35), (.5, H + .23, .5), (.66, H + .20, .65), (.81, H + .08, .83)):
                o.at(off + share * air, **{'X' + k: x, 'Y' + k: y, 'Z' + k: Z(-a + 2 * a * f), 'P' + k: 30 - 40 * share})
        o.at(off + air * .5, F=108, lean=20, E=25)
        both(down, a, Y=0, P=14, hy=-.05, hz=HZ(a - .08), lean=20, F=65, nod=-6)
        both(down + .20, a, Y=0, P=0, hy=-.27, hz=HZ(a - .12), lean=36, F=45, E=30, nod=-8)
        both(down + .62, a, Y=0, P=0, hy=0, hz=HZ(a), lean=2, F=0, E=14, nod=0, turn=th)
        turn(o, down + .68, down + 1.66, Z(a) if n == 0 else -a, 0, th)
    return o


def box_skip():
    """Skips onto the box off the back leg, leaps off it, turns round and comes back."""
    H = .35; C = .92; half = 3.7; o = Line(half * 2)
    for n in range(2):
        t = n * half; th = 180 * n
        Z = lambda z: z if n == 0 else -z - 2 * AZ
        HZ = lambda z: z if n == 0 else .03 - z
        XL, XR = (-.13, .13) if n == 0 else (.13, -.13)
        def L(tt, y, z, p=0): o.at(t + tt, XL=XL, YL=y, ZL=Z(z), PL=p)
        def R(tt, y, z, p=0): o.at(t + tt, XR=XR, YR=y, ZR=Z(z), PR=p)
        def body(tt, hy, hz, lean, fl, fr, **v): o.at(t + tt, hy=hy, hz=HZ(hz), lean=lean, FL=fl, FR=fr, **v)
        body(0, 0, -C, 2, 0, 0, E=14, turn=th, nod=0, WL=th - 9, WR=th + 9); body(.20, 0, -C, 2, 0, 0, E=14)
        L(0, 0, -C); L(.40, 0, -C); R(0, 0, -C); R(.18, 0, -C); R(.29, .07, -1.0, 14); R(.40, 0, -1.10)
        body(.55, -.15, -.95, 24, 14, -28, E=60, nod=-8)
        L(.52, 0, -C); L(.66, .20, -.82, 10); L(.80, .48, -.62, 0); R(.62, 0, -1.10, 20)
        R(.80, 0, -1.10, 52); body(.80, .07, -.72, 16, -22, 45)
        o.fly(t + .80, t + 1.22)
        L(1.00, .56, -.30); R(1.00, .30, -.78, 40)
        L(1.22, H, 0, 2); body(1.22, H - .08, -.08, 18, -25, 62)
        R(1.22, .46, -.42, 34); R(1.40, .80, .14, 8); body(1.34, H - .10, .0, 20, -10, 50)
        L(1.48, H, 0, 42); body(1.48, H + .08, .14, 14, 55, -22)
        o.fly(t + 1.48, t + 1.94)
        L(1.62, H + .22, .20, 20); L(1.78, H + .08, .62, 4)
        R(1.66, .80, .58, 8); R(1.82, .46, .72, 14)
        for tt, a_ in ((1.05, 11), (1.40, 22), (1.75, 22), (1.98, 11)): o.at(t + tt, AR=a_)
        L(1.94, 0, C, 22); body(1.94, -.04, C - .08, 20, 50, -10)
        body(2.12, -.21, C - .10, 30, 30, -5, E=45); R(2.02, .18, C - .04, 22); R(2.16, 0, C); L(2.06, 0, C)
        body(2.55, 0, C, 2, 0, 0, E=14, turn=th, nod=0)
        L(2.55, 0, C); R(2.55, 0, C)
        turn(o, t + 2.62, t + 3.60, C if n == 0 else -C, 0, th)
    return o


def seated():
    H = .40; S = -.25; C = .28; o = Line(6.4)
    def sit(t, **v): o.at(t, XL=-.15, XR=.15, Z=S, Y=0, P=0, hy=-.40, hz=-.66, lean=6, nod=0, turn=0, **v)
    sit(0); sit(.40)
    o.at(1.00, hy=-.39, hz=-.56, lean=46, nod=-18, P=0, Y=0, Z=S)
    o.at(1.24, hy=-.24, hz=-.38, lean=46, nod=-16)
    off = 1.48; down = off + .50
    o.at(off, hy=.06, hz=-.20, lean=14, nod=-4, P=46, Y=0, Z=S, XL=-.15, XR=.15); o.fly(off, down)
    for k, x in (('L', -.15), ('R', .15)): arc(o, k, off, down, (x, 0, S), (x, H, C), ((.2, H * .8, 0), (.42, H + .20, .3), (.7, H + .18, .78)))
    o.at(off + .25, lean=20); o.at(down, hy=H - .08, hz=C - .10, lean=26, P=4)
    soft(o, down + .20, C, H, lean=36); stand(o, down + .75, C, H, w=.15); stand(o, down + 1.0, C, H, w=.15)
    a = down + 1.0
    step(o, 'R', a, a + .45, (.15, H, C), (.15, 0, S)); o.at(a + .20, hy=H - .12, hz=C - .08, lean=14); o.at(a + .45, hy=-.04, hz=-.06, lean=16)
    step(o, 'L', a + .50, a + .95, (-.15, H, C), (-.15, 0, S)); stand(o, a + 1.10, S, w=.15)
    o.at(a + 1.65, hy=-.26, hz=-.48, lean=42, nod=-14); o.at(a + 2.05, hy=-.39, hz=-.60, lean=34, nod=-10)
    sit(a + 2.45)
    return o


def seat_and_box(g):
    bench(-.66, .45)(g); box((0, .30, .75, .40, .55))(g)


def made():
    H = .40
    clip('forge-depth-jump', 'Depth Jump', 'q g.7 ca.6 h.5', depth_jump(), box((0, -.45, .75, H, .55)), camera=(1, .16, .35))
    o, g = two_boxes(.58, .54); clip('forge-kinetic-depth-jump-leap', 'Depth Jump Leap', 'q ab.4 ad.4 ca.6 g.7 h.5', o, g, camera=(1, .16, .35))
    o, g = two_boxes(.40, .50); clip('forge-kinetic-linear-depth-jump', 'Linear Depth Jump', 'q ca.6 g.7 h.5', o, g, camera=(1, .16, .35))
    clip('forge-kinetic-lateral-box-jump', 'Lateral Box Jump', 'ad ab.8 ca.6 g.7 h.5 q.8', lateral(), box((0, 0, .56, .35, .55)), camera=(.35, .2, 1))
    side = box((0, 0, .40, .30, .55))
    clip('forge-kinetic-side-to-side-box-shuffle', 'Side to Side Box Shuffle', 'q ab.6 ad.5 ca.6 h.4', shuffle(), side, camera=(.35, .2, 1))
    clip('forge-kinetic-single-leg-stride-jump', 'Single-Leg Stride Jump', 'q ab.6 ad.5 ca.6 h.4', stride(False), side, camera=(.5, .18, 1))
    clip('forge-kinetic-stride-jump-crossover', 'Stride Jump Crossover', 'q ab.6 ad.5 ca.6 h.4', stride(True), side, camera=(.35, .2, 1))
    clip('forge-kinetic-single-leg-push-off', 'Single Leg Push-off', 'q ca.6 h.5', push_off(), box((0, .40, .75, .35, .45)), camera=(1, .18, .45))
    clip('forge-kinetic-bench-sprint', 'Bench Sprint', 'q ca.6 g.7 h.5', sprint(), bench(.33, .40), camera=(1, .2, .45))
    clip('forge-kinetic-bench-jump', 'Bench Jump', 'q ca.6 g.7 h.5', bench_jump(), bench(0, .42), camera=(1, .18, .35))
    clip('forge-kinetic-box-skip', 'Box Skip', 'h ab.5 ad.5 ca.6 g.7 q.6', box_skip(), box((0, 0, .75, .35, .50)), camera=(1, .16, .35))
    goblet = dict(h=(-.130, -.02, .15), th=(.1, 1, .15), el=(.30, -1, -.05))      # the upper head under the chin, elbows by the ribs
    clip('forge-kinetic-dumbbell-seated-box-jump', 'Dumbbell Seated Box Jump', 'q ca.5 g.7 h.5', seated(), seat_and_box, camera=(1, .18, .45),
         arms=goblet, arm='ik', af='c', prop='goblet-dumbbell')


burpee_box(); made()
