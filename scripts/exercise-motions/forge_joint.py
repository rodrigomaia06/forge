"""Joint circles and mobility flows. Circles are exact: every clip is sampled densely from a function of the time, one whole number of
turns per loop, so there is no stop at the seam. Where a hand has to follow something that the key poses cannot say (fingers on the
own shoulders, a wrist that turns in a cone, hands on a wall with their backs) the mode `mine` sets the hand after the library's pose."""
from lib import *
import numpy as np
import flow as flow_
from body import V, X, Y, Z, unit, cross, rot
from gear import BAND
from sets.forge_props import wall
from sets.forge_hands import PLACES, on, side_wall_at, hand_rig, hand_of, turn_hand, still

PLACES['flank'] = ('waist', 'neck', 'chest', .10, (1, 0, -.35), (0, -.4, 1))     # the side of the waist, which a moving thigh leaves alone

TAU = 2 * np.pi
def smooth(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)
def dense(f, n=72): return [f(j / n) for j in range(n)]
def v3(*v): return tuple(float(x) for x in v)

if not hasattr(flow_.Flow, 'forge_mine'):
    _pose = flow_.Flow.pose
    def pose(self, i, hips):
        out = _pose(self, i, hips)
        if self.g.get('mine'): self.g['mine'](self, i, out)
        return out
    flow_.Flow.pose = pose; flow_.Flow.forge_mine = True

def shoulder_of(f, out, k):
    b = f.b; waist = out['hips'] + out['pelvis'] @ (b.p['waist'] - b.p['hips']); return waist + out['chest'] @ (b.p['shoulder' + k] - b.p['waist'] + out['shoulders'][k])
def wrist_in_hand(b, k): return -(b.p['gripR' + k].T @ b.grip[k])          # the wrist in the hand's own axes, from the grip
def set_hand(f, out, k, wrist, R, pole):
    """R: turn of the hand's axes. Puts the wrist there."""
    out['hands'][k] = (wrist - R @ wrist_in_hand(f.b, k), still(R @ f.b.p['gripR' + k].T), pole)

STAND = dict(fw=.075, fo=9, drop=.004, lean=1)
LOOSE_ = dict(u=(.19, -1, .05), el=(.3, 0, -1), eb=10, tw=80)

# --- shoulder circles and raise: the shoulder girdle moves, the arms hang ----------------------------------------------------------
def roll_key(t):
    a = TAU * t; return dict(sh=v3(.006 * np.sin(a), .038 + .068 * np.sin(a), .050 * np.cos(a)), u=(.19, -1, .05), nod=0)
ex('Shoulder Circles', 'sd tp', dense(roll_key, 48), 3.6, None, {**STAND, **LOOSE_}, id='forge-kinetic-shoulder-circles', flow=True, root='high', rig='palm', camera=(.55, .16, 1))
ex('Shoulder Raise', 'sd la', [dict(sh=(0, -.004, 0)), dict(sh=(-.010, .108, -.008))], 3.0, [(0, 0), (.10, 0), (.40, 1), (.56, 1), (.90, 0), (1, 0)], {**STAND, **LOOSE_}, id='forge-kinetic-shoulder-raise', root='high', rig='palm', camera=(.45, .14, 1))

# --- elbow circles, fingers on the shoulders -----------------------------------------------------------------------------------------
def elbow_dir(t):
    a = TAU * t; return unit(V(1, .06 + .50 * np.sin(a), .16 + .50 * np.cos(a)))
LIFT = [0.03, -0.015, -0.0399, 0.0006, 0.0063, -0.0046, -0.0057, 0.0036, 0.0015, -0.0012, -0.0016]      # m, mean then cos and sin of each harmonic: fitted frame by frame, pads 2 mm off the skin
LIFT = [0.0271, -0.0154, -0.0449, 0.004, 0.0058, -0.0044, -0.0042, 0.0036, 0.0013, -0.0008, -0.0012]      # m, mean then cos and sin of each harmonic: fitted frame by frame, pads 2 mm off the skin
def shoulder_lift(t):
    s = LIFT[0] + sum(LIFT[2 * h - 1] * np.cos(TAU * h * t) + LIFT[2 * h] * np.sin(TAU * h * t) for h in range(1, 6))
    return s if s < .015 else .015 + .026 * np.tanh((s - .015) / .026)  # a higher lift leaves the shoulder in the air
def on_shoulder(f, i, out):
    b, S = f.b, f.S; C = out['chest']
    for sd, k in ((-1, 'L'), (1, 'R')):
        d = elbow_dir(i / f.n); u = unit(C @ (d * V(sd, 1, 1))); sh = shoulder_of(f, out, k); E = sh + u * b.upper
        h = hand_of(b, k); y = (h['q'] - h['o']) @ h['B'][:, 1]; pads = h['q'][h['kind'] == 1]; tip = pads[((pads - h['o']) @ h['B'][:, 1]).argmax()]
        tip = h['o'] + h['B'][:, 1] * ((tip - h['o']) @ h['B'][:, 1] + .004)                      # the pads, a little before the tips
        v = tip - wrist_in_hand(b, k); reach = np.linalg.norm(v)
        T = sh + C @ (V(-sd * .030, .140, .022) * S)                                                 # on top of the shoulder
        T = T + C @ (V(0, .75, .65) * shoulder_lift(i / f.n) * S)                                   # so that the pads touch the skin
        D = T - E; dist = np.linalg.norm(D); a = (b.fore ** 2 - reach ** 2 + dist ** 2) / (2 * dist); r = np.sqrt(max(0, b.fore ** 2 - a ** 2)); ax = D / dist
        pref = C @ unit(V(sd * .3, .5, 1)); pref = unit(pref - ax * (pref @ ax)); W = E + ax * a + pref * r
        fa = unit(T - W); n = C @ unit(V(sd * .1, .8, .6)); n = unit(n - fa * (n @ fa)); ha = unit(v); hn = h['B'][:, 2] - ha * (h['B'][:, 2] @ ha); hn = unit(hn)
        R = np.stack([fa, n, cross(fa, n)], 1) @ np.stack([ha, hn, cross(ha, hn)], 1).T
        set_hand(f, out, k, W, R, u)
def elbow_key(t): d = elbow_dir(t); return dict(u=v3(*d), el=(0, -1, -.3), eb=140, tw=90)
ex('Elbow Circles', 'sd tp', dense(elbow_key, 60), 3.4, None, {**STAND}, id='forge-kinetic-elbow-circles', flow=True, root='high', rig=hand_rig('wrap'), mine=on_shoulder, touch=True, camera=(.85, .2, 1))

# --- wrist circles, arms out to the sides ---------------------------------------------------------------------------------------------
def wrist_turn(f, i, out):
    b = f.b; C = out['chest']; a = TAU * 2 * i / f.n
    for sd, k in ((-1, 'L'), (1, 'R')):
        sh = shoulder_of(f, out, k); u = unit(C @ V(sd, -.015, .03))
        up = unit(C @ Y - u * (u @ (C @ Y))); fwd = unit(C @ Z - u * (u @ (C @ Z)))
        # palm down: thumb forward. The hand's axis draws an ellipse: up and down further than forwards and back
        along = unit(u + up * np.tan(np.radians(46)) * -np.sin(a) + fwd * np.tan(np.radians(27)) * np.cos(a))
        base = turn_hand(b, k, u, up); q = cross(u, along); s = np.linalg.norm(q); R = rot(q / s, np.degrees(np.arcsin(s))) @ base
        set_hand(f, out, k, sh + u * (b.upper + b.fore * .998), R, -up - fwd * .3)
ex('Wrist Circles', 'fa', dense(lambda t: {}, 24), 3.2, None, {'fw': .09, 'fo': 9, 'drop': .004, 'lean': 0, 'u': (1, -.015, .03), 'el': (0, -.4, -1), 'eb': 4, 'tw': 160}, id='forge-kinetic-wrist-circles', flow=True, root='high', rig='palm', mine=wrist_turn, touch=True, camera=(.4, .2, 1))

# --- knee circles: legs together, hands on the waist, feet planted -----------------------------------------------------------------------
def knee_key(t):
    a = TAU * t; s, c = np.sin(a), np.cos(a)
    return dict(hip=v3(.068 * s, 0, -.030 + .012 * c), drop=float(.050 + .034 * c), lean=float(15 + 5 * c), kn=v3(0, 0, 1), knR=v3(.42 * s, 0, 1), knL=v3(-.42 * s, 0, 1), nod=-4, side=float(-2.0 * s))
ex('Knee Circles', 'ca h q', dense(knee_key, 48), 3.6, None, {'fw': .037, 'fo': 3, 'u': (.80, -.52, -.30), 'el': (1, 0, -.5), 'eb': 121, 'tw': 40}, id='forge-kinetic-knee-circles', flow=True, root='high', rig=hand_rig('lay'),
   hands=dict(L=on('hip'), R=on('hip')), camera=(.75, .2, 1))

# --- controlled articular rotations -----------------------------------------------------------------------------------------------------
def car_arm(t):
    """One straight arm through the largest circle: forwards and up with the thumb leading, over the top, turned in, behind and down."""
    a = TAU * t; s, c = np.sin(a), np.cos(a); back = max(0., -s)
    u = v3(.13 + .95 * back ** 1.4 + .16 * np.exp(-((t - .5) / .10) ** 2), -c, .98 * s if s > 0 else .80 * s)
    T = [0, .25, .42, .47, .52, .57, .63, .75, .88, 1]; E = [(.35, 0, -1), (.35, -1, 0), (.35, -.3, 1), (1, 0, .75), (1, -.3, -.2), (.6, 0, -1), (.1, .1, -1), (0, .75, -.75), (.2, .4, -1), (.35, 0, -1)]
    el = v3(*[np.interp(t, T, [e[j] for e in E]) for j in range(3)])
    return dict(uR=u, elR=el, ebR=5, twR=88.)
ex('Shoulder CARs', 'fd rd ub', dense(car_arm, 72), 9.0, None, {**STAND, 'lean': 0, 'uL': (.80, -.52, -.30), 'elL': (1, 0, -.5), 'ebL': 121, 'twL': 40}, id='forge-shoulder-cars', flow=True, root='high', rig=hand_rig('lay', overhead=True),
   hands=dict(L=on('hip')), camera=(1, .16, .72))

# thigh: how far the knee is bent up (hf), out (ha), how far the hip is turned (hr: + knee opens, foot comes in) and the knee (kb)
HIP = [dict(hf=28, ha=3, hr=0, kb=74), dict(hf=52, ha=3, hr=0, kb=88), dict(hf=95, ha=8, hr=2, kb=108), dict(hf=92, ha=34, hr=14, kb=102), dict(hf=54, ha=48, hr=4, kb=96),
       dict(hf=12, ha=42, hr=-20, kb=94), dict(hf=-18, ha=20, hr=-24, kb=92), dict(hf=-24, ha=4, hr=-8, kb=84), dict(hf=0, ha=1, hr=0, kb=90)]
def round_path(points, n):
    """A smooth closed path through the points, walked at an even pace of the thigh and the knee together."""
    names = list(points[0]); P = np.array([[p[q] for q in names] for p in points], float); m = len(P); dense_ = []
    for j in range(m):
        c = [P[(j + d) % m] for d in (-1, 0, 1, 2)]
        for s in np.linspace(0, 1, 60, endpoint=False): dense_.append(.5 * (2 * c[1] + (c[2] - c[0]) * s + (2 * c[0] - 5 * c[1] + 4 * c[2] - c[3]) * s * s + (3 * c[1] - c[0] - 3 * c[2] + c[3]) * s ** 3))
    D = np.array(dense_ + dense_[:1]); w = np.array([.8 if q != 'kb' else .35 for q in names]); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(D, axis=0) * w, axis=1))]
    at = np.linspace(0, L[-1], n, endpoint=False); vals = np.stack([np.interp(at, L, D[:, j]) for j in range(len(names))], 1)
    return [{q: float(v) for q, v in zip(names, row)} for row in vals]
def hip_key(p): return dict(hfR=p['hf'], haR=max(0, p['ha']), hrR=p['hr'], kbR=p['kb'], apR=float(4 + 10 * max(0, -p['hf'] / 24)), arR=4)
ex('Hip CARs', 'g ad hf', [hip_key(p) for p in round_path(HIP, 90)], 9.0, None,
   {'fwL': .050, 'foL': 6, 'knL': (.08, 0, 1), 'drop': .006, 'hip': (-.055, 0, 0), 'lean': 1, 'uR': (1, -.35, .05), 'elR': (0, -.6, -1), 'ebR': 25, 'twR': 120, 'uL': (1, -.55, .10), 'elL': (0, -.6, -1), 'ebL': 30, 'twL': 120},
   id='forge-hip-cars', flow=True, root='high', legR='fk', lf='w', rig=hand_rig('flat', R='lay'), hands=dict(L=side_wall_at(.60, y=1.16, z=.20, fingers=(0, .45, .95))),
   gear=lambda g: wall(g, x=-.60, h=1.45, w=.55, mid=.12), camera=(1, .18, .7))

# --- wall slides: bottom, upper back, forearms and backs of the hands on the wall -----------------------------------------------------------
WZ = -.142          # the face of the wall, in the metres of the key poses
def slide_angles(t):
    s = smooth((t - .06) / .36) * (1 - smooth((t - .54) / .38)); return s, -24 + 90 * s, 92 + 6 * s      # upper arm and forearm, degrees above level
def on_wall(f, i, out):
    b, S = f.b, f.S; s, th, fa = slide_angles(i / f.n); wz = WZ * S
    for sd, k in ((-1, 'L'), (1, 'R')):
        sh = shoulder_of(f, out, k)
        def flat_dir(a, dz, length): q = float(np.clip(dz / length, -.8, .8)); r = np.sqrt(1 - q * q); return V(sd * np.cos(np.radians(a)) * r, np.sin(np.radians(a)) * r, q)
        ez, wr = wz + .050, wz + .032
        u = flat_dir(th, ez - sh[2], b.upper); E = sh + u * b.upper; F = flat_dir(fa, wr - E[2], b.fore); W = E + F * b.fore
        R = turn_hand(b, k, unit(F * V(1, 1, 0)), -Z)          # the back of the hand on the wall, the palm forwards
        set_hand(f, out, k, W, R, unit(u * V(1, 1, 0) - F * V(1, 1, 0) * .6))
def slide_key(t):
    s, th, fa = slide_angles(t); return dict(u=v3(np.cos(np.radians(th)), np.sin(np.radians(th)), -.12), el=(.2, -1, -.1), eb=90, tw=20)
ex('Wall Slides', 'fd rd ub', dense(slide_key, 60), 5.6, None, {'fw': .072, 'fo': 9, 'fz': .085, 'drop': .024, 'hip': (0, 0, .012), 'lean': 2.5, 'nod': -2}, id='forge-wall-slides', flow=True, root='high', rig=hand_rig('flat', overhead=True), mine=on_wall, touch=True,
   gear=lambda g: wall(g, z=WZ, h=2.25, w=1.7), camera=(.55, .16, 1))

# --- windmills on the back: one straight leg over the body towards the other hand, the other side in turn ---------------------------------
def mill(t):
    half = (t * 2) % 1; side = 'R' if t < .5 else 'L'; other = 'L' if side == 'R' else 'R'
    lift = smooth((half - .04) / .30) * (1 - smooth((half - .66) / .30)); over = smooth((half - .20) / .28) * (1 - smooth((half - .54) / .28))
    turn = (1 if side == 'R' else -1) * 32 * over
    return {f'hf{side}': float(2 + 88 * lift + 24 * over), f'ha{side}': float(3 - 61 * over), f'kb{side}': 4, f'ap{side}': float(14 + 14 * lift), f'hf{other}': float(-4.5 * over), f'ha{other}': 4, f'kb{other}': 3, f'ap{other}': 14,
            'pturn': float(-turn), 'twist': float(turn * .94), 'nod': 4,
            # the chest rolls a little with the hips: the arm that would rise is pressed down, the other one lifted off the mat's underside
            f'u{side}': v3(1, -.03, -.045 - .055 * over), f'u{other}': v3(1, -.03, -.045 + .048 * over), 'bend': float(7 * over), 'lean': float(-90 - 7 * over)}
ex('Windmills', 'ab g h lb', dense(mill, 96), 5.6, None, {'lean': -90, 'hip': (0, 0, 0), 'u': (1, -.03, -.045), 'el': (0, -1, 0), 'eb': 5, 'tw': 180, 'floor': .002}, id='forge-kinetic-windmills', flow=True, root='rest', on=('chest',), leg='fk', lf='p', af='c', rig='palm', touch=True,
   gear=lambda g: g.mat(-.95, 1.1), camera=(.42, .75, 1))

# --- sit squats: a quick partial squat, the hips well above the knees ---------------------------------------------------------------------
ex('Sit Squats', 'q ab g h', [dict(drop=.004, lean=2, u=(.16, -1, .06), eb=10), dict(drop=.146, lean=29, u=(.10, -.22, 1), eb=7, nod=-10)], 1.9, [(0, 0), (.09, 0), (.49, 1), (.55, 1), (.93, 0), (1, 0)],
   {'fw': .092, 'fo': 14, 'kn': (.24, 0, 1), 'el': (.7, -.4, -.6), 'tw': 92}, id='forge-kinetic-sit-squats', rig='palm', camera=(.9, .18, .8))

# --- inchworm: fold, walk the hands out to a plank, walk the feet in, stand, step back to the start -----------------------------------------
Z0 = -.62                                 # where the feet start
FOLD_D, PLANK_D = .46, 1.39               # hands in front of the feet
def worm(t_s):
    """t_s: seconds. Feet and hands in the room (z) and how high they are lifted."""
    foot = dict(L=Z0, R=Z0); lift = dict(L=0., R=0.); hand = dict(L=Z0 + FOLD_D, R=Z0 + FOLD_D); hlift = dict(L=0., R=0.)
    def step(where, high, k, a, dur, dz, up):
        s = np.clip((t_s - a) / dur, 0, 1); where[k] += dz * smooth(s); high[k] += up * np.sin(np.pi * s) if 0 < s < 1 else 0
    walked = PLANK_D - FOLD_D
    for n in range(8): step(hand, hlift, 'RL'[n % 2], 1.7 + .33 * n, .36, walked / 4, .05)
    for n in range(16): step(foot, lift, 'RL'[n % 2], 4.7 + .22 * n, .23, walked / 8, .035)
    for n in range(6): step(foot, lift, 'RL'[n % 2], 9.85 + .38 * n, .40, -walked / 3, .06)
    floor = smooth((t_s - .15) / 1.55) * (1 - smooth((t_s - RISE) / 1.7))
    return foot, lift, hand, hlift, floor
def loose_wrist(f, i, out):
    """A hand on its way to or from the floor stays in line with its arm, and lies flat only when it is nearly down."""
    b = f.b
    for k in 'LR':
        near = float(np.clip(f.P[i]['fl' + k], 0, 1))
        if near >= 1: continue
        grip, Qf, pole = out['hands'][k]; sh = shoulder_of(f, out, k); Q = Qf(unit(grip - sh)); wrist = grip - Q @ b.grip[k]
        have, want = unit(Q @ b.grip[k]), unit(wrist - sh); q = cross(have, want); n = np.linalg.norm(q)
        if n > 1e-6: Q = rot(q / n, np.degrees(np.arctan2(n, have @ want)) * (1 - near ** 4) * smooth((wrist[1] - .09 * f.S) / (.50 * f.S))) @ Q
        out['hands'][k] = (wrist + Q @ b.grip[k], still(Q), pole)
SECONDS, RISE = 12.5, 8.2
LEG, TRUNK = .872, .468
def worm_key(t):
    ts = t * SECONDS; foot, lift, hand, hlift, floor = worm(ts)
    fz = (foot['L'] + foot['R']) / 2; hz = (hand['L'] + hand['R']) / 2 if ts < RISE else fz + FOLD_D
    s = float(np.clip((hz - fz - FOLD_D) / (PLANK_D - FOLD_D), 0, 1))
    bend = float(np.interp(s, [0, .5, 1], [34, 12, -2])); heel = float(np.interp(s, [0, .25, .6, 1], [0, 8, 36, 60]))
    A = V(0, .085 + .13 * np.sin(np.radians(heel)), fz - .036 + .09 * (1 - np.cos(np.radians(heel))))
    # the body from the ankle over the hips to shoulders that stay above the hands
    D = V(0, np.interp(s, [0, 1], [.585, .555]) - A[1], hz - .10 - A[2]); r = min(np.linalg.norm(D), LEG + TRUNK - .002)
    leg = np.arctan2(D[2], D[1]) - np.arccos(np.clip((LEG ** 2 + r ** 2 - TRUNK ** 2) / (2 * LEG * r), -1, 1))
    low = A + V(0, np.cos(leg), np.sin(leg)) * LEG; to = A + unit(D) * r - low; lean = np.degrees(np.arctan2(to[2], to[1])) - .5 * bend
    hip = V(0, .940, fz - .02) * (1 - floor) + low * floor
    hip[2] -= .08 * np.sin(np.pi * floor) * (s < .05)          # the hips go back first as the trunk folds
    k = dict(hip=v3(.016 * (lift['L'] - lift['R']) / .06, hip[1], hip[2]), lean=float(2 + (lean - 2) * floor), bend=float(bend * floor), nod=float(-14 * floor), fl=float(smooth((floor - .5) / .5)), h=v3(.05, -.57, .04 + .25 * np.sin(np.pi * floor)))
    for q in 'LR':
        k[f'fz{q}'] = float(foot[q]); k[f'fy{q}'] = float(lift[q]); k[f'fp{q}'] = float(heel * floor + 8 * min(1, lift[q] / .035))
        k[f'hw{q}'] = v3(.19, hlift[q], hand[q])
    return k
ex('Inchworm', 'h', dense(worm_key, 250), SECONDS, None, {'fw': .058, 'fo': 4, 'kn': (.04, 0, 1), 'th': (0, .2, 1), 'el': (.6, .1, -.8), 'u': (.19, -1, .05)}, id='forge-kinetic-inchworm', flow=True, root='fix', arm='mix', palm=True, rig='palm-flat', fast=True, mine=loose_wrist, camera=(1, .2, .35))

MOB = [dict(u=(.16, .02, 1), el=(.8, -.8, 0)), dict(u=(1, .02, .42), el=(.2, -.6, -1)), dict(u=(.62, 1, .30), el=(.9, 0, -.5))]
ex('Shoulder Mobility Flow', 'fd rd ub', MOB, 7.0, [(0, 0), (.04, 0), (.22, 1), (.30, 1), (.50, 2), (.60, 2), (.78, 1), (.82, 1), (.98, 0), (1, 0)],
   {'fw': .092, 'fo': 9, 'eb': 6, 'tw': 100}, id='forge-shoulder-mobility', rig='overhead', gear=lambda g: (g.stretch(lambda i: g.grip('L', i), lambda i: g.grip('R', i), .026), [g.handle(k, .05, BAND) for k in 'LR']), camera=(.55, .16, 1))
