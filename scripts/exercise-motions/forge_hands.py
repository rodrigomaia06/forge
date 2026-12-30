"""Hands, fists and forearms laid on things: a wall, a chair, the floor, the body itself, a limb, the other hand, a strap.

Shared by the Forge set files; it has no exercises. It acts only on a clip that has the mode `hands`:

    from sets.forge_hands import on, wall_at, floor_at, seat_at, forearm_at, fist, hand_rig
    ex(..., rig=hand_rig('lay'), hands=dict(R=on('thigh', at=.8), L=on('thigh', 'R', at=.6)), ...)

The guide with one example per case is work/HANDS.md. How it works: the exercise is solved once without contacts. Then, in every
frame, the open hand is fitted to the moved skin (or to a plane) with its palm and finger pads, and kept in the axes of the bone it
lies on; the elbow is turned until the wrist is bent least and the arm is outside the body. The second solve puts the hands there.
It wraps Flow.run and acts after every wrap of Flow.pose, so it goes together with the modes of the other set files.

Finger shapes. A clip has ONE rig and a hand is one stiff piece in it, so a shape cannot change during a clip. The library has a fist
(`grip`), a relaxed hand (`palm`) and a nearly flat one (`palm-flat`). hand_rig() makes more of them from `palm-flat` and may give each
hand its own; the file is written to data/rigs as body-palm-forge-<left>-<right>-<sex> when the set file is imported.

    python3 motions/sets/forge_hands.py <clip id> ...      measures built clips: gap, depth, wrist angles, hand against hand
"""
import sys
if __name__ == '__main__': sys.path.insert(0, __file__.rsplit('/sets/', 1)[0])
import json, os
import numpy as np
import fast
import flow as flow_
from body import V, X, Y, Z, unit, cross, rot, two_bone
from rig import Rig, ROOT

SD = dict(L=-1, R=1)
OTHER = dict(L='R', R='L')
def smooth(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)
def mirrored(k): return np.array([SD[k], 1., 1.])

# --- finger shapes ------------------------------------------------------------------------------------------------------------
# radius in metres of the round thing the hand closes on, how far the fingers may turn in all (degrees), and where along the hand it begins (0: the middle of the palm)
SHAPES = dict(flat=(0, 0, 0), lay=(.095, 90, 0), wrap=(.056, 140, 0), cup=(.036, 165, 0), hook=(.020, 98, .045))

def normals(q, tri):
    f = np.cross(q[tri[:, 1]] - q[tri[:, 0]], q[tri[:, 2]] - q[tri[:, 0]]); m = np.zeros_like(q)
    for c in range(3): np.add.at(m, tri[:, c], f)
    return m / np.maximum(np.linalg.norm(m, axis=1), 1e-12)[:, None]

def pads_of(r, k):
    """Which vertices are the pads of the palm and fingers (1) and of the thumb (2), on the flat hand, and where all are (as a right hand)."""
    R = r.at['gripR' + k]; s = mirrored(k); q = (r.rest - r.at['grip' + k]) @ R * s; n = normals(r.rest, r.tri) @ R * s
    face = (r.weight[:, r.joints.index('grip' + k)] > .95) & (n[:, 2] < -.72) & (q[:, 1] > -.045); return np.where(face, np.where(q[:, 0] < .043, 1, 2), 0), q

FRAMES = {}
def palm_frame(sex):
    """Of the right hand, in its own axes: a point in the middle of the palm's skin and the axes (thumb side, fingers, back of the hand).
    The palm of the library's hands is turned 16 degrees about the fingers; a hand laid down without that hovers on its thumb."""
    if sex not in FRAMES:
        kind, q = pads_of(Rig(f'body-palm-flat-{sex}'), 'R'); P = q[kind == 1]; W = np.ones(len(P))
        for _ in range(12): A = np.c_[P[:, 0], P[:, 1], np.ones(len(P))]; c = np.linalg.lstsq(A * W[:, None], P[:, 2] * W, rcond=None)[0]; W = np.where(P[:, 2] < A @ c, 1, .5)
        out = unit(V(-c[0], -c[1], 1)); a = unit(Y - out * out[1]); o = V(-.005, .012, 0); o[2] = c @ V(o[0], o[1], 1)
        FRAMES[sex] = o, np.stack([cross(a, out), a, out], 1)
    return FRAMES[sex]

def shaped(q, shape, sex):
    """Vertices of a right hand (in its axes, from palm-flat) made truly flat and then closed round a cylinder that lies across the palm."""
    o, B = palm_frame(sex); radius, most, begin = (*SHAPES[shape], 0)[:3]; x, y, z = ((q - o) @ B).T; k = 1.71 / 1.82 if sex == 'female' else 1.; d = .014
    gx, gy = np.arange(-.075, .125, d), np.arange(-.05, .155, d); low = np.full((len(gx), len(gy)), np.nan)      # the lowest skin over the palm plane
    for i, a in enumerate(gx):
        for j, c in enumerate(gy):
            m = (abs(x - a) < .010) & (abs(y - c) < .012)
            if m.sum() > 2: low[i, j] = np.percentile(z[m], 4)
    have = np.argwhere(~np.isnan(low)); every = np.argwhere(np.ones_like(low)); near = ((every[:, None] - have[None]) ** 2).sum(2).argmin(1); low = low[tuple(have[near].T)].reshape(low.shape)
    for _ in range(2): p = np.pad(low, 1, 'edge'); low = .5 * low + .125 * (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:])
    u, v = np.clip((x - gx[0]) / d, 0, len(gx) - 1.001), np.clip((y - gy[0]) / d, 0, len(gy) - 1.001); i, j = u.astype(int), v.astype(int); u, v = u - i, v - j
    z = z - smooth((y + .055) / .03) * (low[i, j] * (1 - u) * (1 - v) + low[i + 1, j] * u * (1 - v) + low[i, j + 1] * (1 - u) * v + low[i + 1, j + 1] * u * v)
    if radius:
        h = .00025; s = np.arange(-.08, .20, h); turn = np.cumsum(smooth((s - begin * k + .015) / .025)) * h / (radius * k); top = np.radians(most); turn = np.where(turn < top - .3, turn, top - .3 * np.exp(-(turn - top + .3) / .3))
        c = [np.cumsum(f) * h for f in (np.cos(turn), -np.sin(turn))]; zero = np.searchsorted(s, 0.); c = [f - f[zero] for f in c]
        t = np.interp(y, s, turn); y, z = np.interp(y, s, c[0]) + z * np.sin(t), np.interp(y, s, c[1]) + z * np.cos(t)
    return np.stack([x, y, z], 1) @ B.T + o

def hand_rig(shape='flat', L=None, R=None, overhead=False):
    """The rig with both hands in one shape, or a shape for each: flat (wall, floor, seat), lay (thigh, belly, head), wrap (shin, ankle, upper arm,
    back of the thigh) cup (wrist) or hook (toetips, laced fingers). overhead: with the library's shoulders for raised arms. Gives the name for ex(rig=...)."""
    L, R = L or shape, R or shape; name = 'palm-forge-' + 'over-' * overhead + L + ('' if L == R else f'-{R}')
    for sex in ('male', 'female'):
        r = Rig(f'body-palm-flat-{sex}'); bind = r.bind.astype('<f4').copy(); spans, bones = r.spans, r.bones
        for k, s in (('L', L), ('R', R)):
            m = (bones == r.joints.index('grip' + k)) & (r.bind[:, 3] > .95); bind[m, :3] = shaped(r.bind[m, :3] * mirrored(k), s, sex) * mirrored(k)
        if overhead:      # the skin of chest and upper arm as in the library's rig for raised arms
            o = Rig(f'body-overhead-{sex}'); other = np.abs(o.weight - r.weight)[:, [j for j, n in enumerate(r.joints) if n[:4] not in ('fore', 'grip')]].max(1) > 1e-3; rows = [[np.split(x, np.cumsum(q.spans)[:-1]) for x in (q.bones, v)] for q, v in ((r, bind), (o, o.bind.astype('<f4')))]
            bones, bind = (np.concatenate([rows[int(c)][x][v] for v, c in enumerate(other)]) for x in (0, 1)); spans = np.where(other, o.spans, r.spans)
        part = {k: r.raw[at:at + n] for k, (at, n) in r.header['layout'].items()}; part.update(spans=spans.astype(np.uint8).tobytes(), bones=bones.astype(np.uint8).tobytes(), bind=bind.tobytes()); layout, raw = {}, b''
        for k, v in part.items(): layout[k] = [len(raw), len(v)]; raw += v + b'\0' * (-len(v) % 4)
        to = ROOT / f'data/rigs/body-{name}-{sex}.bin'; head = to.with_suffix('.json')
        if head.exists() and to.exists() and to.read_bytes() == raw: continue
        for path, data in ((head, json.dumps({**r.header, 'layout': layout}, separators=(',', ':')).encode()), (to, raw)): tmp = path.with_suffix(f'.{os.getpid()}'); tmp.write_bytes(data); os.replace(tmp, path)
    return name

# --- where a hand lies ----------------------------------------------------------------------------------------------------------
# name: (joint the axis starts at, joint it ends at, bone, place along the axis, way from the axis to the skin, where the fingers point).
# Directions are (out, up, forward) of the body as it STANDS, arms hanging and palms forward; they go along with the bone when it moves.
FRONT, BACK, OUTER, INNER = (0, 0, 1), (0, 0, -1), (1, 0, 0), (-1, 0, 0)
PLACES = dict(
    thigh=('hip', 'knee', 'thigh', .74, (.15, 0, 1), (-.55, -1, 0)), hamstring=('hip', 'knee', 'thigh', .62, BACK, (-1, .15, 0)), knee=('hip', 'knee', 'shin', 1.0, FRONT, (-.35, -1, 0)),
    shin=('knee', 'ankle', 'shin', .55, FRONT, (-1, 0, 0)), calf=('knee', 'ankle', 'shin', .40, BACK, (-1, 0, 0)), ankle=('knee', 'ankle', 'shin', .88, FRONT, (-1, 0, 0)),
    foot=('ankle', 'ball', 'foot', .45, (0, 1, .2), (-1, 0, 0)), toes=('ankle', 'tip', 'foot', .90, (0, .55, 1), (0, -1, .3)), toetips=('ankle', 'tip', 'foot', .85, (.07, .2, 1), (0, -1, 0)), sole=('ankle', 'tip', 'foot', .75, (0, -1, 0), (0, 0, 1)),
    hip=('hips', 'hip', 'pelvis', 1.0, (1, .55, .35), (-.2, -.3, 1)), glute=('hips', 'hip', 'pelvis', .9, (.2, .1, -1), (.2, -1, 0)),
    belly=('hips', 'waist', 'chest', .95, FRONT, (-1, .1, 0)), chest=('waist', 'neck', 'chest', .66, FRONT, (-1, .45, 0)), back=('hips', 'waist', 'chest', 1.0, BACK, (-.35, -1, 0)),
    nape=('neck', 'crown', 'head', .50, BACK, (-.8, .6, 0)), head=('neck', 'crown', 'head', .62, (1, .1, 0), (0, 1, -.25)), crown=('neck', 'crown', 'head', .75, (.5, 1, 0), (1, 0, 0)),
    upperarm=('shoulder', 'elbow', 'upper', .85, (1, 0, 1), (0, 1, 0)), elbow=('shoulder', 'elbow', 'upper', .93, BACK, (1, 0, 0)), forearm=('elbow', 'wrist', 'fore1', .55, FRONT, (1, 0, 0)),
    wrist=('elbow', 'wrist', 'fore2', .97, FRONT, (1, 0, 0)), hand=('wrist', 'grip', 'grip', 1.0, BACK, (-1, -.3, 0)))
ARM = ('upperarm', 'elbow', 'forearm', 'wrist', 'hand')

def on(place, side=None, at=None, way=None, fingers=None, x=0., spin=None, when=None, **more):
    """An open hand on the body. place: a name of PLACES. side: 'L' or 'R' of the body part (the hand's own; for an arm or hand: the other one).
    at: how far along the part (0 its upper joint, 1 its lower one). way: from the bone to the skin, fingers: where they point, both (out, up, forward)
    of the standing body, out being away from the middle on the side of the part. x: metres to the outside. Without fingers the helper
    chooses the direction that keeps the wrist straight. spin: how many degrees the hand may turn on the skin for that (60, with fingers given 20). when: see free(). More: lift, how far it comes off before it leaves (.04 m); elbow, how many degrees
    the elbow may cheaply go from the key's `el` (55); follow=False keeps the hand stiff on the bone."""
    assert place in PLACES, f'{place}: one of {", ".join(PLACES)}'
    return dict(kind='body', place=place, side=side, at=at, way=way, fingers=fingers, x=x, spin=(20 if fingers else 60) if spin is None else spin, when=when, **more)

def plane(point, out, fingers, **more):
    """An open hand on a flat thing. point (out, up, forward in the room, scaled to the body as every key), out: where the surface looks, fingers.
    point may be f(t), t from 0 to 1 over the loop."""
    return dict(kind='plane', point=point, out=out, fingers=fingers, **{'spin': 15, 'when': None, **more})
def wall_at(z, x=.20, y=1.30, fingers=(-.12, 1, 0), **more): return plane((x, y, z), (0, 0, -1), fingers, **more)                 # z: the face of a wall in front
def side_wall_at(wall, y=1.3, z=0., fingers=(0, 1, 0), **more): return plane((wall, y, z), (-1, 0, 0), fingers, **more)            # wall: how far out its face is
def floor_at(x, z, y=0., fingers=(0, 0, 1), **more): return plane((x, y, z), (0, 1, 0), fingers, **more)
seat_at = floor_at       # y: the height of the seat

def forearm_at(point, out, along, **more):
    """Forearm, wrist and palm flat on a plane. point: about where the elbow lies; it goes to the nearest place the upper arm reaches. along: elbow to fingers."""
    return dict(kind='forearm', point=point, out=out, fingers=along, **{'spin': 0, 'when': None, **more})
def forearm_wall(z, x=.19, y=1.19, along=(-.08, 1, 0), **more): return forearm_at((x, y, z), (0, 0, -1), along, **more)
def forearm_floor(x, z, y=0., along=(-.1, 0, 1), **more): return forearm_at((x, y, z), (0, 1, 0), along, **more)

def fist(th=None, apart=.12, **more):
    """A fist (rig='grip') that stays where the keys put it, turned so that the wrist is straight. th: where the thumb end should look (out, up, forward).
    The two fists are kept `apart` metres."""
    return dict(kind='fist', fingers=th, apart=apart, **{'spin': 0, 'when': None, **more})

def clasp(way=(0, 0, 1), angle=45, **more):
    """hands=dict(both=clasp(...)), rig=hand_rig('hook'): fingers laced. The keys put the middle between the two hands where they want it (the same `h` for
    both, arm='ik'). way: where the knuckles point, in the axes of the chest (out to the person's left, up, forward): (0, 1, 0) overhead, (0, -1, 0)
    behind the back. angle: between each hand and that way; more is flatter."""
    return dict(kind='clasp', way=way, angle=angle, **{'when': None, **more})

def free(a, b, c, d):
    """when=free(a, b, c, d): the hand leaves its key pose at the time a (0 to 1), lies from b to c, and is back in its key pose at d. Without `when` it always lies."""
    return a, b, c, d

# --- the body as a surface --------------------------------------------------------------------------------------------------------
class Surface:
    """Points about 8 mm apart all over the skin, with the way it faces."""
    def __init__(self, b):
        r = self.rig = b.rig; q, t = r.rest, r.tri; e = np.max([np.linalg.norm(q[t[:, i]] - q[t[:, i - 1]], axis=1) for i in range(3)], 0); ids, share = [], []
        for n in range(1, 7):
            m = np.nonzero(np.ceil(e / .010).clip(1, 6) == n)[0]; w = np.array([((i + 1 / 3) / n, (j + 1 / 3) / n) for i in range(n) for j in range(n - i)] + [((i + 2 / 3) / n, (j + 2 / 3) / n) for i in range(n - 1) for j in range(n - 1 - i)])
            ids.append(np.repeat(m, len(w))); share.append(np.tile(np.c_[w, 1 - w.sum(1)], (len(m), 1)))
        ids, self.w = np.concatenate(ids), np.concatenate(share); area = np.linalg.norm(np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]]), axis=1)[ids]; keep = np.random.default_rng(1).random(len(ids)) < np.maximum(.15, area / 4e-5); ids, self.w = ids[keep], self.w[keep]
        self.v, self.tri, J = t[ids], t, np.array(r.joints); self.names = J[r.weight.argmax(1)[self.v[:, 0]]].astype(str)
        self.arm = {k: self.part(('fore', 'grip'), k) for k in 'LR'}; self.upper = {k: self.part(('upper',), k) for k in 'LR'}
    def part(self, start, k=''): return np.char.startswith(self.names, tuple(start)) & np.char.endswith(self.names, k) if isinstance(start, str) else np.any([np.char.startswith(self.names, s) for s in start], 0) & np.char.endswith(self.names, k)
    def pose(self, M):
        q = self.rig.pose(M); n = normals(q, self.tri); m = np.einsum('ij,ijk->ik', self.w, n[self.v]); return np.einsum('ij,ijk->ik', self.w, q[self.v]), m / np.maximum(np.linalg.norm(m, axis=1), 1e-9)[:, None]
def surface_of(b):
    if 'forge_surface' not in b.__dict__: b.forge_surface = Surface(b)
    return b.forge_surface

def hand_of(b, k):
    """Points of the hand in its own axes, which are pads (1) and thumb (2), and the frame of the palm."""
    c = b.__dict__.setdefault('forge_hand', {})
    if k not in c:
        o, B = palm_frame(b.sex); s = mirrored(k); r = b.rig; kind = pads_of(Rig(f'body-palm-flat-{b.sex}'), k)[0]; m = np.nonzero(r.weight[:, r.joints.index('grip' + k)] > .9)[0]; m = m[(kind[m] > 0) | (np.arange(len(m)) % 6 == 0)]
        flat = Rig(f'body-palm-flat-{b.sex}'); f = (flat.rest[m] - flat.at['grip' + k]) @ flat.at['gripR' + k] * s
        hook = 'hook' in (r.name.split('-forge-')[-1].split('-')[(-3 if k == 'L' and len(r.name.split('-forge-')[-1].replace('over-', '').split('-')) > 2 else -2)] if '-forge-' in r.name else '')
        c[k] = dict(root=o * s + B[:, 1] * s * .050, tip=(f - o) @ B[:, 1] > .045, q=(r.rest[m] - r.at['grip' + k]) @ r.at['gripR' + k], kind=kind[m], o=o * s + B[:, 1] * s * (.034 if hook else 0), B=B * s[:, None])
    return c[k]

def turn_hand(b, k, fingers, out):
    """The turn of the hand's axes with the palm on a surface that looks towards `out` and the fingers towards `fingers`."""
    B = hand_of(b, k)['B']; a = fingers - out * (fingers @ out); a = unit(a) if a @ a > 1e-6 else unit(cross(out, X) + 1e-3); return np.stack([a, out, cross(a, out)], 1) @ np.stack([B[:, 1], B[:, 2], cross(B[:, 1], B[:, 2])], 1).T

def distance(p, q, n):
    """How far points are off a surface (negative: inside), and the way out."""
    j = fast.nearest(p, q); v = p - q[j]; d = np.linalg.norm(v, axis=1); s = (v * n[j]).sum(1); far = d > .014; side = np.where(s < 0, -1., 1.)
    return np.where(far, side * d, s), np.where(far[:, None], v / np.maximum(d, 1e-9)[:, None] * side[:, None], n[j])

def turn_vec(R):
    """A rotation as axis times angle."""
    w = np.arccos(np.clip((np.trace(R) - 1) / 2, -1, 1)); a = V(R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]); n = np.linalg.norm(a); return a / n * w if n > 1e-9 else V(0, 0, 0)
def vec_turn(v): a = np.linalg.norm(v); return rot(v / a, np.degrees(a)) if a > 1e-9 else np.eye(3)

def lay(b, k, R, t, N, dist, loose=1., rounds=24):
    """Moves the hand (R, t) a little until palm and finger pads touch. dist(points) -> how far off the surface, way out. loose: how freely it leaves the place asked for."""
    h = hand_of(b, k); kind = h['kind']; w = np.select([kind == 1, kind == 2], [1., .35], 0.); total = np.zeros(6); along = np.outer(N, N); L = np.zeros((6, 6))
    L[:3, :3] = (np.eye(3) - along) / (np.radians(25) * loose) ** 2 + along / np.radians(1.2) ** 2; L[3:, 3:] = (np.eye(3) - along) / (.012 * loose) ** 2 + along / .06 ** 2
    for r in range(rounds):
        arm = h['q'] @ R.T; d, g = dist(arm + t); e = d + .002; into = e < 0
        W = np.where(into, 5. if r < rounds / 2 else 9., 1.) * np.where(kind > 0, np.where(into, np.maximum(w, .6), w), np.where(d < -.004, .8, 0)) * np.minimum(1, .03 / np.maximum(np.abs(e), 1e-6))
        J = np.c_[np.cross(arm, g), g] / .004; W = W * 8 / w.sum(); A = (J * W[:, None]).T @ J + L; dx = np.linalg.solve(A + np.eye(6) * 1e-6, -(J * W[:, None]).T @ (e / .004) - L @ total)
        dx *= min(1, .25 / max(1e-9, np.linalg.norm(dx[:3])), .02 / max(1e-9, np.linalg.norm(dx[3:]))); total = total + dx; R = vec_turn(dx[:3]) @ R; t = t + dx[3:]
        if r > 5 and np.abs(dx).max() < 1e-4: break
    for _ in range(3):      # never deeper than about 7 mm
        deep = -np.partition(dist(h['q'] @ R.T + t)[0], 2)[2] - .0065
        if deep <= 0: break
        t = t + N * deep
    return R, t

def wrist_angles(b, k, R, fore):
    """Degrees the hand is bent back (+) or towards the palm (-), and sideways, for a forearm that runs along `fore`."""
    a = unit(b.p['gripR' + k].T @ b.grip[k]); B = hand_of(b, k)['B'] if b.rig.open else np.stack([cross(a, Z), a, cross(cross(a, Z), a)], 1)      # a fist: the line from the wrist to its middle is straight
    f = (R @ B).T @ unit(fore); return float(np.degrees(np.arctan2(-f[2], f[1]))), float(np.degrees(np.arcsin(np.clip(f[0], -1, 1))))

# --- the plan: where every hand is in every frame -----------------------------------------------------------------------------------
def at_rest(b):
    J = b.rig.joints; M = np.zeros((len(J), 3, 4)); M[:, :, :3] = np.eye(3)
    for i, n in enumerate(J):
        if n.startswith('grip'): M[i, :, :3] = b.p['gripR' + n[-1]]; M[i, :, 3] = b.p['grip' + n[-1]]
    return M

FAMILY = dict(thigh=('thigh',), shin=('shin', 'thigh'), foot=('foot',), pelvis=('pelvis', 'thigh'), chest=('chest', 'pelvis'), head=('head',), upper=('upper',), fore=('fore',), grip=('grip',))
def rest_place(b, c, k):
    """For a hand k: point on the resting skin, way out, fingers, in the axes of the bone; and the bone."""
    a, e, bone, at, way, fingers = PLACES[c['place']]; side = c['side'] or (OTHER[k] if c['place'] in ARM else k); sd = SD[side]; p = b.p; S = b.h / 1.82; at = at if c['at'] is None else at; foot = p['ankle' + side] * V(1, 0, 1)
    own = dict(waist=p['waist'], neck=p['neck'], hips=p['hips'], crown=p['neck'] + V(0, .30, .02) * S, ball=foot + V(0, .03 * S, b.ball[2] - p['ankleR'][2]), tip=foot + V(sd * .01, .022 * S, b.toe - p['ankleR'][2]))
    A, E = (own[n] if n in own else p[n + side] for n in (a, e)); m = lambda v: unit(V(*v) * V(sd, 1, 1)); d = m(c['way'] or way); f = m(c['fingers'] or fingers); o = A + (E - A) * (at if c['at'] is None else c['at']) + V(sd * c['x'] * S, .04 * S if c['place'] in ('hip', 'glute') else 0, 0)
    sk = surface_of(b); M = at_rest(b); q, n = sk.pose(M); family = FAMILY[bone.rstrip('012')]; keep = sk.part(family, side) if family[0] in ('thigh', 'shin', 'foot', 'upper', 'fore', 'grip') else sk.part(family)
    v = q - o; along = v @ d; hit = keep & (along > 0) & (np.linalg.norm(v - np.outer(along, d), axis=1) < .012) & (n @ d > .1); assert hit.any(), f"no skin at {c['place']} {c['at']} {c['way']}"
    p = o + d * along[hit].max(); N = unit(n[keep & (np.linalg.norm(q - p, axis=1) < .028)].mean(0)); N = d if c['place'] == 'toetips' else N; name = bone if bone in ('pelvis', 'chest', 'head') else bone + side; at = b.rig.joints.index(name); R, t = M[at][:, :3], M[at][:, 3]
    return R.T @ (p - t), R.T @ N, R.T @ f, at

def contacts(g): return {k: c if isinstance(c, (list, tuple)) else [c] for k, c in g['hands'].items() if c and k != 'both'}
def in_order(lists):
    """The hand that lies on the other arm comes last."""
    return sorted((k for k in 'LR' if k in lists), key=lambda k: any(c['kind'] == 'body' and c['place'] in ARM for c in lists[k]))
def weight(c, t):
    """How far the hand is on its place at the time t."""
    if c['when'] is None: return 1.
    a, b_, d, e = c['when']; t = a + (t - a) % 1; return float(smooth((t - a) / max(1e-6, b_ - a)) if t < b_ else 1. if t <= d else smooth((e - t) / max(1e-6, e - d)) if t < e else 0.)

GRID = np.arange(-180, 180, 12)
def arm_cost(b, k, sh, G, el, body, prefer):
    """For every turn of the elbow about the line from shoulder to wrist, from the direction `el`: how bad the wrist is and how far the arm is in the body."""
    R, t = G; Q = R @ b.p['gripR' + k].T; wrist = t - Q @ b.grip[k]; ax = unit(wrist - sh); r0 = unit(el - ax * (el @ ax)); r1 = cross(ax, r0); out = np.zeros(len(GRID)); es = []
    for j, g in enumerate(np.radians(GRID)):
        pole = r0 * np.cos(g) + r1 * np.sin(g); e, tw = b.arm_at(k, sh, t, Q, pole)[::2]; ext, dev = wrist_angles(b, k, R, wrist - e); es.append(e)
        out[j] = (max(0, abs(dev) - 12) / 9) ** 2 + (max(0, abs(ext) - 45) / 10) ** 2 + (max(0, -tw, tw - 180) / 15) ** 2 + (GRID[j] / prefer) ** 2
    q, n = body; near = np.linalg.norm(q - (sh + wrist) / 2, axis=1) < .42
    if near.any():
        pts = np.concatenate([[sh + (e - sh) * f for f in (.6, .8, 1.)] + [e + (wrist - e) * f for f in (.2, .4, .6, .8)] for e in es]); s = distance(pts, q[near], n[near])[0].reshape(len(es), -1)
        out += ((np.maximum(0, np.array([.047, .045, .042, .05, .047, .04, .034]) - s) / .018).clip(0, 6) ** 2).sum(1)
    return out

def around_loop(v, w0):
    """Smoothed over the closed loop."""
    ker = np.hanning(2 * w0 + 3)[1:-1]; ker /= ker.sum(); return sum(ker[x + w0] * np.roll(v, x, 0) for x in range(-w0, w0 + 1))

def plan(self, Ms, Ws):
    """The place of every contact in the axes of its bone, frame by frame, and the elbows."""
    b, n, S = self.b, self.n, self.S; sk = surface_of(b); lists = contacts(self.g); arms = in_order(lists); done = [k for k in 'LR' if k not in lists]; skins = [None] * n
    def surface(i):
        if skins[i] is None: skins[i] = sk.pose(Ms[i])
        return skins[i]
    for k in arms:
        sd = SD[k]; solid = ~(sk.arm[k] | sk.upper[k])
        for o in 'LR':
            if o != k and o not in done: solid &= ~sk.arm[o]
        thin = np.nonzero(solid)[0][::7]; sh = [Ws[i]['shoulder' + k] for i in range(n)]; el = [unit(Ws[i]['pose']['hands'][k][2]) for i in range(n)]; h = hand_of(b, k); m = lambda v: V(*v) * V(sd, 1, 1)
        wrist_of = lambda G: G[1] - G[0] @ b.p['gripR' + k].T @ b.grip[k]; clear = lambda i: tuple(x[thin] for x in surface(i))
        for number, c in enumerate(lists[k]):
            if c['kind'] == 'fist': continue
            W = np.array([weight(c, i / n) for i in range(n)]); held = np.nonzero(W >= 1)[0]; held = held if len(held) else np.array([W.argmax()]); prefer = c.get('elbow', 55); way = Ws[0]['pose']['chest'].T
            if len(held) < n and held[0] == 0: cut = np.nonzero(np.diff(held) > 1)[0]; held = np.roll(held, -(cut[0] + 1)) if len(cut) else held      # in the order of time, also over the end of the loop
            if c['kind'] == 'body':
                hit, N0, f0, at = rest_place(b, c, k)
                def base(i): return Ms[i][at][:, :3], Ms[i][at][:, 3]
                def ask(i): R, t = base(i); return R @ hit + t, unit(R @ N0), R @ f0
                def dist(i, p): q, d = surface(i); near = solid & (np.linalg.norm(q - p, axis=1) < .24); q, d = q[near], d[near]; return lambda x: distance(x, q, d)
            else:
                at = None
                def base(i): return np.eye(3), V(0, 0, 0)
                def ask(i): p = c['point']; return m(p(i / n) if callable(p) else p) * S, unit(m(c['out'])), m(c['fingers'])
                def dist(i, p): N = ask(i)[1]; return lambda x: ((x - p) @ N, np.tile(N, (len(x), 1)))
            if c['kind'] == 'forearm':      # the elbow goes where the upper arm meets the plane, the palm lies in line with it
                G, pole = [], []
                for i in range(n):
                    p, N, f = ask(i); f = unit(f - N * (f @ N)); o = p + N * .062 * S; far = (sh[i] - o) @ N; foot = sh[i] - N * far; r = b.upper ** 2 - far ** 2; E = foot + unit(o - foot) * np.sqrt(r) if r > 0 else sh[i] - N * np.sign(far) * b.upper
                    R = turn_hand(b, k, f, N); g = R @ b.p['gripR' + k].T @ b.grip[k]; up = (p - R @ h['o'] - N * .002 - g - E) @ N; wrist = E + N * up + f * np.sqrt(b.fore ** 2 - up ** 2); G.append((R, wrist + g)); pole.append(Ws[i]['pose']['chest'].T @ unit(E - sh[i]))
                self.forge_plan[k, number] = dict(bone=None, rel=G, pole=pole); continue
            def start(i, a): p, N, f = ask(i); R = turn_hand(b, k, rot(N, a) @ unit(f), N); return R, p - R @ h['o'] + N * .004
            some = sorted({int(held[int(x)]) for x in np.linspace(0, len(held) - 1, 4)}); mid = int(held[len(held) // 2])
            p, N, _ = ask(mid); Rb, tb = base(mid); best = np.inf, 0, 0
            lift = .045 if c['kind'] == 'body' and any((np.linalg.norm(surface(mid)[0][sk.part(('grip',), o)] - p, axis=1) < .09).any() for o in done if o != k) else 0      # over the other hand, not into it
            for a in np.arange(-c['spin'], c['spin'] + 1, 10) if c['spin'] else [0]:      # the turn on the skin that keeps the wrist straight and the palm down
                R, t = start(mid, a); R, t = lay(b, k, R, t + N * lift, N, dist(mid, p)); on_bone = Rb.T @ R, Rb.T @ (t - tb); v = (a / (1.5 * c['spin'] + 1)) ** 2 + (1000 * np.median(np.abs(dist(mid, p)(h['q'][h['kind'] == 1] @ R.T + t)[0])) / 5) ** 2
                for x in some: B, o = base(x); v += arm_cost(b, k, sh[x], (B @ on_bone[0], B @ on_bone[1] + o + (ask(x)[0] - p if at is None else 0)), el[x], clear(x), prefer).min() / len(some)
                if v < best[0]: best = v, R, t
            _, R, t = best; Rb, tb = base(mid); common = Rb.T @ R, Rb.T @ (t - tb); D = np.zeros((n, 6))
            if at is not None and c.get('follow', True):      # skin near a joint moves over the bone
                for i in held: Rb, tb = base(i); p, N, _ = ask(i); R, t = lay(b, k, Rb @ common[0], Rb @ common[1] + tb, N, dist(i, p), .5, 10); D[i] = np.r_[turn_vec(Rb.T @ R @ common[0].T), Rb.T @ (t - tb) - common[1]]
            elif at is None:
                for i in range(n): D[i, 3:] = ask(i)[0] - ask(mid)[0]
            near = held[np.abs((np.arange(n)[:, None] - held[None] + n / 2) % n - n / 2).argmin(1)] if at is not None else np.arange(n); D = D[near]; D = around_loop(D, max(2, n // 24)) if at is not None else D
            rel = [(vec_turn(D[i][:3]) @ common[0], common[1] + D[i][3:]) for i in range(n)]
            def world(i): Rb, tb = base(i); return Rb @ rel[i][0], Rb @ rel[i][1] + tb
            cost = np.array([arm_cost(b, k, sh[i], world(i), el[i], clear(i), prefer) if W[i] > 0 else np.zeros(len(GRID)) for i in range(n)])      # the cheapest smooth way of the elbow over the loop
            gap = np.abs(GRID[:, None] - GRID[None]); jump = .35 * (np.minimum(gap, 360 - gap) / 12.) ** 2 * n / 40; score = np.zeros(len(GRID)); back = []; path = np.zeros(2 * n, int)
            for i in range(2 * n): v = score[:, None] + jump; back.append(v.argmin(0)); score = v.min(0) + cost[i % n]; score -= score.min()
            x = int(score.argmin())
            for i in range(2 * n - 1, -1, -1): path[i] = x; x = back[i][x]
            g = np.radians(GRID[path[n // 2: n // 2 + n]]); g = np.roll(np.stack([np.cos(g), np.sin(g)], 1), n // 2, 0); g = around_loop(g, max(2, n // 12)); pole = []
            for i in range(n): ax = unit(wrist_of(world(i)) - sh[i]); r0 = unit(el[i] - ax * (el[i] @ ax)); pole.append(Ws[i]['pose']['chest'].T @ unit(r0 * g[i, 0] + cross(ax, r0) * g[i, 1]))
            self.forge_plan[k, number] = dict(bone=at, rel=rel, pole=pole)
        done.append(k)
        if k != arms[-1]:      # the other hand may lie on this one
            for i in range(n): pose = {**Ws[i]['pose'], 'hands': dict(Ws[i]['pose']['hands']), 'shoulders': dict(Ws[i]['pose']['shoulders'])}; place(self, i, pose, (k,)); Ms[i], w = b.solve(pose); w['pose'] = pose; Ws[i] = w; skins[i] = None

def still(Q): return lambda axis: Q

def place(self, i, out, arms='LR'):
    """Puts the hands of a made pose on their places."""
    b, n = self.b, self.n; lists = contacts(self.g); J = b.rig.joints; C = out['chest']
    for k in in_order(lists):
        for number, c in enumerate(lists[k] if k in arms else ()):
            w = weight(c, i / n); q = self.forge_plan.get((k, number)); from_ = b.p['gripR' + k]
            if w <= 0 or q is None and c['kind'] != 'fist': continue
            M, ws = b.solve(out); G = M[J.index('grip' + k)]; grip, _, el = out['hands'][k]
            if c['kind'] == 'fist':
                fa = unit(ws['wrist' + k] - ws['elbow' + k]); thumb = X * SD[k]; th = G[:, :3] @ thumb if c['fingers'] is None else V(*c['fingers']) * V(SD[k], 1, 1); th = unit(th - fa * (th @ fa)); a0 = unit(from_.T @ b.grip[k]); t0 = unit(thumb - a0 * (a0 @ thumb))
                R = np.stack([fa, th, cross(fa, th)], 1) @ np.stack([a0, t0, cross(a0, t0)], 1).T; out['hands'][k] = grip, still(flow_.blend(G[:, :3], R, w) @ from_.T), el; continue
            R, t = q['rel'][i]; pole = C @ q['pole'][i]
            if q['bone'] is not None: B = M[q['bone']]; R, t = B[:, :3] @ R, B[:, :3] @ t + B[:, 3]
            if w < 1: off = R @ hand_of(b, k)['B'][:, 2]; R = flow_.blend(G[:, :3], R, w); t = G[:, 3] + (t - G[:, 3]) * w + off * c.get('lift', .04) * self.S * 4 * w * (1 - w); pole = unit(unit(el) * (1 - w) + pole * w)      # comes down on the place, not along it
            put(self, i, out, k, R, t, w, pole)
    c = self.g['hands'].get('both'); w = weight(c, i / n) if c and arms == 'LR' else 0
    if w > 0:
        M, _ = b.solve(out); mid = (out['hands']['L'][0] + out['hands']['R'][0]) / 2; u = unit(C @ V(*c['way'])); x = C @ X; x = unit(x - u * (x @ u)); f = np.radians(c['angle']); s, S = np.sin(f), np.cos(f)
        for k in 'LR':
            h = hand_of(b, k); inward = -SD[k] * x; R = turn_hand(b, k, u * S + inward * s, u * s - inward * S); knuckle = h['root']; t = mid - R @ knuckle + cross(u, x) * SD[k] * .006
            G = M[J.index('grip' + k)]; put(self, i, out, k, flow_.blend(G[:, :3], R, w), G[:, 3] + (t - G[:, 3]) * w, w, out['hands'][k][2])
    return out

def put(self, i, out, k, R, t, w, pole):
    """Gives hand k its place; the shoulder follows the arm that is there now."""
    b = self.b; C = out['chest']; Q = R @ b.p['gripR' + k].T; out['hands'][k] = t, still(Q), pole; u = self.last.get((i, k))
    if u is not None: s = self.shift(SD[k], u, C, self.P[i]['sh' + k]) + self.girdle.get((i, k), 0); s0 = out['shoulders'].get(k, 0); out['shoulders'][k] = s0 + (s - s0) * w
    sh = out['hips'] + out['pelvis'] @ (b.p['waist'] - b.p['hips']) + C @ (b.p['shoulder' + k] - b.p['waist'] + out['shoulders'][k]); self.miss[i, k] = max(0., float(np.linalg.norm(t - Q @ b.grip[k] - sh)) - b.arm)

def part_fists(self, out):
    """Two fists that hold a strap side by side do not go into each other."""
    f = [c[0] for c in contacts(self.g).values() if c[0]['kind'] == 'fist']
    if len(f) < 2: return
    (a, q, e), (a2, q2, e2) = out['hands']['L'], out['hands']['R']; d = a2 - a; need = f[0]['apart'] * self.S - np.linalg.norm(d)
    if need > 0: v = unit(d + out['chest'] @ X * .02) * need / 2; out['hands']['L'], out['hands']['R'] = (a - v, q, e), (a2 + v, q2, e2)

_run = flow_.Flow.run
def run(self):
    if not self.g.get('hands'): return _run(self)
    if not hasattr(self, 'forge_plan'):
        own = dict(self.arm); lists = contacts(self.g); taken = [k for k in lists if any(c['kind'] != 'fist' for c in lists[k])]
        if self.g['hands'].get('both') or any(c['kind'] == 'body' and c['place'] in ARM for v in lists.values() for c in v): taken = 'LR'
        below = type(self).pose; self.forge_on = False
        def pose(i, hips):
            now, self.arm = self.arm, own
            try: out = below(self, i, hips)
            finally: self.arm = now
            if self.forge_on: part_fists(self, out); place(self, i, out)
            return out
        self.pose = pose; self.arm = {k: 'head' if k in taken else own[k] for k in 'LR'}      # 'head': the library does not push or turn this arm afterwards
        self.forge_plan = {}; Ms, Ws, _ = _run(self)
        for _ in range(2): self.forge_plan = {}; self.forge_on = False; plan(self, list(Ms), list(Ws)); self.forge_on = True; Ms, Ws, _ = _run(self)
    return _run(self)
flow_.Flow.run = run

# --- measuring ---------------------------------------------------------------------------------------------------------------------
def measure(ex, sex='male', every=1):
    """Numbers of a built clip for its contacts, over all frames while a hand lies: lines of text."""
    from check import read
    from body import Body
    h, a = read(ROOT / f"data/clips/{ex['id']}-{sex}.bin"); b = Body(Rig(h['rig'])); J = b.rig.joints; M = a('good').reshape(-1, len(J), 3, 4).astype(float)[:-1]; n = len(M); S = b.h / 1.82; sk = surface_of(b); lists = contacts(ex['spec']['modes']); lines = []
    skins = {i: sk.pose(M[i]) for i in range(0, n, every)}; joint = lambda name, i, p: M[i][J.index(name)][:, :3] @ p + M[i][J.index(name)][:, 3]; move = None
    R = lambda v: f'{np.min(v):.0f}..{np.max(v):.0f}'; worst = lambda v, at: f'{np.max(v):.1f} at {at[int(np.argmax(v))]:.2f}'
    for k in 'LR':
        hand = hand_of(b, k); g = J.index('grip' + k); fore = {i: unit(joint('fore0' + k, i, b.p['wrist' + k]) - joint('fore0' + k, i, b.p['elbow' + k])) for i in skins}; bend = {i: wrist_angles(b, k, M[i][g][:, :3], fore[i]) for i in skins}
        for c in lists.get(k, [None]):
            on_ = [i for i in skins if c is None or weight(c, i / n) >= 1]
            if not on_: continue
            if c is None or c['kind'] == 'fist': lines.append(f"  {k} {('laced' if ex['spec']['modes'].get('hands', {}).get('both') else 'free') if c is None else 'fist'}: wrist back/forward {R([bend[i][0] for i in on_])}, sideways {R([bend[i][1] for i in on_])}"); continue
            on_away = max(np.linalg.norm(joint('chest', i, b.p['shoulder' + k]) - joint('fore0' + k, i, b.p['wrist' + k])) for i in on_) / b.arm
            palm, tips = (hand['kind'] == 1) & ~hand['tip'], (hand['kind'] == 1) & hand['tip']; rows, fs = [], []
            solid = ~(sk.arm[k] | sk.upper[k])
            for i in on_:
                p = hand['q'] @ M[i][g][:, :3].T + M[i][g][:, 3]
                if c['kind'] == 'body': q, m = skins[i]; near = solid & (np.linalg.norm(q - p.mean(0), axis=1) < .26); d = distance(p, q[near], m[near])[0]
                else: # the clip is moved along z over the middle of the floor: found again from the hand itself, so a plane tells how flat it lies
                    N = unit(V(*c['out']) * V(SD[k], 1, 1)); pt = c['point']; pt = V(*(pt(i / n) if callable(pt) else pt)) * V(SD[k], 1, 1) * S; d = (p - pt) @ N
                    if abs(N[2]) > .05: d = d + .003 - np.percentile(d[hand['kind'] == 1], 25)
                    if c['kind'] == 'forearm': f = sk.part(('fore',), k); e = joint('fore0' + k, i, b.p['elbow' + k]); s = (skins[i][0][f] - pt) @ N; s = s if abs(N[2]) <= .05 else s + .003 - np.percentile(((p - pt) @ N)[hand['kind'] == 1], 25); al = (skins[i][0][f] - e) @ fore[i] / b.fore; fs.append([s[(al > u) & (al < u + .25)].min() * 1000 for u in (0, .25, .5, .75)])
                pads = d[hand['kind'] == 1]; rows.append([1000 * np.median(np.abs(d[palm])), 1000 * np.median(np.abs(d[tips])), -1000 * np.partition(d, 2)[2], 100 * (np.abs(pads) < .005).mean()])
            r = np.array(rows); t = [i / n for i in on_]; what = c.get('place') or c['kind']; ok = r[:, 0].max() < 5.5 and r[:, 1].max() < 7 and r[:, 2].max() < 9; e, s = np.array([bend[i] for i in on_]).T; ok &= abs(e).max() < 62 and abs(s).max() < 26
            lines.append(f"  {k} {what}: {'ok ' if ok else 'LOOK'} gap of the palm {worst(r[:, 0], t)}, of the fingers {worst(r[:, 1], t)}, deepest {worst(r[:, 2], t)} mm, touching {r[:, 3].min():.0f}..{r[:, 3].max():.0f} %; wrist back/forward {R(e)}, sideways {R(s)}{'; ARM AT FULL LENGTH, bring the trunk nearer' if on_away > 1.03 else ''}")
            if fs: f = np.array(fs); lines.append('     forearm off the plane, elbow to wrist (mm): ' + ' '.join(R(f[:, j]) for j in range(4)))
    far, deep = [], []
    for i in skins:
        q, m = skins[i]; A, B = sk.part(('grip',), 'L'), sk.part(('grip',), 'R'); d = distance(q[A], q[B], m[B])[0]; far.append(1000 * d.min()); deep.append(-1000 * min(0, np.partition(d, 3)[3]))
    lines.append(f"  hand against hand: nearest {min(far):.0f} mm" if min(far) > 0 else f"  hand against hand: they touch, {max(deep):.0f} mm in each other at {list(skins)[int(np.argmax(deep))] / n:.2f}{'  LOOK' if max(deep) > 11 else ''}")
    return [f"{ex['id']} ({h['rig']}, {n} frames)"] + lines

if __name__ == '__main__':
    import importlib, lib
    for f in sorted((ROOT / 'motions/sets').glob('*.py')):
        n = len(lib.ALL); importlib.import_module('sets.' + f.stem)
        for e in lib.ALL[n:]: e.setdefault('set', f.stem)
    from sets.forge_hands import measure as measure_
    for e in lib.ALL:
        if e['id'] in sys.argv[1:] or not sys.argv[1:] and e['spec']['modes'].get('hands'): print('\n'.join(measure_(e)))
