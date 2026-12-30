"""Standing medicine ball throws and slams (Forge).

The hands are written as where the ball is and how they lie on it, at times in seconds; between a release and the next
catch the ball flies by gravity (wall and floor rebounds are points it passes) or rolls, while the hands go on.
The open hands get their full turn (palm to the ball), which the engine's own grips do not give: the small wrapper
around Flow.pose below acts only on exercises that set `palms`. It also keeps the ball of a pivoting foot in place."""
from lib import *
import numpy as np
import shapes
from flow import Flow
from body import V, unit, yaw, cross

R = .15; COLOR = 0x3F5870      # the library's wall ball
OFF = (.070, .047, .158)       # ball centre from the middle of an open palm: (to the little finger, along the fingers, out of the palm)
G = V(0, -9.81, 0); PIVOT = V(0, 0, -.04)

_pose = Flow.pose
def _palm_pose(self, i, hips):
    out = _pose(self, i, hips); f = self.g.get('palms')
    if f:
        for k in 'LR':
            at, _, el = out['hands'][k]; Q = f(k, self.P[i])[1]; out['hands'][k] = (at, (lambda Q: lambda axis: Q)(Q), el)
            ankle, F, pole = out['feet'][k]      # a raised or turning heel goes round the ball of the foot, which stays where it is
            b, p = self.b, self.P[i]; flat = V(0, 0, b.ball[2] - b.p['ankle' + k][2]); way = yaw(p['turn']); sd = -1 if k == 'L' else 1
            out['feet'][k] = (ankle - (F @ V(0, -b.p['ankle' + k][1], 0)) * V(1, 0, 1) + way @ (flat - yaw(sd * p['fo' + k]) @ flat), F, pole)
    return out
Flow.pose = _palm_pose

def H(t, rel, f=(0, 0, 1), cup=0, gap=0, psi=0, stop=False):
    """One moment of the hands. rel: ball centre (out to the side, up, forward of the shoulders) turned by psi degrees about the body.
    f: where the fingers point. cup: how far the palms look up from facing each other. gap: how far each hand is off the ball.
    stop: True to stand still here, or (speed in, speed out) of rel in m/s, with degrees a second of psi and the speed the hands open at (m/s) as optional fourth and fifth: a release."""
    return t, np.array([*rel, *unit(np.array(f, float)), cup, gap, psi]), stop

def curve(keys, sec, t):
    """Smooth loop through the keys; still at those marked stop."""
    n = len(keys); j = max([q for q in range(n) if keys[q][0] <= t] or [n - 1])
    def at(q): return keys[q % n][0] + sec * (q // n)
    if t < keys[0][0]: t += sec
    def slope(q, side):
        how = keys[q % n][2]
        if how is True: return 0 * keys[0][1]
        out = (keys[(q + 1) % n][1] - keys[(q - 1) % n][1]) / (at(q + 1) - at(q - 1))
        if how: v = how[side]; out[:3] = v[:3]; out[8] = v[3] if len(v) > 3 else out[8]; out[7] = v[4] if len(v) > 4 else out[7]
        return out
    a, b = at(j), at(j + 1); h = b - a; s = (t - a) / h; p, q = keys[j][1], keys[(j + 1) % n][1]
    return (2 * s ** 3 - 3 * s * s + 1) * p + (s ** 3 - 2 * s * s + s) * h * slope(j, 1) + (3 * s * s - 2 * s ** 3) * q + (s ** 3 - s * s) * h * slope(j + 1, 0)

def grips(v, S, body=None):
    """Ball centre, and for each hand: middle of the palm and turn of the hand."""
    x, y, z = v[:3]; cup, gap, psi = v[6:]; gap = max(gap, 0); turn = yaw(psi); C = turn @ V(x, y, z) * S + PIVOT * S; out = {}
    for sd, k in ((-1, 'L'), (1, 'R')):
        c = np.radians(cup); n = turn @ V(-sd * np.cos(c), np.sin(c), 0); a = turn @ unit(v[3:6]); a = unit(a - n * (a @ n)); side = cross(n, a)
        at = C - side * (-sd * OFF[0]) - a * OFF[1] - n * (OFF[2] + gap)
        out[k] = at, None if body is None else np.stack([side, a, -n], 1) @ body.p['gripR' + k].T
    return C, out

def hands(keys, sec):
    def f(k, p):
        return grips(curve(keys, sec, p['t'] * sec), p['S'], p['b'])[1][k]
    return f

def medball(keys, sec, flights, wall=None, height=1.5):
    """flights: (leaves, [(time, point, 'air' | 'roll'), ...], caught). The last part ends where the hands catch it."""
    def g_(g):
        S = g.S
        def held(t, i): C, h = grips(curve(keys, sec, t % sec), S); return g.mid(i) + C - (h['L'][0] + h['R'][0]) / 2
        def rest(t): return held(t, int(round((t % sec) / sec * (g.n - 1))))
        def at(i):
            t = i / (g.n - 1) * sec
            for a, via, b in flights:
                if not a < t < b: continue
                p0, t0 = rest(a), a
                for t1, p1, how in via + [(b, None, via[-1][2] if via[-1][2] == 'roll' else 'air')]:
                    p1 = rest(t1) if p1 is None else V(*p1)
                    if t <= t1:
                        T, u = t1 - t0, t - t0
                        if how == 'roll': s = u / T; return p0 + (p1 - p0) * (1.5 * s - .5 * s * s * s)      # slows down as it comes
                        return p0 + (p1 - p0 - G * T * T / 2) * (u / T) + G * u * u / 2
                    p0, t0 = p1, t1
            return held(t, i)
        g.move(2, 2 * R, 2 * R, COLOR, lambda i: at(i) - V(0, R, 0), lambda i: at(i) + V(0, R, 0))
        if wall: g.box([0, height / 2, wall + .03], [1.6, height, .06], 0xDDE2E6, .01)
    return g_

def throw(id, name, m, sec, body, keys, flights, base, camera=(1, .16, .35), wall=None, height=1.5, **modes):
    """body: (time in seconds, key pose). keys: the hands (H). """
    f = hands(keys, sec)
    ex(name, m, [k for _, k in body], sec, [t / sec for t, _ in body], base, id=id, flow=True, camera=camera, rig='palm', gear=medball(keys, sec, flights, wall, height),
       **{'arm': 'on', 'palms': f, 'hold': lambda k, sw, p: (f(k, p)[0], V(0, 1, 0)), 'root': 'bal', 'load': .12, 'fast': True, **modes})

def swung(t, sh, angle, reach=.595, gap=0, **kw):
    """Hands on straight arms: sh is (height, forward) of the shoulders then, angle from hanging (0) over forward (90) and overhead (180)."""
    a = np.radians(angle); y = sh[0] - (reach + OFF[1]) * np.cos(a) - OFF[0] * np.sin(a); z = sh[1] + (reach + OFF[1]) * np.sin(a) - OFF[0] * np.cos(a)
    return H(t, (0, y, z - PIVOT[2]), (0, -np.cos(a), np.sin(a)), gap=gap, **kw)

def beside(wall_z): return wall_z - R      # centre of the ball against the wall

# elbows as (out, up, forward)
CHEST_E = (.85, -.55, -.30); LONG_E = (.80, -.55, -.10); HIGH_E = (.55, .25, 1); DOWN_E = (.55, -.1, -.85)

# --- chest pass at a wall
W = 1.75
CP = dict(fw=.105, fo=10, kn=(.25, 0, 1), el=CHEST_E)
def cp(drop, lean, el=CHEST_E, **m): return dict(drop=drop, lean=lean, el=el, **m)
AIM_ = (0, .45, .9)
throw('forge-medicine-ball-chest-pass', 'Medicine Ball Chest Pass', 'co fd', 2.6,
      [(0, cp(.045, 6)), (.25, cp(.05, 7)), (.62, cp(.085, 6)), (.80, cp(.018, 13, LONG_E, sh=(0, 0, .025))), (.96, cp(.020, 12, LONG_E, sh=(0, 0, .02))), (1.28, cp(.035, 8, LONG_E)), (1.58, cp(.085, 6)), (2.05, cp(.045, 6))],
      [H(0, (0, 1.25, .38), AIM_, 10), H(.25, (0, 1.25, .38), AIM_, 10), H(.64, (0, 1.23, .33), AIM_, 14, stop=True), H(.80, (0, 1.35, .642), (0, .08, 1), 6, stop=((0, .3, 4.5), (0, -.3, 1.0))),
       H(.96, (0, 1.32, .645), (.0, -.08, 1), 0, .035), H(1.14, (0, 1.33, .60), (0, .15, 1), 5, .03), H(1.30, (0, 1.32, .55), (0, .3, 1), 10), H(1.60, (0, 1.22, .36), AIM_, 14), H(2.05, (0, 1.25, .38), AIM_, 10, stop=True)],
      [(.80, [(1.02, (0, 1.37, beside(W)), 'air')], 1.30)], CP, wall=W, height=2.0)

# --- rotational throw, side-on to the wall (the wall is on the right of the body)
W = 1.70
RT = dict(turn=90, fw=.150, kn=(.25, 0, 1), foR=8, foL=12, el=(.8, -.6, -.3))
def rt(drop, lean, z, pturn, twist, fpR=0, foR=8, look=0, el=(.8, -.6, -.3), **m): return dict(knR=(.25 - .95 * max(0, fpR / 40), 0, 1), drop=drop, lean=lean, hip=(0, 0, z), pturn=pturn, twist=twist, fpR=fpR, foR=foR, look=look, el=el, **m)
LOAD = rt(.125, 16, -.085, 26, 30, 0, 14, -30); MIDR = rt(.090, 11, .0, -6, 36, 22, -16, -22); DRIVER = rt(.065, 8, .045, -34, 18, 34, -36, -14); REL = rt(.045, 6, .075, -44, -8, 40, -46, -6, el=(.8, -.45, -.1)); READY = rt(.070, 9, -.01, 0, 0, 0, 8, -12)
FWD = (0, -.15, 1)
throw('forge-medicine-ball-rotational-throw', 'Medicine Ball Rotational Throw', 'co fd', 3.2,
      [(0, READY), (.25, READY), (.78, LOAD), (.93, MIDR), (1.04, DRIVER), (1.14, REL), (1.36, {**REL, 'twist': -30, 'pturn': -48}), (1.72, rt(.065, 8, .03, -28, -10, 24, -24, -12)), (2.20, rt(.115, 14, -.07, 20, 22, 0, 12, -26)), (2.75, READY)],
      [H(0, (0, 1.06, .43), FWD, 8, psi=90), H(.25, (0, 1.06, .43), FWD, 8, psi=90), H(.78, (0, .93, .40), (0, -.45, 1), 14, psi=152, stop=True), H(.95, (0, .98, .46), FWD, 10, psi=124),
       H(1.14, (0, 1.13, .55), (0, .05, 1), 8, psi=30, stop=((0, .5, 1.5, -500), (0, .2, .2, -220, .9))), H(1.36, (0, 1.17, .52), (0, .1, 1), 4, .07, psi=8), H(1.60, (0, 1.11, .50), FWD, 8, .08, psi=14), H(1.72, (0, 1.10, .48), FWD, 10, psi=20),
       H(2.20, (0, .95, .41), (0, -.4, 1), 14, psi=140, stop=True), H(2.75, (0, 1.06, .43), FWD, 8, psi=90, stop=True)],
      [(1.14, [(1.40, (.10, 1.20, beside(W)), 'air')], 1.72)], RT, camera=(1, .2, .12), wall=W, root='high', af='c')

# --- slam: from full reach overhead on the toes to the floor in front of the feet, caught off the bounce
SL = dict(fw=.110, fo=12, kn=(.35, 0, 1))
UPS = dict(drop=-.026, lean=-5, bend=-5, fp=32, el=(.7, .1, 1), nod=-6, sh=(0, .04, 0))
MIDS = dict(drop=.04, lean=22, bend=8, fp=4, el=(.7, -.2, .6), nod=-4); LOWS = dict(drop=.175, lean=46, bend=18, el=(.8, -.2, -.5), nod=-20); CATCH = dict(drop=.215, lean=50, bend=6, el=(.8, -.3, -.4), nod=-20); STANDS = dict(drop=.012, lean=3, el=CHEST_E)
UPF = (0, 1, -.15); DF = (0, -.85, .5)
# 'kinetic-overhead-slam' is this same movement and uses this clip
throw('forge-medicine-ball-slam', 'Medicine Ball Slam', 'co fd la.6', 3.0,
      [(0, STANDS), (.27, dict(drop=.0, lean=-1, fp=8, el=(.7, -.2, .8))), (.55, UPS), (.72, {**UPS, 'lean': -7, 'bend': -6}), (.93, MIDS), (1.07, LOWS), (1.21, {**LOWS, 'drop': .205, 'lean': 50, 'bend': 16}), (1.43, CATCH), (1.60, {**CATCH, 'drop': .235}), (2.25, dict(drop=.04, lean=14, el=CHEST_E)), (2.65, STANDS)],
      [H(0, (0, 1.10, .34), (0, .2, 1), 16), H(.27, (0, 1.62, .50), (0, .8, .6), 8), swung(.55, (1.54, .01), 180, stop=True), swung(.73, (1.54, .01), 185), swung(.83, (1.50, -.05), 150), swung(.93, (1.36, -.03), 113),
       H(1.05, (0, .80, .57), (0, -.7, .7), 0, stop=((0, -7.0, -.8), (0, -2.0, -.5))), H(1.21, (0, .56, .48), (0, -.75, .66), 0, .09), H(1.43, (0, .52, .50), DF, 6), H(1.60, (0, .42, .46), DF, 10, stop=True),
       H(2.25, (0, .90, .38), (0, -.15, 1), 18), H(2.65, (0, 1.08, .34), (0, .15, 1), 16)],
      [(1.05, [(1.145, (0, R, .60), 'air')], 1.43)], SL, camera=(1, .2, .75))

# --- backward over the head; it lands behind, out of view, and rolls back between the feet
BK = dict(fw=.150, fo=18, kn=(.4, 0, 1))
def bk(drop, lean, el, fp=0, nod=-6, **m): return dict(drop=drop, lean=lean, el=el, fp=fp, nod=nod, **m)
HOLDB = bk(.215, 46, DOWN_E, nod=-24); LOADB = bk(.245, 54, DOWN_E, nod=-28); DRIVEB = bk(.07, 14, (.8, -.3, -.3), nod=-6); PASSB = bk(-.015, -6, (.7, 0, 1), 26); RELB = bk(-.022, -11, (.6, .2, 1), 32, -10, sh=(0, .04, 0)); REST = bk(.02, 4, (.5, -.1, -1)); WAITB = bk(.235, 50, DOWN_E, nod=-22)
FD = (0, -1, .18)
throw('forge-kinetic-backward-medicine-ball-throw', 'Backward Medicine Ball Throw', 'sd', 4.8,
      [(0, HOLDB), (.45, LOADB), (.68, DRIVEB), (.82, PASSB), (.93, RELB), (1.12, {**RELB, 'lean': -13}), (1.55, bk(.03, 2, (.6, -.2, .6), 4)), (2.3, REST), (2.9, REST), (3.65, WAITB), (4.15, {**WAITB, 'drop': .268, 'lean': 54})],
      [H(0, (0, .30, .25), FD, 6), H(.45, (0, .22, .21), FD, 8, stop=True), swung(.62, (1.18, -0.02), 40), swung(.72, (1.37, -0.07), 82), swung(.82, (1.45, -0.07), 127),
       swung(.93, (1.52, -0.04), 172, stop=((0, .7, -4.4), (0, .2, -2.2, 0, 2.8))), swung(1.12, (1.53, -0.04), 184, gap=.05), swung(1.38, (1.45, -0.07), 150, gap=.08), swung(1.64, (1.38, -0.09), 95, gap=.11), swung(1.94, (1.37, -0.07), 42, gap=.14),
       swung(2.3, (1.40, -0.03), 6, gap=.14, stop=True), swung(2.9, (1.41, -0.01), 6, gap=.14, stop=True), H(3.65, (0, .34, .22), FD, 4, .07), H(4.15, (0, .16, .17), FD, 4, stop=True)],
      [(.93, [(1.67, (0, R, -3.0), 'air'), (2.10, (0, R, -4.0), 'air'), (4.15, None, 'roll')], 4.15)], BK, camera=(1, .2, .5), stiff=False)

# --- scoop throw: straight arms from between the feet to over the head, with a jump
SC = dict(fw=.130, fo=12, kn=(.3, 0, 1))
def sc(drop, lean, fp=0, fy=0, el=(.8, -.1, -.5), nod=-6, **m): return dict(drop=drop, lean=lean, fp=fp, fy=fy, el=el, nod=nod, **m)
SEMI = sc(.135, 52, nod=-28); LOADC = sc(.175, 60, nod=-32); DRIVEC = sc(.035, 16, nod=-8); TOE = sc(-.030, -5, 40); FLY = sc(-.145, -9, 40, .17, (.7, .2, 1), -10, sh=(0, .045, 0)); DOWNC = sc(-.02, -4, 24, .02, (.7, .1, 1)); LANDC = sc(.11, 24, el=(.8, -.2, .2)); WAITC = sc(.21, 62, nod=-30)
throw('forge-kinetic-medicine-ball-scoop-throw', 'Medicine Ball Scoop Throw', 'sd co.6 h.6 q.6', 5.0,
      [(0, SEMI), (.45, LOADC), (.66, DRIVEC), (.78, TOE), (.98, FLY), (1.16, DOWNC), (1.38, LANDC), (1.85, sc(.02, 6)), (2.9, sc(.02, 6)), (3.80, WAITC), (4.35, {**WAITC, 'drop': .228, 'lean': 66})],
      [H(0, (0, .40, .25), (0, -1, .12), 6), H(.45, (0, .27, .16), (0, -1, -.05), 8, stop=True), swung(.55, (1.13, .03), 14), swung(.66, (1.34, -0.03), 36), swung(.76, (1.45, -0.05), 78), swung(.87, (1.62, -0.04), 128),
       swung(.98, (1.73, 0.01), 173, stop=((0, .8, -4.5), (0, .2, -2.2, 0, 2.8))), swung(1.16, (1.52, 0.04), 185, gap=.09), swung(1.38, (1.25, -0.01), 150, gap=.09), swung(1.62, (1.31, -0.07), 95, gap=.11), swung(1.88, (1.39, -0.06), 40, gap=.13),
       swung(2.3, (1.42, -0.01), 7, gap=.14, stop=True), swung(2.9, (1.41, -0.01), 7, gap=.14, stop=True), H(3.80, (0, .30, .28), (0, -1, .15), 4, .07), H(4.35, (0, .17, .23), (0, -1, .1), 4, stop=True)],
      [(.98, [(1.78, (0, R, -3.3), 'air'), (2.22, (0, R, -4.3), 'air'), (4.35, None, 'roll')], 4.35)], SC, camera=(1, .2, .5))

# --- full twist with the ball in front of the trunk (the partner behind is not shown)
def tw(s, peak=1.):
    """s: +1 turned to the left of the body, -1 to the right."""
    a = abs(s); turn = dict(pturn=32 * s, twist=42 * s, look=14 * s, drop=.05 + .012 * a, lean=4)
    return {**turn, ('fpL' if s > 0 else 'fpR'): 28 * a, ('foL' if s > 0 else 'foR'): 8 - 30 * a, ('knL' if s > 0 else 'knR'): (.25 - .55 * a, 0, 1)} if a else turn
def th(t, psi, z=.46, y=1.13, **m): return H(t, (0, y, z), (0, -.1, 1), 8, psi=psi, **m)
throw('forge-kinetic-medicine-ball-full-twist', 'Medicine Ball Full Twist', 'co sd.6', 4.0,
      [(0, tw(0)), (.62, tw(1)), (1.0, tw(1.04)), (2.0, tw(0)), (2.62, tw(-1)), (3.0, tw(-1.04))],
      [th(0, 0), th(.62, 96, .42), th(1.0, 102, .41, stop=True), th(2.0, 0), th(2.62, -96, .42), th(3.0, -102, .41, stop=True)],
      [], dict(fw=.125, fo=8, kn=(.25, 0, 1), el=(.8, -.6, -.25)), camera=(.5, .3, 1), af='c', root='high')

# --- catch and overhead throw: split stance, straight from the catch into the stretch behind the head
W = 1.85
CO = dict(fw=.085, fo=8, kn=(.2, 0, 1), fzL=.17, fzR=-.19, fpR=18)
def co(drop, lean, el=HIGH_E, **m): return dict(drop=drop, lean=lean, el=el, **m)
STR = co(.055, -11, (.5, .55, 1), nod=4); RELC = co(.025, 7, (.6, .2, 1), fpR=34); FOLC = co(.045, 17, (.7, -.2, .7), fpR=40); RECV = co(.030, 0, (.6, .1, 1), nod=-8)
BEH = (0, -.45, -.9)
throw('forge-kinetic-catch-and-overhead-throw', 'Catch and Overhead Throw', 'la co.6 ch.6 sd.6', 2.8,
      [(0, STR), (.18, STR), (.45, RELC), (.66, FOLC), (1.05, RECV), (1.38, co(.04, -3, (.55, .3, 1), nod=-4)), (2.10, co(.048, -7, (.5, .5, 1))), (2.55, STR)],
      [H(0, (0, 1.74, -.31), (0, -.3, -1), 0, stop=True), H(.18, (0, 1.74, -.31), (0, -.3, -1), 0, stop=True), H(.33, (0, 2.04, -.07), (0, .9, -.45), 0), H(.45, (0, 2.00, .26), (0, .85, .5), 0),
       H(.66, (0, 1.58, .54), (0, 0, 1), 0, .05), H(.90, (0, 1.76, .48), (0, .6, .8), 0, .04), H(1.10, (0, 1.96, .32), (0, .95, .25), 0), H(1.50, (0, 2.03, -.02), (0, .85, -.5), 0),
       H(2.10, (0, 1.78, -.29), (0, -.15, -1), 0), H(2.55, (0, 1.74, -.31), (0, -.3, -1), 0, stop=True)],
      [(.45, [(.72, (0, 2.10, beside(W)), 'air')], 1.10)], CO, camera=(1, .16, .35), wall=W, height=2.6)

# --- standing two-arm overhead throw: knees bend and the back arches, then the whole body folds after the ball
W = 1.90
OT = dict(fw=.108, fo=10, kn=(.3, 0, 1))
def ot(drop, lean, el, **m): return dict(drop=drop, lean=lean, el=el, **m)
DEEP = ot(.085, -13, (.45, .6, 1), nod=8, fp=0, bend=-8); STAND_ = ot(.01, 2, CHEST_E); RELO = ot(.025, 16, (.6, .2, 1), fp=10); FOLD = ot(.095, 44, (.7, -.3, .5), nod=-22); CAUGHT = ot(.10, 20, CHEST_E, nod=-8)
throw('forge-kinetic-standing-two-arm-overhead-throw', 'Standing Two-Arm Overhead Throw', 'sd ch.6 la.6', 3.6,
      [(0, STAND_), (.26, ot(.005, 0, (.7, -.2, .8))), (.50, ot(-.006, -3, (.6, .2, 1))), (1.00, DEEP), (1.14, {**DEEP, 'lean': -16}), (1.42, RELO), (1.66, FOLD), (2.10, ot(.07, 18, (.7, -.4, .2), nod=-16)), (2.40, CAUGHT), (2.62, {**CAUGHT, 'drop': .125}), (3.15, STAND_)],
      [H(0, (0, 1.10, .34), (0, .2, 1), 16, stop=True), H(.26, (0, 1.60, .50), (0, .8, .6), 8), H(.50, (0, 2.00, .10), UPF, 0), H(1.00, (0, 1.50, -.40), (0, -.6, -.8), 0), H(1.14, (0, 1.46, -.41), (0, -.7, -.7), 0, stop=True), H(1.29, (0, 1.96, -.14), (0, .9, -.4), 0),
       H(1.42, (0, 1.90, .42), (0, .65, .75), 0), H(1.66, (0, .98, .55), (0, -.6, .8), 0, .05), H(2.10, (0, .84, .45), (0, -.2, 1), 10, .04), H(2.40, (0, .92, .40), (0, -.1, 1), 16), H(2.62, (0, .84, .36), (0, -.1, 1), 16),
       H(3.15, (0, 1.08, .34), (0, .15, 1), 16)],
      [(1.42, [(1.68, (0, 1.78, beside(W)), 'air'), (2.08, (0, R, .98), 'air')], 2.40)], OT, camera=(1, .16, .35), wall=W, height=2.4)
