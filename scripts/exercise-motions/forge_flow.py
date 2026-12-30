"""Whole practices shown as one short flow on a mat: sun salutation (yoga), side kickthroughs (Animal Flow), half-kneeling hip
mobility flow, and two dynamic drills (knee hug into a reverse lunge). Each pose is written in the room (hips, trunk, palms and
ankles on the floor), so what carries weight stays put; every frame is computed here and handed to the engine as a key."""
import numpy as np
from lib import ex
from body import V, unit, pitch, yaw, roll
from rig import Rig
from sets.forge_hands import on as hand_on, free, hand_rig

# the male body in metres; the engine scales them for the other one
_r = Rig('body-palm-male')
_ankle = V(.145, .085, -.066)
_foot = _r.rest[_r.weight[:, _r.joints.index('footR')] > .5] - _ankle
_toe, _heel = _foot[:, 2].max() + _ankle[2], _foot[:, 2].min() + _ankle[2]
TIP = V(_ankle[0], .004, _toe) - _ankle
BALL = V(_ankle[0], .004, _heel + .74 * (_toe - _heel)) - _ankle
FLOOR = .012
HIPJ, THIGH, SHIN = .092, .4274, .4459

def foot_rot(th, psi): return yaw(psi) @ pitch(th)

def toes(x, z, th, psi=0, lift=0.):
    """A foot whose toe end is at (x, z) on the mat, the heel raised th degrees."""
    return (V(x, lift, z), th, psi)

def ankle(foot):
    """Where the ankle of such a foot is: its lowest skin lies on the mat, `lift` above it."""
    (x, lift, z), th, psi = foot; F = foot_rot(float(th), float(psi)); a = V(x, 0, z) - F @ TIP * V(1, 0, 1)
    return V(a[0], FLOOR - (_foot @ F.T)[:, 1].min() + lift, a[2])

def toes_at(a, th, psi=0):
    """The foot whose ankle is over (a.x, a.z), standing on the mat."""
    t = V(a[0], 0, a[2]) + foot_rot(th, psi) @ TIP * V(1, 0, 1)
    return toes(t[0], t[2], th, psi)

def on_ball(b, th, psi=0):
    """The foot that stands on the ball of the foot at b (x, z), whatever way it is turned."""
    t = V(b[0], 0, b[1]) + foot_rot(float(th), float(psi)) @ (TIP - BALL) * V(1, 0, 1)
    return (V(t[0], 0, t[2]), th, psi)

def ball_of(foot):
    (x, _, z), th, psi = foot; b = V(x, 0, z) - foot_rot(float(th), float(psi)) @ (TIP - BALL) * V(1, 0, 1); return (b[0], b[2])

def trunk(k): return yaw(k['turn']) @ pitch(k['lean']) @ roll(k['pside'])

def smooth(t): return t * t * (3 - 2 * t)

def pose(hips, lean, hands, feet, bend=0, turn=0, pside=0, side=0, nod=0, twist=0, el=((.5, 0, -1), (.5, 0, -1))):
    """hands: per side (x, y above the mat, z, fingers inwards, on the floor 1 or free 0, free place from the shoulder, its thumb).
    feet: per side ((ankle, heel up, toes yaw), knee pole). Sides are in the order L (-x), R (+x). All in the room."""
    return dict(hip=V(*hips), lean=lean, bend=bend, turn=turn, pside=pside, side=side, nod=nod, twist=twist, hands=hands, feet=feet, el=el)

def mixed(a, b, t):
    if isinstance(a, (tuple, list)): return tuple(mixed(x, y, t) for x, y in zip(a, b))
    if isinstance(a, dict): return {n: mixed(a[n], b[n], t) for n in a}
    return np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t

def key(q):
    Y_ = yaw(q['turn']).T; out = dict(hip=tuple(q['hip']), **{n: float(q[n]) for n in ('lean', 'bend', 'turn', 'pside', 'side', 'nod', 'twist')})
    for sd, k, hand, (foot, knee), el in zip((-1, 1), 'LR', q['hands'], q['feet'], q['el']):
        x, y, z, hy, fl, h, th = hand; m = V(sd, 1, 1)
        out.update({f'hw{k}': (float(x), float(y) + FLOOR, float(z)), f'hy{k}': float(hy), f'fl{k}': float(fl), f'h{k}': tuple(Y_ @ V(*h) * m), f'th{k}': tuple(Y_ @ unit(V(*th)) * m),
                    f'el{k}': tuple(Y_ @ unit(V(*el)) * m), f'ak{k}': tuple(ankle(foot)), f'ft{k}x': float(foot[1]), f'ps{k}': float(foot[2]), f'kn{k}': tuple(Y_ @ unit(V(*knee)) * m)})
        if 'arm' in q:      # free arms by angles: swung forward flex degrees from hanging, spread out, elbow bent eb, shoulder raised up
            flex, out_, eb, up = (float(v) for v in q['arm']); a = np.radians(flex); side = .45 + 2.2 * smooth(np.clip((flex - 70) / 90, 0, 1))      # raised arms: elbows outwards, as the library's presses, or the chest skin tears
            out.update({f'u{k}': (out_, -np.cos(a), np.sin(a)), f'el{k}': (side, -np.sin(a), -np.cos(a)), f'eb{k}': eb, f'tw{k}': 84., f'sh{k}': (0, up, 0)})
    return out

def step(k, sw, p):
    F = foot_rot(float(p[f'ft{k}x']), float(p[f'ps{k}'])); b = p['b']; mid = .5 * (b.toe + b.heel); a = b.p['ankle' + k]
    at = V(*p[f'ak{k}']) * p['S'] - F @ (a * V(0, 1, 1) - V(0, .003, mid))
    return at, F @ V(0, 1, 0), F @ V(0, 0, 1)

def flow(id, name, muscle, stations, sec, camera, mat=None, lifts=(), tweak=None, **kw):
    """stations: (second, pose), the last pose again at the end. lifts: (from, to, what, side 0/1, height): a hand or foot in the air on its way."""
    N = 144; keys = []
    for i in range(N):
        t = i * sec / N; j = max(q for q in range(len(stations)) if stations[q][0] <= t); (t0, a), (t1, b) = stations[j], stations[j + 1]
        x = (t - t0) / (t1 - t0); q = mixed(a, b, smooth(x))
        if tweak: tweak(t, q)
        q['nod'] = q['nod'] + 1.2 * np.sin(2 * np.pi * 3 * i / N)
        k = key(q)
        for u0, u1, what, s, h, *early in lifts:      # early: off the floor before it travels, so that nothing drags
            if u0 < t < u1:
                u = (t - u0) / (u1 - u0); up = h * (np.sin(np.pi * u) if early else np.sin(np.pi * smooth(u)) ** 2); n = f'hw{"LR"[s]}' if what == 'hand' else f'ak{"LR"[s]}'
                k[n] = (k[n][0], k[n][1] + up, k[n][2])
        keys.append(k)
    ex(name, muscle, keys, sec, None, dict(fo=0, fp=0), id=id, flow=True, root='fix', palm=True, leg='on', step=step, stiff=True, touch=True,
       camera=camera, gear=mat and (lambda g: g.mat(*mat)), **{'rig': 'palm-flat', 'arm': 'mix', **kw})

def on(x, z, hy=8): return (x, 0, z, hy, 1, (.0, -.4, .2), (-1, 0, 0))

# --- yoga: downward dog, the feet step back one after the other, plank, upward dog, push back, step in ------------------------
ZF, ZH = -1.05, .36          # toe ends behind (plank and upward dog), grip of the hands: the hands never move
ZD = -.79                    # toe ends in the downward dog
def yoga_pose(hips, lean, th, bend=0, nod=0, el=(.25, 0, -1), knee=(0, -.3, 1)):
    hands = (on(.21, ZH), on(.21, ZH)); feet = tuple((toes(s * .10, ZF, th), (s * knee[0], knee[1], knee[2])) for s in (-1, 1))
    return pose(hips, lean, hands, feet, bend=bend, nod=nod, el=tuple((s * el[0], el[1], el[2]) for s in (-1, 1)))

def circles(p, r, q, s):
    """The higher point that is r from p and s from q, in the (z, y) plane."""
    d = q - p; L = np.linalg.norm(d); a = (r * r - s * s + L * L) / (2 * L); h = np.sqrt(max(0, r * r - a * a)); u = d / L; n = np.array([-u[1], u[0]])
    if n[1] < 0: n = -n
    return p + a * u + h * n

_wrist = np.array([ZH - .085, .055])
def dog(z, arm, nod):
    """Hips where the straight legs end and arms and back make one line."""
    a = ankle(toes(0, z, 12)); h = circles(_wrist, arm, np.array([a[2], a[1]]), .868); u = unit(_wrist - h)
    return yoga_pose((0, h[1], h[0]), float(np.degrees(np.arctan2(u[0], u[1]))), 12, bend=2, nod=nod, el=(.6, 0, .4), knee=(0, -.1, 1))
DOG, LONG = dog(ZD, 1.035, 12), dog(ZF, 1.035, 8)
_plank_a = ankle(toes(0, ZF, 62))
_ha = circles(np.array([_plank_a[2], _plank_a[1]]), .842, _wrist + (.0, .515), .468)
PLANK = yoga_pose((0, _ha[1], _ha[0]), 76, 62, nod=-16, knee=(0, -1, .2))
LOW = yoga_pose((0, .305, ZH - .345), 85, 122, bend=0, nod=-22, el=(.15, .2, -1), knee=(0, -1, .1))
UP = yoga_pose((0, .262, ZH - .31), 68, 168, bend=-38, nod=-20, el=(.15, 0, -1), knee=(0, -1, .1))

def steps(t, q):
    """Both feet float back together to the plank while the hips are still high, so that the legs stay straight; later each foot
    steps forward on its own time. On the way into the dog the hips keep the arms long,
    and on the way up out of the upward dog they go round the ankles, so that the legs stay straight and the knees off the mat."""
    if 7.8 < t < 9.3:
        (tip, th, psi), _ = q['feet'][0]; a = ankle((V(tip[0], 0, tip[2]), th, psi)) * V(0, 1, 1); d = q['hip'] - a; far = np.linalg.norm(d)
        u = smooth(np.clip((t - 7.8) / .25, 0, 1)) * smooth(np.clip((9.3 - t) / .25, 0, 1)); q['hip'] = q['hip'] + d / far * max(0., .866 - far) * u
    if 10.4 < t < 11.6:
        d = dog(ZF + (ZD - ZF) * smooth((t - 10.4) / 1.2), 1.035, q['nod']); q['hip'], q['lean'] = d['hip'], d['lean']
    feet = list(q['feet']); back = np.clip((t - 2.2) / .7, 0, 1)
    for i, f0 in enumerate((9.5, 10.1)):
        fwd = np.clip((t - f0) / .6, 0, 1); (tip, th, psi), knee = feet[i]
        z = ZD + (ZF - ZD) * (smooth(back) - smooth(fwd)); lift = .07 * (np.sin(np.pi * back) ** 2 + np.sin(np.pi * fwd) ** 2)
        feet[i] = ((V(tip[0], lift, z), th, psi), knee)
    q['feet'] = tuple(feet)
    if 2.0 < t < 3.9:      # the hips keep a nearly straight leg's length from the ankles
        (tip, th, psi), _ = feet[0]; a = ankle((V(tip[0], 0, tip[2]), th, psi)) * V(0, 1, 1); d = q['hip'] - a
        q['hip'] = q['hip'] + d / np.linalg.norm(d) * (.868 - .026 * smooth((t - 2.0) / 1.9) - np.linalg.norm(d))

flow('forge-yoga-flow', 'Yoga Flow', 'co', [(0, DOG), (2.0, DOG), (3.9, PLANK), (4.5, PLANK), (5.3, LOW), (5.65, LOW), (6.6, UP), (7.8, UP), (9.3, LONG), (10.4, LONG), (11.6, DOG), (12.0, DOG)],
     12.0, (1, .22, .30), (-1.33, .62), tweak=steps)

# --- Animal Flow: beast, side kickthrough to one side and the other -----------------------------------------------------------
BH = .30                     # half the distance from the toes to the knees' place
def beast():
    hands = (on(.24, .50), on(.24, .50))
    feet = tuple((toes(s * .15, -.45, 62), (s * .1, -.55, 1)) for s in (-1, 1))
    return pose((0, .565, -.02), 88, hands, feet, bend=3, nod=-22, el=((-.3, 0, -1), (.3, 0, -1)))

def kick(s):
    """The leg of side s (-1: x<0) passes under the body and shoots out to the other side; the hand of side s holds, the other one
    comes up in front of the chest. Written for s = -1 and mirrored for the other side."""
    if s > 0: return mirrored(kick(-1))
    turn = 90.; fwd = yaw(turn) @ V(0, 0, 1); left = yaw(turn) @ V(1, 0, 0)
    hips = V(-.125, .25, .07)
    shot = hips + fwd * .84 - left * .12
    kicked = toes_at(shot, -62., turn); kicked = (V(kicked[0][0], .10, kicked[0][2]), kicked[1], kicked[2])
    plant = on_ball(ball_of(beast()['feet'][1][0]), 22, turn * .55)
    guard = (.20, .35, .30, 8, 0, tuple(fwd * .31 + left * .10 + V(0, -.08, 0)), (0, 1, 0))
    return pose(hips, -14, (on(.24, .50), guard), ((kicked, (0, 1, 0)), (plant, tuple(fwd * .5 + V(0, 1, 0)))), bend=10, turn=turn, pside=25., nod=6,
                el=(tuple(V(0, -.2, .7) - fwd * .7), tuple(left + V(0, -.7, 0))))

def mirrored(q):
    """The same pose seen in a mirror: sides change places, x and every turn about the upright change sign."""
    m = lambda v: tuple(np.asarray(v, float) * (-1, 1, 1))
    hand = lambda h: (h[0], h[1], h[2], h[3], h[4], V(*m(h[5])), m(h[6]))
    foot = lambda f: (((V(*m(f[0][0]))), f[0][1], -f[0][2]), m(f[1]))
    return dict(q, hip=V(*m(q['hip'])), turn=-q['turn'], pside=-q['pside'], side=-q['side'], twist=-q['twist'], hands=(hand(q['hands'][1]), hand(q['hands'][0])),
                feet=(foot(q['feet'][1]), foot(q['feet'][0])), el=(m(q['el'][1]), m(q['el'][0])))

def passing(s, hip=(-.018, .551, -.147), lean=74, share=.49, foot=(.02, .02, 55., .043), knee=(-.84, -.018, 1.636), other=(.8, .591, .413)):
    """Half way: the hips stay high and the chest nearly level, the free hand is off the mat, the other knee steps out of the way
    and the leg comes through under the body with the knee drawn to the chest."""
    if s > 0: return mirrored(passing(-1, hip, lean, share, foot, knee, other))
    q = mixed(beast(), kick(-1), .5)
    q['hip'] = V(*hip); q['lean'] = lean; q['turn'] = 90. * share; q['pside'] = 25. * share; q['bend'] = 6.; q['nod'] = -10.
    plant = on_ball(ball_of(beast()['feet'][1][0]), 45, 90. * share * .55)
    q['feet'] = ((toes(-foot[0], foot[1], foot[2], 45. * share, foot[3]), knee), (plant, other))
    return q

def keep_reach(t, q):
    """The support shoulder stays within an arm of its planted hand, and the support foot turns on its ball."""
    for i, (a, b) in enumerate(((.9, 5.3), (6.2, 10.6))):
        if a < t < b:
            sd = (-1, 1)[i]; P = trunk(q); C = P @ roll(float(q['side'])) @ pitch(float(q['bend'])); wrist = V(sd * .215, .075, .43)
            up = P @ V(0, .145, -.005) + C @ V(sd * .193, .323, -.033)
            for _ in range(12):      # down towards the hand, but the seat stays off the mat
                d = q['hip'] + up - wrist; far = np.linalg.norm(d); q['hip'] = q['hip'] - d / far * max(0., far - .508); q['hip'][1] = max(q['hip'][1], .255)
            j = 1 - i; (_, th, psi), knee = q['feet'][j]; feet = list(q['feet']); b0 = ball_of(beast()['feet'][j][0])
            feet[j] = (on_ball(b0, th, psi), knee); q['feet'] = tuple(feet)

B, KA, KB, PA, PB = beast(), kick(-1), kick(1), passing(-1), passing(1)
flow('forge-animal-flow', 'Animal Flow', 'co', [(0, B), (.9, B), (1.7, PA), (2.6, KA), (3.6, KA), (4.5, PA), (5.3, B), (6.2, B), (7.0, PB), (7.9, KB), (8.9, KB), (9.8, PB), (10.6, B), (11.2, B)],
     11.2, (.75, .34, 1), (-.95, .85, 1.7), tweak=keep_reach,
     lifts=[(.9, 2.6, 'hand', 1, .10), (3.6, 5.3, 'hand', 1, .10), (6.2, 7.9, 'hand', 0, .10), (8.9, 10.6, 'hand', 0, .10)]
     + [(a, b, 'foot', k, .06, True) for k, t0 in ((0, .9), (1, 6.2)) for a, b in ((t0, t0 + .8), (t0 + .8, t0 + 1.7), (t0 + 2.7, t0 + 3.6), (t0 + 3.6, t0 + 4.4))])

# --- hip mobility: half kneeling sink, the front leg opens to the side, rock back, and in again -------------------------------
KNEE = V(-.13, .068, -.12)   # the knee that stays on the mat
BACK = toes_at(KNEE - V(0, 0, SHIN), 168.)
def hipflow(dz, lean, front, fpole, hands, lift_y=None, x=None, turn=0, ky=0.):
    """dz: how far the hips are in front of the kneeling knee; the height follows from the thigh."""
    hx = KNEE[0] + HIPJ if x is None else x
    dx = hx - HIPJ - KNEE[0]; y = KNEE[1] + np.sqrt(THIGH ** 2 - dz ** 2 - dx ** 2)
    hips = V(hx, y + ky, KNEE[2] + dz)
    knee_l = tuple(KNEE + V(0, ky, 0) - (hips + V(-HIPJ, 0, 0) + ankle(BACK)) / 2)
    return pose(hips, lean, hands, ((BACK, knee_l), (front, fpole)), nod=-lean * .5, el=((-.5, -1, -.2), (.5, -1, -.2)))

def ready(s): return (.17, .74, .2, 0, 0, (0, -.22, .32), (-s, 0, .15))      # palms down, thumbs in, as they will land
PRAY = (ready(-1), ready(1))
front_in = toes_at(V(.12, 0, .37), 0.)
front_side = toes_at(V(.74, 0, -.08), 0., 12.)
HIP_ON = free(10. / 12, 11.2 / 12, 1 + 4.3 / 12, 1 + 5.55 / 12)
A = hipflow(.02, 0, front_in, (.0, .3, 1), PRAY)
S_ = hipflow(.23, -3, front_in, (.0, .3, 1), PRAY)
O = hipflow(.02, 2, front_side, (.1, 1, .25), PRAY, x=-.03)
floor_hands = tuple(on(.17, .40)[:6] + ((-s, 0, .15),) for s in (-1, 1))
O2 = hipflow(.0, 80, front_side, (.0, 1, .2), floor_hands, x=-.03)
R_ = hipflow(-.355, 88, front_side, (.0, 1, .15), floor_hands, x=-.01, ky=.075)
flow('forge-hip-mobility', 'Hip Mobility Flow', 'g ad hf', [(0, A), (.5, A), (1.7, S_), (2.5, S_), (3.4, A), (4.6, O), (5.8, O2), (7.5, R_), (8.5, R_), (9.6, O2), (10.6, O), (11.75, A), (12.0, A)],
     12.0, (.55, .30, 1), (-.75, .65, 1.8), lifts=[(3.4, 4.6, 'foot', 1, .09, True), (10.6, 11.75, 'foot', 1, .09, True)],
     hands=dict(L=hand_on('belly', at=.9, way=(1, 0, .15), fingers=(-.25, -.15, 1), when=HIP_ON), R=hand_on('belly', at=1.0, way=(.8, 0, -.6), fingers=(-.2, -.3, 1), lift=.2, when=HIP_ON)))      # half kneeling: waist and front thigh

# --- dynamic stretching: knee hug, the same leg steps back into a lunge with the arms overhead; then the other side -----------
def foot_at(a, th=0., psi=0.):
    """The foot whose ankle is at a; without a height it stands on the floor (there is no mat here)."""
    f = toes_at(a, th, psi); lift = -FLOOR if a[1] is None else a[1] - ankle(f)[1]
    return (V(f[0][0], lift, f[0][2]), th, psi)

def drill(hips, lean, left, right, arms, nod=0, bend=0):
    """left, right: (ankle, heel up) of the side x<0 and x>0. arms: (swung forward, spread, elbow bend, shoulder raised), see key()."""
    hands = tuple((0, 0, 0, 0, 0, V(0, -.5, .1), (0, 0, 1)) for s in (-1, 1))
    feet = tuple((foot_at((s * a[0], a[1], a[2]), th, s * 6), (s * (.35 if a[1] and a[1] > .5 else .05), 0, 1)) for s, (a, th) in zip((-1, 1), (left, right)))
    return dict(pose(hips, lean, hands, feet, bend=bend, nod=nod), arm=V(0, 0, 0) if arms is None else np.array(arms, float))

DOWN = (2, .22, 10, 0)
REACH = (168, .16, 6, .025)
FRONT_ = (62, .42, 55, 0)      # waiting out in front until the knee is up
ON = ((.10, None, -.066), 0.)
STAND = drill((0, .948, -.015), 1, ON, ON, DOWN)
def sided(k, hips, lean, moving, standing, arms, **kw):
    """k: the side that works, 0 x<0 or 1."""
    two = [standing, standing]; two[k] = moving; return drill(hips, lean, two[0], two[1], arms, **kw)
def hug(k): s = (-1, 1)[k]; return sided(k, (-s * .055, .95, -.035), 15, ((.125, .82, .25), 25.), ON, FRONT_, bend=10)
def lunge(k): s = (-1, 1)[k]; return sided(k, (0, .60, -.40), 3, ((.11, None, -.95), 68.), ON, REACH, nod=-4)

def step_wide(t, q):
    """The foot that steps back or in goes round the standing leg."""
    for k, t0 in ((0, 0), (1, 6)):
        for a, b in ((t0 + 2.3, t0 + 3.8), (t0 + 4.5, t0 + 5.8)):
            if a < t < b:
                feet = list(q['feet']); (tip, th, psi), knee = feet[k]; feet[k] = ((tip + V((-1, 1)[k] * .06 * np.sin(np.pi * (t - a) / (b - a)) ** 2, 0, 0), th, psi), knee); q['feet'] = tuple(feet)

def round_shin(hand, leg, t0):
    """The hand of the leg's side takes the shin lower and from outside, the other one higher and from the front."""
    own = hand == leg
    return hand_on('shin', 'LR'[leg], at=.37 if own else .22, way=(.8, 0, .7) if own else (.1, 0, 1), fingers=(-1, 0, 0) if own else (1, -.2, 0), spin=40, elbow=30,
                   when=free((t0 + .7) / 12, (t0 + 1.55) / 12, (t0 + 2.05) / 12, (t0 + 2.95) / 12))
flow('forge-dynamic-stretching', 'Dynamic Stretching', 'co', [(0, STAND), (.3, STAND), (1.5, hug(0)), (2.3, hug(0)), (3.8, lunge(0)), (4.5, lunge(0)), (5.8, STAND),
     (6.3, STAND), (7.5, hug(1)), (8.3, hug(1)), (9.8, lunge(1)), (10.5, lunge(1)), (11.8, STAND), (12.0, STAND)], 12.0, (1, .18, .65), arm='fk', tweak=step_wide,
     lifts=[(a, b, 'foot', k, h, True) for k, t0 in ((0, 0), (1, 6)) for a, b, h in ((t0 + .3, t0 + 1.5, .04), (t0 + 2.3, t0 + 3.8, .09), (t0 + 4.5, t0 + 5.8, .13))],
     rig=hand_rig('lay', overhead=True), hands=dict(L=[round_shin(0, 0, 0), round_shin(0, 1, 6)], R=[round_shin(1, 0, 0), round_shin(1, 1, 6)]))
