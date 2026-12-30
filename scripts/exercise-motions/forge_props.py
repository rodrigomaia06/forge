"""Shared equipment of the Forge clips: walls, furniture, small gym things, bands, sports gear. No exercises here.

Every function is called inside a gear function: gear=lambda g: (wall(g, z=-.25), chair(g, 0, -.3)).
Numbers given as places and heights of supports are in the metres of the key poses (scaled to the body). Sizes of things are real metres.
A place may also be a function f(i) of the frame, for things that move; what it returns is in metres of the room, as g.grip and g.at are.
PROPS.md beside the work folder lists all functions.
"""
import hashlib
import os
import numpy as np
import shapes
from body import V, X, Y, Z, unit, rot
from gear import STEEL, RUBBER, DARK, PAD, FRAME, ROPE, BAND, STRAP, WOOD, BLUE
from rig import ROOT

PLASTER, FOAM, ORANGE, TEAL, BALL_GREEN, CANVAS = 0xDDE2E6, 0x3F5870, 0xD07A3A, 0x6E8F8A, 0xC3D23F, 0xE4E0D6

# --- helpers
def saved(draw):
    """A drawn thing as a mesh of data/equipment, ready to be carried. The name comes from the content, so it is the same in every copy."""
    m = shapes.make(draw); v, n, i, _, c = m.merged()
    name = 'forge-props-' + hashlib.sha256(v.astype('<f4').tobytes() + n.astype('<f4').tobytes() + i.astype('<u2').tobytes() + str(c).encode()).hexdigest()[:12]
    folder = ROOT / 'data/equipment'
    if not (folder / f'{name}.json').exists():
        tmp = f'.new-{name}-{os.getpid()}'; m.save(folder, tmp)
        for end in ('bin', 'json'): (folder / f'{tmp}.{end}').replace(folder / f'{name}.{end}')
    return name

def upright(deg=0): return rot(Y, deg)

def aim(d, n=(0, 0, 1)):
    """Turn that takes +y of a mesh to the direction d and +z as near to n as it can."""
    y = unit(np.asarray(d, float)); n = np.asarray(n, float); z = n - y * (n @ y)
    if np.linalg.norm(z) < 1e-6: z = np.cross(y, X if abs(y[0]) < .9 else Z)
    z = unit(z); return np.stack([np.cross(y, z), y, z], 1)

def _at(g, p):
    """f(i) -> metres of the room, from a place in key metres or a function."""
    if callable(p): return p
    q = V(*p) * g.S; return lambda i: q

def put(g, draw, at=(0, 0, 0), R=None):
    """Sets down what `draw` makes, at `at` and turned by R (a matrix or a function of the frame). Fixed things go into the fixed mesh."""
    R_ = np.eye(3) if R is None else R
    if callable(at) or callable(R_):
        a = _at(g, at); r = R_ if callable(R_) else (lambda i: R_)
        g.carry(saved(draw), lambda i: (r(i), np.asarray(a(i), float)))
    else: shapes.placed(g.mesh, R_, V(*at) * g.S, draw)

def seen(g, a, color=DARK):
    """A speck inside a carried thing, so that the camera takes its whole way into the picture."""
    g.move(2, .008, .008, color, lambda i: np.asarray(a(i), float) - V(0, .004, 0), lambda i: np.asarray(a(i), float) + V(0, .004, 0))

def hand(g, k, i):
    """The fist k at frame i: its middle, then unit directions of the thumb end of a held bar, out of the palm, and along the hand to the knuckles."""
    R0 = g.b.p['gripR' + k]; Q = g.M[i][g.J.index('grip' + k)][:, :3] @ R0.T
    along = unit(R0[:, 1]); along = along if along @ (g.b.p['grip' + k] - g.b.p['wrist' + k]) > 0 else -along
    t = X * (-1 if k == 'L' else 1); t = unit(t - along * (t @ along)); palm = unit(Z - along * (Z @ along) - t * (Z @ t))
    return g.grip(k, i), Q @ t, Q @ palm, Q @ along

def in_hand(g, k, r=.035, out=.6):
    """f(i): middle of a ball of radius r that lies in the hand k (out: how much towards the palm side, 0 the middle of the fist)."""
    def f(i):
        c, t, palm, along = hand(g, k, i); return c + palm * max(0., r - .018) * out
    return f

# --- walls, frames, posts
def wall(g, x=None, z=None, h=1.5, w=1.3, mid=0., color=PLASTER):
    """Wall whose face is at z=… (behind if negative, in front if positive) or at x=… (side). h high, w wide, mid: centre along the wall."""
    S = g.S; t = .06
    if z is not None: g.box([mid * S, h * S / 2, z * S + np.copysign(t / 2, z)], [w, h * S, t], color, .012)
    else: g.box([x * S + np.copysign(t / 2, x), h * S / 2, mid * S], [t, h * S, w], color, .012)

def post(g, x, z, h=2.1, r=.04, color=FRAME):
    """Square upright to hold on to, with a flat foot. x, z: its middle."""
    S = g.S; g.box([x * S, h / 2, z * S], [2 * r, h, 2 * r], color, .012); g.box([x * S, .012, z * S], [.30, .024, .30], color, .01)

def doorframe(g, x=0., z=0., axis='x', width=.9, h=2.05, color=WOOD):
    """Two jambs and a lintel round an opening. axis: the way the opening runs, 'x' (one walks through it along z) or 'z'."""
    S = g.S; u = X if axis == 'x' else Z; c = V(x, 0, z) * S
    size = lambda a, b: [a, b, .14] if axis == 'x' else [.14, b, a]
    for s in (-1, 1): g.box(c + u * s * (width / 2 + .035) + V(0, h / 2, 0), size(.07, h), color, .012)
    g.box(c + V(0, h + .035, 0), size(width + .14, .07), color, .012)

# --- furniture and boxes
def _chair(h):
    def draw(m):
        W = WOOD
        shapes.rounded_box(m, [0, h - .025, 0], [.44, .05, .42], .018, W, 3)
        for sx in (-1, 1):
            shapes.rounded_box(m, [sx * .185, (h - .05) / 2, .175], [.042, h - .05, .042], .010, W, 2)
            shapes.rounded_box(m, [sx * .185, (h + .42) / 2, -.185], [.042, h + .42, .042], .010, W, 2)
            shapes.rounded_box(m, [sx * .185, h * .35, 0], [.022, .03, .33], .006, W, 2)
        for y, t in ((h + .36, .09), (h + .20, .045)): shapes.rounded_box(m, [0, y, -.185], [.34, t, .024], .008, W, 2)
        shapes.rounded_box(m, [0, h - .07, .18], [.33, .045, .022], .006, W, 2)
    return draw
def chair(g, x=0., z=0., face=0., h=.45):
    """Wooden chair, the middle of its seat at x, z, the seat's top h high. face: the way it looks in degrees (0: to +z, backrest at -z; 90: to +x)."""
    S = g.S; shapes.placed(g.mesh, upright(face), V(x, 0, z) * S, _chair(h * S))

def plyo(g, x=0., z=.6, h=.50, w=.75, d=.62, color=WOOD):
    """The library's wooden jump box: top h high, w wide (x), d deep (z), middle at x, z."""
    S = g.S; g.box([x * S, h * S / 2, z * S], [w, h * S, d], color, .015)

def _step(w, h, d):
    def draw(m):
        shapes.rounded_box(m, [0, (h - .035) / 2, 0], [w - .05, h - .035, d - .04], .016, FRAME, 3)
        shapes.rounded_box(m, [0, h - .02, 0], [w, .04, d], .018, PAD, 3)
    return draw
def step(g, x=0., z=.4, h=.15, w=.90, d=.36, face=0.):
    """Low step platform, grey with a dark top. h: top height."""
    S = g.S; shapes.placed(g.mesh, upright(face), V(x, 0, z) * S, _step(w, h * S, d))

def bench(g, x=0., z=-.5, h=.44, length=1.1, face=0.):
    """Flat gym bench across the picture (long along x; face=90: long along z). Middle of its top at x, h, z."""
    S = g.S; top = h * S
    def draw(m):
        shapes.rounded_box(m, [0, top - .04, 0], [length, .08, .30], .028, PAD, 3)
        shapes.rounded_box(m, [0, top - .10, 0], [length * .82, .05, .06], .008, FRAME, 2)
        for s in (-1, 1):
            shapes.rounded_box(m, [s * (length / 2 - .18), (top - .08) / 2, 0], [.06, top - .08, .06], .008, FRAME, 2)
            shapes.rounded_box(m, [s * (length / 2 - .18), .025, 0], [.06, .05, .44], .012, FRAME, 2)
    shapes.placed(g.mesh, upright(face), V(x, 0, z) * S, draw)

# --- agility
def _cone(h):
    def draw(m):
        shapes.rounded_box(m, [0, .012, 0], [h * .9, .024, h * .9], .008, ORANGE, 2)
        shapes.lathe(m, np.zeros(3), Y, [(.02, h * .32), (h * .55, h * .185), (h, .018), (h + .004, 0)], ORANGE, 20)
        shapes.lathe(m, np.zeros(3), Y, [(h * .42, h * .236), (h * .58, h * .182)], CANVAS, 20)
    return draw
def cone(g, x=0., z=0., h=.23, at=None):
    """Orange marker cone on the floor at x, z. at: f(i) -> place of its foot, for cones that travel with the ground."""
    put(g, _cone(h), at if at is not None else (x, 0, z))

def _hurdle(h, w):
    def draw(m):
        shapes.tube(m, [-w / 2, h, 0], [w / 2, h, 0], .016, ORANGE)
        for s in (-1, 1):
            shapes.tube(m, [s * w / 2, .012, 0], [s * w / 2, h, 0], .012, FRAME)
            shapes.rounded_box(m, [s * w / 2, .012, .05], [.03, .024, .26], .008, FRAME, 2)
            shapes.ball(m, [s * w / 2, h, 0], .018, ORANGE, 8)
    return draw
def hurdle(g, x=0., z=.4, h=.15, w=.60, face=0., at=None):
    """Low agility hurdle, its bar h high and w long (along x; face=90: along z). at: f(i) for one that travels."""
    put(g, _hurdle(h * g.S, w), at if at is not None else (x, 0, z), upright(face) if face else None)

def mat(g, z0=-1.5, z1=.25, wide=.62):
    """The library's blue floor mat from z0 to z1."""
    g.mat(z0 * g.S, z1 * g.S, wide)

# --- rollers and balls
def _roller(r, L):
    def draw(m):
        b = min(.014, r / 3); L2 = L / 2
        shapes.lathe(m, np.zeros(3), Y, [(-L2, 0), (-L2, .022), (-L2 + .004, r - b), (-L2 + b, r), (L2 - b, r), (L2 - .004, r - b), (L2, .022), (L2, 0)], FOAM, 36)
        for s in (-1, 1): shapes.lathe(m, np.zeros(3), Y, [(s * (L2 + .001), .024), (s * (L2 + .001), 0)], DARK, 24)
        for a in np.arange(8) * np.pi / 4:      # ridges along it, so that one sees it roll
            shapes.tube(m, [np.cos(a) * (r - .004), -L2 + .03, np.sin(a) * (r - .004)], [np.cos(a) * (r - .004), L2 - .03, np.sin(a) * (r - .004)], .006, 0x567391)
    return draw
def foam_roller(g, at, axis=(1, 0, 0), r=.075, length=.45, roll=True):
    """Foam roller lying free. at: (x, y, z) of its middle (y = r on the floor) or f(i). axis: its long direction. roll: it turns as it travels over the floor."""
    a = _at(g, at); d = unit(np.asarray(axis, float))
    if not callable(at): shapes.placed(g.mesh, aim(d, Y if abs(d[1]) < .9 else Z), a(0), _roller(r, length)); return
    side = unit(np.cross(d, Y)); R0 = aim(d, Y if abs(d[1]) < .9 else Z); first = {}
    def place(i):
        p = np.asarray(a(i), float); p0 = first.setdefault('p', np.asarray(a(0), float))
        return (rot(d, np.degrees((p - p0) @ side / r)) @ R0 if roll else R0), p
    g.carry(saved(_roller(r, length)), place)

def _fixed_or_carried(g, draw, at, R=None, mark=None):
    a = _at(g, at)
    if not callable(at) and not callable(R): shapes.placed(g.mesh, np.eye(3) if R is None else R, a(0), draw); return
    put(g, draw, a, R)
    if mark is not None: seen(g, a, mark)

def _sphere(r, color_of, sub=3, scale=(1, 1, 1)):
    """A ball as an evenly divided icosahedron; color_of(unit direction) paints each triangle."""
    p = (1 + 5 ** .5) / 2
    v = [unit(np.array(q, float)) for q in ((-1, p, 0), (1, p, 0), (-1, -p, 0), (1, -p, 0), (0, -1, p), (0, 1, p), (0, -1, -p), (0, 1, -p), (p, 0, -1), (p, 0, 1), (-p, 0, -1), (-p, 0, 1))]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    for _ in range(sub):
        mids, out = {}, []
        def mid(a, b):
            k = (min(a, b), max(a, b))
            if k not in mids: mids[k] = len(v); v.append(unit(v[a] + v[b]))
            return mids[k]
        for a, b, c in f:
            ab, bc, ca = mid(a, b), mid(b, c), mid(c, a); out += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        f = out
    v = np.array(v); f = np.array(f); s = np.asarray(scale, float)
    def draw(m):
        cols = np.array([color_of(unit(v[t].sum(0))) for t in f]); n = v / s; n = n / np.linalg.norm(n, axis=1)[:, None]
        for c in np.unique(cols):
            t = f[cols == c]; used = np.unique(t); m.add(v[used] * s * r, n[used], np.searchsorted(used, t), int(c))
    return draw

def _seam(m, r, curve, color, w=.0035, n=48, sides=5):
    """A thin cord on a ball along curve(t), t round the circle."""
    t = np.linspace(0, 2 * np.pi, n + 1); P = np.array([unit(curve(a)) for a in t]); T = np.roll(P, -1, 0) - np.roll(P, 1, 0); T[0] = T[-1] = P[1] - P[-2]; T /= np.linalg.norm(T, axis=1)[:, None]; side = np.cross(P, T)
    q = np.linspace(0, 2 * np.pi, sides + 1); N = np.cos(q)[None, :, None] * P[:, None] + np.sin(q)[None, :, None] * side[:, None]; C = P * r; s = sides + 1; i = np.array([x * s + y for x in range(n) for y in range(sides)])
    m.add((C[:, None] + N * w).reshape(-1, 3), N.reshape(-1, 3), np.concatenate([np.stack([i, i + s, i + 1], 1), np.stack([i + 1, i + s, i + s + 1], 1)]), color)

def massage_ball(g, at, r=.035, color=ORANGE):
    """Small hard ball for self-massage. at: (x, y, z) of its middle (y = r on the floor) or f(i), e.g. in_hand(g, 'R', .035)."""
    def draw(m):
        _sphere(r, lambda d: color, 2)(m)
        for axis in (X, Y, Z): shapes.torus(m, [0, 0, 0], axis, r - .001, .0022, DARK, 32, 4)
    _fixed_or_carried(g, draw, at, mark=color)

def _tennis(r=.033):
    def draw(m):
        _sphere(r, lambda d: BALL_GREEN, 2)(m)
        _seam(m, r, lambda t: V(np.cos(t) + .42 * np.cos(3 * t), np.sin(t) - .42 * np.sin(3 * t), 1.3 * np.sin(2 * t)), 0xF2F4EC, .0016)
    return draw
def tennis_ball(g, at, r=.033, spin=None):
    """Tennis ball (also for rolling under a foot). at: place or f(i). spin: f(i) -> turn matrix."""
    _fixed_or_carried(g, _tennis(r), at, spin, mark=BALL_GREEN)

def stability_ball(g, at, r=.30, color=BLUE):
    """The library's gym ball. at: (x, y, z) of its middle (y = r on the floor) or f(i)."""
    a = _at(g, at); g.move(2, 2 * r, 2 * r, color, lambda i: np.asarray(a(i), float) - V(0, r, 0), lambda i: np.asarray(a(i), float) + V(0, r, 0))

# --- bands, straps, towel, handles
def _end(g, e):
    """'L' or 'R': that fist; (x, y, z): a fixed point in key metres; f(i): a moving one."""
    if isinstance(e, str): return lambda i: g.grip(e, i)
    return _at(g, e)

def band(g, a='L', b='R', w=.022, color=BAND, tail=.06, handles=False, out=None):
    """Elastic band pulled tight from a to b ('L', 'R', point or f(i)). tail: how far its end shows past a fist. handles: grips in the fists.
    out: a direction (e.g. (0, 0, -1), behind) if it has to lie round the body on that side."""
    A, B = _end(g, a), _end(g, b)
    if out is None: g.stretch(A, B, w, color)
    else: g.wrap(A, B, V(*out), w, color)
    for k, e, o in ((a, A, B), (b, B, A)):
        if not isinstance(k, str): continue
        if handles: g.handle(k, .062, STRAP)
        if tail: g.stretch(e, lambda i, e=e, o=o: e(i) + unit(e(i) - o(i)) * tail, w, color)

def strap(g, a='L', b='R', w=.032, color=0x5A7391, sag=0., n=10, tail=.08):
    """Yoga strap or belt from a to b. sag: how far its middle hangs down (m), 0 when pulled tight."""
    _cord(g, a, b, 1, w, .007, color, sag, n, tail)

def towel(g, a='L', b='R', w=.045, color=TEAL, sag=0., n=10, tail=.12):
    """Rolled towel between two hands, its ends hanging out of the fists."""
    _cord(g, a, b, 0, w, w, color, sag, n, tail)

def _cord(g, a, b, shape, w, d, color, sag, n, tail):
    A, B = _end(g, a), _end(g, b); n = n if sag else 1
    pt = lambda j: (lambda i: A(i) + (B(i) - A(i)) * (j / n) - V(0, sag * 4 * (j / n) * (1 - j / n), 0))
    for j in range(n): g.move(shape, w, d, color, pt(j), pt(j + 1))
    for k, e, o in ((a, A, B), (b, B, A)):
        if isinstance(k, str) and tail: g.move(shape, w, d, color, e, lambda i, e=e, o=o: e(i) + unit(e(i) - o(i) + V(0, -.6 * np.linalg.norm(e(i) - o(i)), 0)) * tail)

def handle_rope(g, k, to, color=0x7C828A, r=.008):
    """Single handle in the fist k with its two straps, on a rope that goes to `to` (point in key metres or f(i))."""
    t = _at(g, to); g.handle(k); clip = lambda i: g.grip(k, i) + unit(np.asarray(t(i), float) - g.grip(k, i)) * .13
    for s in (-1, 1): g.move(1, .022, .007, STRAP, lambda i, s=s: g.grip(k, i) + g.across(k, i) * s * .058, clip)
    g.rod(clip, t, r, color)

# --- the library's own drawings, fetched only when used, so that their exercises keep the name of their own file
def box_(h, z0, d=.62):
    from sets.n_power import box_ as f; return f(h, z0, d)
def thrown(free, target, r=.17, color=FOAM, wall=None):
    """The library's thrown ball (wall ball, medicine ball): returns a gear function."""
    from sets.n_power import thrown as f; return f(free, target, r, color, wall)
def jump_rope(g):
    from sets.n_power import rope as f; f(g)

# ===================================================== round 2: sports =====================================================
RED, NAVY, LEATHER, WHITE, YELLOW, STRING, TYRE, WATER_Y = 0x9E4A44, 0x46617F, 0x8A5A3C, 0xE6E4DE, 0xD6B44A, 0xAEB6BF, 0x3A3F45, .08

def _rod(m, a, b, r, color, sides=5):
    """A thin round rod with few triangles."""
    a, b = np.asarray(a, float), np.asarray(b, float); shapes.lathe(m, a, b - a, [(0, r), (float(np.linalg.norm(b - a)), r)], color, sides)

# --- rackets
def hold_frame(g, k, i, lean=25., turn=0.):
    """A thing with a handle in the fist k: its middle, the way it points (from the thumb end of the fist, tipped `lean` degrees towards the knuckles)
    and the way its face looks (the palm's way, turned `turn` degrees about the handle)."""
    c, t, palm, along = hand(g, k, i); a = np.radians(lean); d = t * np.cos(a) + along * np.sin(a); n = unit(palm - d * (palm @ d))
    return c, d, rot(d, turn * (1 if k == 'R' else -1)) @ n

def _held(g, draw, at, lean, turn, tip):
    """Carries a mesh drawn along +y (grip at the origin, face to +z) in the hand `at` or as f(i) -> (grip, direction, face) says."""
    f = (lambda i: hold_frame(g, at, i, lean, turn)) if isinstance(at, str) else at
    def place(i):
        c, d, n = f(i); return aim(d, n), np.asarray(c, float)
    g.carry(saved(draw), place)
    if tip: seen(g, lambda i: np.asarray(f(i)[0], float) + unit(np.asarray(f(i)[1], float)) * tip)

def _grip(m, lo, hi, r=.0165):
    shapes.lathe(m, np.zeros(3), Y, [(lo - .012, 0), (lo - .012, r + .003), (lo, r + .003), (lo, r), (hi, r), (hi, 0)], STRAP, 8)

def _strung(m, cy, a, b, rim, color, nx, ny):
    """An oval head in the x-y plane: middle cy, half width a, half length b."""
    t = np.linspace(0, 2 * np.pi, 33); P = [V(a * np.sin(q), cy - b * np.cos(q), 0) for q in t]
    for p, q in zip(P, P[1:]): e = unit(q - p) * rim * .5; _rod(m, p - e, q + e, rim, color, 8)
    for x in np.linspace(-a, a, nx + 2)[1:-1]: h = b * np.sqrt(1 - (x / a) ** 2); _rod(m, [x, cy - h, 0], [x, cy + h, 0], .0011, STRING, 4)
    for y in np.linspace(-b, b, ny + 2)[1:-1]: w = a * np.sqrt(1 - (y / b) ** 2); _rod(m, [-w, cy + y, 0], [w, cy + y, 0], .0011, STRING, 4)

def _tennis_racket(m):
    _grip(m, -.085, .10)
    for s in (-1, 1): _rod(m, [0, .10, 0], [s * .072, .283, 0], .009, NAVY, 8)
    _rod(m, [-.06, .262, 0], [.06, .262, 0], .007, NAVY, 6)
    _strung(m, .42, .125, .165, .011, NAVY, 9, 11)
def _badminton_racket(m):
    _grip(m, -.07, .10, .0135); _rod(m, [0, .10, 0], [0, .325, 0], .0045, FRAME, 8); shapes.lathe(m, np.zeros(3), Y, [(.30, .0045), (.33, .010), (.345, .006)], RED, 8)
    _strung(m, .46, .108, .128, .0065, RED, 11, 13)
def _padel_racket(m):
    _grip(m, -.075, .085)
    for s in (-1, 1): _rod(m, [0, .075, 0], [s * .055, .165, 0], .014, NAVY, 8)
    cy, a, b, t = .245, .128, .125, .019; q = np.linspace(0, 2 * np.pi, 41)[:-1]
    out = np.stack([a * np.sin(q), cy - b * np.cos(q) * np.where(np.cos(q) > 0, 1.0, .92), 0 * q], 1); n = out - V(0, cy, 0); n /= np.linalg.norm(n, axis=1)[:, None]; k = np.arange(40); j = (k + 1) % 40
    for s in (-1, 1):
        P = np.concatenate([out - n * .008 + V(0, 0, s * t), [[0, cy, s * t]]]); m.add(P, np.tile([0, 0, s], (41, 1)), np.stack([k, j, np.full(40, 40)], 1), 0x30353B)
        E = np.concatenate([out - n * .008 + V(0, 0, s * t), out + V(0, 0, s * t * .4)]); N = np.concatenate([np.tile([0, 0, s], (40, 1)), n]); m.add(E, N, np.concatenate([np.stack([k, j, k + 40], 1), np.stack([j, j + 40, k + 40], 1)]), NAVY)
    m.add(np.concatenate([out + V(0, 0, t * .4), out - V(0, 0, t * .4)]), np.concatenate([n, n]), np.concatenate([np.stack([k, j, k + 40], 1), np.stack([j, j + 40, k + 40], 1)]), NAVY)
    for x in np.arange(-2, 3) * .036:
        for y in np.arange(-2, 3) * .036:
            if abs(x) + abs(y) < .12:
                for s in (-1, 1):
                    a_ = np.linspace(0, 2 * np.pi, 9)[:-1]; P = np.concatenate([np.stack([x + .009 * np.cos(a_), cy + y + .009 * np.sin(a_), np.full(8, s * (t + .0006))], 1), [[x, cy + y, s * (t + .0006)]]])
                    m.add(P, np.tile([0, 0, s], (9, 1)), np.stack([np.arange(8), (np.arange(8) + 1) % 8, np.full(8, 8)], 1), STRING)

RACKETS = dict(tennis=(_tennis_racket, .59), padel=(_padel_racket, .37), badminton=(_badminton_racket, .58))
def racket(g, kind, at='R', lean=25., turn=0.):
    """kind: 'tennis', 'padel' or 'badminton'. at: the hand 'R'/'L' (rig='grip'), or f(i) -> (grip point, direction of the head, normal of the face).
    lean: degrees the head tips from the thumb end of the fist towards the knuckles. turn: the face turned about the handle (0: along the palm)."""
    draw, tip = RACKETS[kind]; _held(g, draw, at, lean, turn, tip)
def sweet_spot(g, kind, k, i, lean=25., turn=0.):
    """Middle of the racket head, for the ball at the moment of the hit."""
    c, d, _ = hold_frame(g, k, i, lean, turn); return c + d * dict(tennis=.42, padel=.245, badminton=.46)[kind]

def _shuttle(m):
    a = np.linspace(np.pi / 2, 0, 6); shapes.lathe(m, np.zeros(3), Y, [(.0135 * np.cos(q), .0135 * np.sin(q)) for q in a], CANVAS, 14)
    shapes.lathe(m, np.zeros(3), Y, [(-.012, .0135), (0, .0135)], RED, 14); shapes.lathe(m, np.zeros(3), Y, [(-.012, .0135), (-.072, .033)], WHITE, 14); shapes.lathe(m, np.zeros(3), Y, [(-.072, .032), (-.012, .0125)], CANVAS, 14)
    for q in np.arange(12) * np.pi / 6: _rod(m, [.0135 * np.cos(q), -.012, .0135 * np.sin(q)], [.034 * np.cos(q), -.075, .034 * np.sin(q)], .0014, STRING, 4)
    for q, p in zip(np.linspace(0, 2 * np.pi, 13), np.linspace(0, 2 * np.pi, 13)[1:]): _rod(m, [.025 * np.cos(q), -.048, .025 * np.sin(q)], [.025 * np.cos(p), -.048, .025 * np.sin(p)], .0012, STRING, 4)
def shuttlecock(g, at, d=None):
    """at: place or f(i). d: f(i) -> the way the cork points; without it the cork leads the flight."""
    a = _at(g, at)
    def way(i):
        v = np.asarray(a((i + 1) % (g.n - 1 or 1)), float) - np.asarray(a(max(i - 1, 0)), float)
        return v if np.linalg.norm(v) > 1e-3 else -Y
    f = d or way; g.carry(saved(_shuttle), lambda i: (aim(f(i), Z), np.asarray(a(i), float))); seen(g, a, CANVAS)

# --- balls
_ICO = [unit(np.array(q, float)) for p in [(1 + 5 ** .5) / 2] for q in ((-1, p, 0), (1, p, 0), (-1, -p, 0), (1, -p, 0), (0, -1, p), (0, 1, p), (0, -1, -p), (0, 1, -p), (p, 0, -1), (p, 0, 1), (-p, 0, -1), (-p, 0, 1))]
def _football(m): _sphere(.11, lambda d: 0x3A4048 if max(d @ q for q in _ICO) > .935 else WHITE, 3)(m)
def _basketball(m):
    r = .12; _sphere(r, lambda d: 0xB86A3A, 3)(m)
    for f in (lambda t: V(np.cos(t), np.sin(t), 0), lambda t: V(0, np.sin(t), np.cos(t)), lambda t: V(.62, .785 * np.sin(t), .785 * np.cos(t)), lambda t: V(-.62, .785 * np.sin(t), .785 * np.cos(t))): _seam(m, r, f, DARK, .0028, 36, 4)
def _volleyball(m):
    def paint(d):
        k = int(np.argmax(np.abs(d))); u = d[(k + 1) % 3] / abs(d[k]); return (WHITE, YELLOW, NAVY)[0 if abs(u) < .34 else 1 + (k > 0)]
    _sphere(.105, paint, 3)(m)
def _rugby(m):
    r = .093; _sphere(r, lambda d: TEAL if abs(d[1]) > .80 or (abs(d[0]) < .22 and d[2] > 0) else WHITE, 3, (1, 1.55, 1))(m)
    for q in np.arange(4) * np.pi / 2 + np.pi / 4:
        t = np.linspace(-1.45, 1.45, 17); P = [V(r * np.cos(a) * np.cos(q), r * 1.55 * np.sin(a), r * np.cos(a) * np.sin(q)) for a in t]
        for p, s in zip(P, P[1:]): _rod(m, p, s, .0028, DARK, 4)
BALLS = dict(football=(_football, .11, WHITE), basketball=(_basketball, .12, 0xB86A3A), volleyball=(_volleyball, .105, WHITE), rugby=(_rugby, .095, WHITE), tennis=(_tennis(), .033, BALL_GREEN))
def ball(g, kind, at, spin=None):
    """kind: 'football' (r .11), 'basketball' (.12), 'volleyball' (.105), 'rugby' (.093 across, .29 long, long along y), 'tennis' (.033).
    at: place of its middle or f(i) (g.mid for two hands, in_hand(g, 'R', r) for one). spin: f(i) -> turn matrix (for rugby also its long way)."""
    draw, r, color = BALLS[kind]; _fixed_or_carried(g, draw, at, spin, mark=color)

def _hoop(h, post_z):
    def draw(m):
        r = .225; rim = 0xC06A3A
        shapes.torus(m, [0, h, 0], Y, r, .011, rim, 32, 6)
        for q in np.arange(10) * np.pi / 5:
            for s in (-1, 1): p = q + s * np.pi / 10; _rod(m, [r * np.cos(q), h, r * np.sin(q)], [.14 * np.cos(p), h - .30, .14 * np.sin(p)], .004, STRING, 4)
        bz = post_z * (r + .10)
        shapes.rounded_box(m, [0, h + .22, bz], [.90, .60, .035], .012, WHITE, 2)
        for y, w, t in ((h + .29, .34, .022), (h + .05, .34, .022)): shapes.rounded_box(m, [0, y, bz - post_z * .02], [w, t, .008], .002, rim, 1)
        for s in (-1, 1): shapes.rounded_box(m, [s * .159, h + .17, bz - post_z * .02], [.022, .262, .008], .002, rim, 1)
        shapes.rounded_box(m, [0, h, post_z * (r + .05)], [.10, .03, .10], .006, rim, 2)
        shapes.beam(m, [0, .03, bz + post_z * .45], [0, h + .1, bz + post_z * .30], .10, .10, FRAME); shapes.beam(m, [0, h + .1, bz + post_z * .30], [0, h + .2, bz], .07, .07, FRAME)
        shapes.rounded_box(m, [0, .03, bz + post_z * .45], [.60, .06, .50], .015, FRAME, 2)
    return draw
def hoop(g, x=0., z=1.2, h=2.3, face=0.):
    """Basketball hoop on a post: the middle of the rim at x, h, z, the board and post behind it at +z (face=90: at +x, 180: at -z).
    The real rim is at 3.05, but the picture ends .3 above the highest the body reaches: choose h so that rim and board stay inside."""
    S = g.S; shapes.placed(g.mesh, upright(face), V(x, 0, z) * S, _hoop(h * S, 1))

def net(g, z=1.0, h=.90, w=1.6, x=0., face=0.):
    """A short piece of net on two posts, its white tape at the height h (tennis .91, badminton 1.55, volleyball 2.43). face=90: it runs along z."""
    S = g.S; h = h * S
    def draw(m):
        low = max(.05, h - .75)
        for s in (-1, 1): shapes.tube(m, [s * w / 2, 0, 0], [s * w / 2, h + .03, 0], .025, FRAME)
        shapes.rounded_box(m, [0, h - .025, 0], [w, .05, .012], .004, WHITE, 2)
        for y in np.arange(h - .12, low - 1e-3, -.08): _rod(m, [-w / 2, y, 0], [w / 2, y, 0], .0025, TYRE, 4)
        for q in np.arange(-w / 2 + .08, w / 2 - .04, .08): _rod(m, [q, low, 0], [q, h - .05, 0], .0025, TYRE, 4)
    shapes.placed(g.mesh, upright(face), V(x, 0, z) * S, draw)

# --- boxing
def _super(m, c, half, color, e=.75, n=18, k=12):
    """A rounded cushion: half widths `half` in x, y, z."""
    u = np.linspace(-np.pi / 2, np.pi / 2, k + 1); v = np.linspace(0, 2 * np.pi, n + 1); U, W = np.meshgrid(u, v, indexing='ij'); p = lambda a, q: np.sign(a) * np.abs(a) ** q
    P = np.stack([p(np.cos(U), e) * p(np.cos(W), e), p(np.sin(U), e), p(np.cos(U), e) * p(np.sin(W), e)], -1); N = np.stack([p(np.cos(U), 2 - e) * p(np.cos(W), 2 - e), p(np.sin(U), 2 - e), p(np.cos(U), 2 - e) * p(np.sin(W), 2 - e)], -1) / np.asarray(half)
    N /= np.maximum(np.linalg.norm(N, axis=-1), 1e-9)[..., None]; s = n + 1; i = np.array([x * s + y for x in range(k) for y in range(n)])
    m.add((np.asarray(c) + P * half).reshape(-1, 3), N.reshape(-1, 3), np.concatenate([np.stack([i, i + s, i + 1], 1), np.stack([i + 1, i + s, i + s + 1], 1)]), color)
def _glove(side, color):
    def draw(m):      # y to the knuckles, z out of the palm, the thumb at side * x
        _super(m, [0, .016, .002], [.074, .100, .077], color, .8, 22, 14)
        _super(m, [side * .058, .000, .036], [.032, .060, .034], color, .9, 12, 8)
        shapes.lathe(m, V(0, -.19, -.015), Y, [(0, .044), (.006, .052), (.095, .058), (.12, .056)], color, 20)
        shapes.lathe(m, V(0, -.19, -.015), Y, [(0, 0), (0, .044)], color, 20)
        shapes.lathe(m, V(0, -.165, -.015), Y, [(0, .0555), (.03, .0575)], WHITE, 20)
    return draw
def gloves(g, color=RED, hands='LR'):
    """Boxing gloves over the fists (rig='grip'). Keep the fists about .16 apart."""
    for k in hands:
        def place(i, k=k):
            c, t, palm, along = hand(g, k, i); return aim(along, palm), c
        c, t, palm, along = hand(g, k, 0); R = aim(along, palm)
        g.carry(saved(_glove(1 if R[:, 0] @ t > 0 else -1, color)), place)

def _bag(top, low, r):
    """Hangs from the origin: chain down to top, the bag from there to low (both negative)."""
    def draw(m):
        L = top - low
        shapes.lathe(m, V(0, low, 0), Y, [(0, 0), (0, r - .045), (.012, r - .012), (.05, r), (L - .05, r), (L - .012, r - .012), (L, r - .045), (L, 0)], LEATHER, 32)
        for y in (low + .14, top - .14): shapes.lathe(m, V(0, y - .02, 0), Y, [(0, r + .002), (.04, r + .002)], STRAP, 32)
        ring = top + .22
        for q in np.arange(3) * 2 * np.pi / 3 + .5:
            a, b = V(np.cos(q) * (r - .05), top, np.sin(q) * (r - .05)), V(0, ring, 0); n = 5
            for j in range(n): c = a + (b - a) * (j + .5) / n; d = unit(b - a); side = unit(np.cross(d, Y)); shapes.torus(m, c, side if j % 2 else unit(np.cross(d, side)), .022, .0055, FRAME, 8, 4)
        for j in range(int(-ring / .045)): shapes.torus(m, [0, ring + .045 * (j + .5), 0], X if j % 2 else Z, .025, .006, FRAME, 8, 4)
    return draw
def bag_swing(t, hits, sec, period=1.5, fade=.7):
    """Angle of the bag (degrees about x and z) at the share t of the loop. hits: (share of the loop, degrees, (x, z) of the way the blow pushes)."""
    out = np.zeros(2)
    for at, deg, d in hits:
        for k in range(4):
            u = ((t - at) % 1 + k) * sec; out += np.asarray(d, float) / np.linalg.norm(d) * deg * np.exp(-u / fade) * np.sin(2 * np.pi * u / period) * min(1., u / .04)
    return out
def heavy_bag(g, x=0., z=.75, hits=(), sec=2., top=1.72, low=.72, r=.17, hang=2.35, stand=0.):
    """Punch bag on a chain from a short beam at the height `hang`. Its middle stands at x, z, leather from `low` to `top`. A blow meets it r from the middle.
    hits: (share of the loop, swing in degrees 3..9, (dx, dz) of the push); sec: seconds of the loop. stand: +/-1 adds a steel stand, its post at z +/- .7."""
    S = g.S; pivot = V(x * S, hang * S, z * S); g.box(pivot + V(0, .03, 0), [.16, .06, .16], FRAME, .012)
    if stand:
        zz = z * S + stand * .7; g.beam([x * S, hang * S + .08, zz], [x * S, hang * S + .08, z * S - stand * .05], .08); g.beam([x * S, .03, zz], [x * S, hang * S + .1, zz], .09); g.box([x * S, .025, zz - stand * .1], [.7, .05, .55], FRAME, .015)
    def place(i):
        t = i / max(1, g.n - 1); a, b = bag_swing(t, hits, sec) if hits else (0, 0)
        return rot(X, -b) @ rot(Z, a), pivot
    g.carry(saved(_bag(top * S - pivot[1], low * S - pivot[1], r)), place)

# --- road bicycle. The rider's pose is the library's spin bike
CRANK, BOTTOM = .165, (0., .335, .13)
BIKE_BASE = dict(fw=.068, fo=3, kn=(.08, .2, 1), th=(-.35, .5, 1), el=(.55, -1, -.3), h=(.205, 1.06, .50), bend=8, nod=-14)
BIKE_KW = dict(root='fix', arm='ik', hand='w', soft=True, rig='grip', flow=True, fast=95, camera=(1, .14, .45))
def bike_keys(p, lean=46, hip=(1.045, -.20), sway=0.):
    """Key of the phase p of one turn of the cranks: ex(name, m, [bike_keys(j / 16) for j in range(16)], sec, None, BIKE_BASE, gear=road_bike(), **BIKE_KW)."""
    a = 2 * np.pi * p; out = {}
    for k, q in (('L', a), ('R', a + np.pi)):
        out['fz' + k] = float(BOTTOM[2] - .105 + CRANK * np.sin(q)); out['fy' + k] = float(BOTTOM[1] + CRANK * np.cos(q) + .014); out['fp' + k] = float(12 - 12 * np.sin(q - .12))
    out.update(hip=(sway * np.sin(a), hip[0] + .008 * np.cos(2 * a), hip[1]), pside=-60 * sway * np.sin(a), side=40 * sway * np.sin(a), lean=lean); return out
WHEEL = .335
def _wheel(m):
    shapes.torus(m, [0, 0, 0], X, WHEEL - .016, .016, TYRE, 40, 6); shapes.torus(m, [0, 0, 0], X, WHEEL - .040, .010, FRAME, 40, 4)
    for q in np.arange(10) * np.pi / 5: _rod(m, [0, 0, 0], [0, (WHEEL - .042) * np.cos(q), (WHEEL - .042) * np.sin(q)], .0022, STRING, 4)
    shapes.tube(m, [-.04, 0, 0], [.04, 0, 0], .022, FRAME)
def road_bike(turns=1, bar=(.205, 1.06, .50), color=RED):
    """Gear of a road bicycle standing still with turning wheels. turns: of the wheels in one loop. bar: the hands (as BIKE_BASE h).
    The cranks and pedals go where the feet are."""
    def gear(g):
        S = g.S; bb = V(0, BOTTOM[1] * S, BOTTOM[2] * S); rear, front = V(0, WHEEL, -.30 * S), V(0, WHEEL, .77 * S); seat = V(0, (1.045 - .118) * S, -.255 * S)
        hb = V(0, bar[1] * S, bar[2] * S); head_top = V(0, hb[1] - .09, hb[2] - .08); head_low = V(0, head_top[1] - .15, head_top[2] + .045); joint = bb + (seat - bb) * .86
        for a, b, r in ((bb, joint, .019), (bb, head_low, .022), (joint, head_top, .016), (head_low, head_top, .024), (joint, seat - V(0, .02, 0), .013)): g.tube(a, b, r, color)
        for s in (-1, 1):
            o = V(s * .055, 0, 0); g.tube(bb + o * .5, rear + o, .010, color); g.tube(joint, rear + o, .008, color); g.tube(head_low, front + o, .012, color)
        g.box(seat + V(0, .006, -.01), [.13, .035, .16], DARK, .016); g.box(seat + V(0, .006, .09), [.05, .03, .12], DARK, .014)
        g.tube(head_top, hb + V(0, -.035, -.045), .012, DARK); g.tube(hb + V(-.21 * S, -.035, -.045), hb + V(.21 * S, -.035, -.045), .012, DARK)
        for s in (-1, 1):
            q = [V(s * bar[0] * S, hb[1] - .035, hb[2] - .045), V(s * bar[0] * S, hb[1] - .012, hb[2] + .03), V(s * bar[0] * S, hb[1] - .05, hb[2] + .085), V(s * bar[0] * S, hb[1] - .13, hb[2] + .06), V(s * bar[0] * S, hb[1] - .14, hb[2] - .02)]
            for a, b in zip(q, q[1:]): g.tube(a, b, .014, STRAP)
        shapes.torus(g.mesh, bb + V(.052, 0, 0), X, .092, .006, FRAME, 28, 4)
        g.tube(bb - V(.06, 0, 0), bb + V(.06, 0, 0), .022, FRAME)
        for c in (rear, front):
            g.carry(saved(_wheel), lambda i, c=c: (rot(X, 360. * turns * i / max(1, g.n - 1)), c))
        for s, k in ((-1, 'L'), (1, 'R')):
            pedal = lambda i, k=k: g.sole(k, i, .018, .045); axle = lambda i, s=s, p=pedal: V(s * .075, p(i)[1], p(i)[2])
            g.move(1, .034, .018, FRAME, lambda i, s=s: bb + V(s * .065, 0, 0), axle)
            g.rod(axle, lambda i, p=pedal, a=axle: V(p(i)[0], a(i)[1], a(i)[2]), .008, STEEL)
            g.move(1, .09, .018, DARK, lambda i, k=k: g.sole(k, i, .018, .0), lambda i, k=k: g.sole(k, i, .018, .09))
    return gear

# --- single scull, the rower's pose is that of the library's rowing machine (feet fz=.72, fy=.18; hips y=.385)
def _hull(m):
    z = np.linspace(-1.25, 1.75, 31); u = (z - .25) / 1.5; w = .24 * np.clip(1 - np.abs(u) ** 2.4, 0, 1) + .004
    def strip(A, B, color):
        P = np.concatenate([A, B]); d = np.gradient(A, axis=0); N = np.cross(B - A, d); N /= np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None]
        if (N * (A - V(0, .12, .25))).sum() < 0: N = -N
        n = len(A); k = np.arange(n - 1); m.add(P, np.concatenate([N, N]), np.concatenate([np.stack([k, k + 1, k + n], 1), np.stack([k + 1, k + n + 1, k + n], 1)]), color)
    line = lambda sx, y: np.stack([sx * w, np.full(len(z), float(y)) if np.isscalar(y) else y, z], 1)
    for s in (-1, 1): strip(line(s, .17), line(s * .82, .07), WHITE); strip(line(s * .82, .07), line(0, .005), NAVY); strip(line(s * .72, .15), line(s, .17), RED); strip(line(s * .72, .15), line(s * .55, .10), WHITE)
    strip(line(.55, .10), line(-.55, .10), CANVAS)
def scull(g, pivot=(.78, .55, .55), out=1.45, water=True):
    """Short single scull on still water (a plain clear surface at .08): hull, sliding seat under the hips, foot plates, riggers and two oars that turn there
    and go where the hands are. Hands about y .80 put the blades in the water, .68 lift them out."""
    S = g.S
    if water: g.water = WATER_Y
    shapes.placed(g.mesh, np.eye(3), V(0, 0, 0), _hull)
    for s in (-1, 1): g.tube([s * .05, .2 * S, -.45], [s * .05, .2 * S, .55], .012, FRAME)
    hips = lambda i, x, dy: g.at('hips', i) + V(x, -dy * S, -.01)
    g.move(1, .24, .045, DARK, lambda i: hips(i, -.13, .115), lambda i: hips(i, .13, .115)); g.move(1, .09, .09, FRAME, lambda i: hips(i, -.06, .175), lambda i: hips(i, .06, .175))
    for k in 'LR':
        a, b = g.sole(k, 0, .016, -.13), g.sole(k, 0, .016, .17); g.beam(a, b, .11, .02, DARK); g.beam((a + b) / 2 - V(0, .02, 0), [(a[0] + b[0]) / 2, .12, b[2]], .04)
    def blade(m):
        shapes.lathe(m, np.zeros(3), Y, [(-.04, 0), (-.04, .028), (.04, .028), (.04, .017), (out - .36, .015), (out - .30, .012)], 0x7C828A, 10)
        shapes.rounded_box(m, [0, out - .16, 0], [.19, .36, .014], .007, WHITE, 2); shapes.rounded_box(m, [0, out - .045, 0], [.192, .09, .016], .007, RED, 2)
    for s, k in ((-1, 'L'), (1, 'R')):
        p = V(s * pivot[0] * S, pivot[1], pivot[2] * S)
        for z in (p[2] - .30, p[2] + .18): g.tube([s * .19, .16, z], p - V(0, .06, 0), .012, FRAME)
        g.tube(p - V(0, .07, 0), p + V(0, .03, 0), .016, FRAME)
        way = lambda i, p=p, k=k: unit(p - g.grip(k, i))
        g.rod(lambda i, k=k, w=way: g.grip(k, i) - w(i) * .07, lambda i, p=p: p, .016, 0x7C828A); g.handle(k)
        def place(i, p=p, w=way):
            d = w(i); wet = float(np.clip((WATER_Y + .10 - (p + d * (out - .16))[1]) / .10, 0, 1))
            n = unit(Y * (1 - wet) + Z * wet * 1.0 + Y * .001); return aim(d, np.cross(np.cross(d, n), d)) if np.linalg.norm(np.cross(d, n)) > 1e-3 else aim(d), p
        g.carry(saved(blade), place)
        seen(g, lambda i, p=p, w=way: p + w(i) * (out - .1), WHITE)

# --- flight of stairs that comes down under a runner who stays in place
def stair_keys(p, rise=.18, run=.28, duty=.38, z0=.0, lift=.10):
    """Feet of running up: two steps in one loop (p 0..1), each foot on its step for `duty` of it. Gives fz, fy, fp of both feet (key metres).
    Use with drop about .03 - (fy at p=0 average) and the same numbers as stairs()."""
    out = {}
    for k, o in (('R', 0.), ('L', .5)):
        q = (p + o) % 1; y1, z1 = 2 * rise, z0 + 2 * run + run / 2 - .06; D = duty
        if q < D: s = q / D; y, z, fp = y1 - 2 * rise * q, z1 - 2 * run * q, 24 * max(0, s - .5) * 2
        else:
            s = (q - D) / (1 - D); e = s * s * (3 - 2 * s); y0_, z0_ = y1 - 2 * rise * D, z1 - 2 * run * D
            y = y0_ + (y1 - y0_) * min(1, e * 1.25) + lift * np.sin(np.pi * s); z = z0_ + (z1 - z0_) * e - .05 * np.sin(np.pi * s); fp = 24 * (1 - e)
        out['fz' + k], out['fy' + k], out['fp' + k] = float(z), float(y), float(fp)
    return out
def stairs(g, rise=.18, run=.28, z0=.0, width=.9, steps=2, count=7, top=.95, color=FRAME):
    """Open flight: the top of tread j at height rise*j - rise*steps*t, from z = z0 + run*j - run*steps*t to one run further (t: share of the loop).
    Matches stair_keys with steps=2. A tread is shown while its top is between 0 and `top` (key metres)."""
    S = g.S
    for j in range(-1, count + steps):
        def edge(i, j=j): u = j - steps * i / max(1, g.n - 1); return rise * u * S, (z0 + run * u) * S, rise * -.01 < rise * u < top + 1e-6
        def part_(y_off, z_off, i, s, e=edge):
            y, z, on = e(i); return V(s * width / 2 * on, max(y, .0) + y_off if on else .03, z + z_off if on else (z0 + run) * S)
        g.move(1, .045, run * S, color, lambda i, f=part_: f(-.024, run * S / 2, i, -1), lambda i, f=part_: f(-.024, run * S / 2, i, 1))
        g.move(1, .022, .03, NAVY, lambda i, f=part_: f(-.012, .012, i, -1), lambda i, f=part_: f(-.012, .012, i, 1))
    for s in (-1, 1):
        x = s * (width / 2 + .03); g.beam([x, -.14, (z0 - run * .3) * S], [x, (top - .13) * S, (z0 + run * (top / rise + .4)) * S], .04, .10, FRAME)

# --- sledgehammer and tyre
def _hammer(m):      # grip point of the leading hand at the origin, the head at +y
    shapes.lathe(m, np.zeros(3), Y, [(-.46, 0), (-.46, .021), (-.43, .021), (-.40, .0165), (.33, .0175), (.33, 0)], WOOD, 10)
    shapes.lathe(m, V(0, .37, 0), Z, [(-.095, 0), (-.095, .042), (-.083, .055), (-.035, .055), (-.028, .045), (.028, .045), (.035, .055), (.083, .055), (.095, .042), (.095, 0)], TYRE, 14)
def hammer_frame(g, top='R'):
    """f(i) -> (leading hand's grip, way to the head, way the striking face looks): the hands at least .12 apart on the handle, `top` the one nearer the head."""
    low = 'L' if top == 'R' else 'R'
    def f(i):
        c = g.grip(top, i); d = unit(c - g.grip(low, i)); n = unit(np.cross(X, d)); return c, d, n
    return f
def sledgehammer(g, at='R'):
    """Held by two hands (at: the hand nearer the head, 'R' or 'L'), or at f(i) -> (grip of the leading hand, way to the head, way the face looks).
    The head is .37 from the leading hand; its faces .095 each side of the handle."""
    _held(g, _hammer, hammer_frame(g, at) if isinstance(at, str) else at, 0, 0, .40)

def _tyre(R, r, h):
    def draw(m):
        b = .07
        shapes.lathe(m, np.zeros(3), Y, [(.03, r), (0, r + .06), (0, R - b - .02), (.04, R - .02), (b, R), (h - b, R), (h - .04, R - .02), (h, R - b - .02), (h, r + .06), (h - .03, r), (h * .5, r - .012), (.03, r)], 0x41464D, 44)
        for j in range(18):
            q = 2 * np.pi * j / 18
            for s, y in ((1, h * .72), (-1, h * .28)):
                c = V(np.cos(q + s * .06) * (R + .004), y, np.sin(q + s * .06) * (R + .004)); Rm = rot(Y, -np.degrees(q)) @ rot(X, s * 35)
                shapes.placed(m, Rm, c, lambda k: shapes.rounded_box(k, [0, 0, 0], [.04, h * .42, .07], .012, 0x30353B, 1))
        for y in (h, ): shapes.torus(m, [0, y, 0], Y, (R + r) / 2, .008, 0x30353B, 44, 4)
    return draw
def tyre(g, x=0., z=1.0, R=.60, r=.32, h=.38, at=None):
    """Tractor tyre lying flat, its middle at x, z: outer radius R, hole r, height h (its top, where the hammer lands). at: f(i) to move it."""
    put(g, _tyre(R, r, h * g.S if at is None else h), at if at is not None else (x, 0, z))
