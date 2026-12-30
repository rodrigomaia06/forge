"""Forge groin, adductor and hip mobility: lying, seated, on all fours and standing by a chair.

`forge-adductor-stretch` is not here: the library's `adductor-groin-stretch` shows it.
Hands on the floor, the head, the leg, the chair and the strap come from forge_hands. One more thing is added after a pose is
made, only for this file (mode `groin`): a hook that turns the feet sole to sole. Side 'L' is the right side of the body."""
from lib import *
import numpy as np
import flow as flow_
from body import pitch, roll, yaw, two_bone, unit, cross, ease
from sets.m_core import matf
from sets.forge_props import chair, strap
from sets.forge_hands import on, floor_at, fist, hand_rig

if not getattr(flow_.Flow, '_forge_groin', False):
    _pose = flow_.Flow.pose
    def _patched(self, i, hips):
        out = _pose(self, i, hips); f = self.g.get('groin')
        if f: f(self, i, out)
        return out
    flow_.Flow.pose = _patched; flow_.Flow._forge_groin = True

# --- feet
def sole_to_sole(self, i, out):
    """Both feet on their outer edges with the soles together, heels `ft` forward of the hips."""
    b, S = self.b, self.S; p = self.P[i]
    for sd, k in flow_.SIDES:
        F = roll(-sd * 90)
        m = b.rig.weight[:, b.rig.joints.index('foot' + k)] > .45; low = float(((b.rig.rest[m] - b.p['ankle' + k]) @ F.T)[:, 1].min())
        _, _, pole = out['feet'][k]
        out['feet'][k] = (V(sd * (b.p['ankle' + k][1] - .006), -low, out['hips'][2] + p['ft' + k][2] * S), F, pole)

def ids(x): return dict(id='forge-' + x)
def mat(z0=-1.05, z1=1.05): return matf(z0, z1)
CALM = [(0, 0), (.06, 0), (.34, 1), (.70, 1), (.94, 0), (1, 0)]

# --- on the back, legs straight up, opening into a V (no partner: the legs' weight opens them)
LYB = dict(lean=-90, hf=178, kb=5, ap=8, ha=6, nod=4, u=(.62, -1, -.02), el=(1, 0, .1), eb=8, tw=176, hip=(0, 0, -.18))
ex('Adductor/Groin', 'ad', [dict(ha=9), dict(ha=43), dict(ha=36), dict(ha=50, hf=176)], 8.0,
   [(0, 0), (.04, 0), (.24, 1), (.30, 1), (.42, 2), (.52, 2), (.68, 3), (.80, 3), (.97, 0), (1, 0)], LYB, root='rest', on=('pelvis', 'chest'), leg='fk', lf='w', af='c', rig=hand_rig('flat'), hands=dict(L=floor_at(.58, -.26, fingers=(.7, 0, .7)), R=floor_at(.58, -.26, fingers=(.7, 0, .7))), gear=mat(-1.0, .75), camera=(.55, .75, 1), **ids('kinetic-adductor-groin'))

# --- on the back, one straight leg out to the side with a strap round the sole
def round_sole(g):
    """A loop under the ball of the foot and over the instep, and one strap from it to the fist."""
    foot = g.J.index('footR'); wide = lambda i: g.M[i][foot][:, 0] * .075 * g.S
    under = lambda i: g.sole('R', i, up=.014, fwd=.05); over = lambda i: g.sole('R', i, up=-.105, fwd=.035)
    near = lambda i: 1 if np.linalg.norm(under(i) + wide(i) - g.grip('R', i)) < np.linalg.norm(under(i) - wide(i) - g.grip('R', i)) else -1
    side = near(len(g.M) // 2); A = lambda i: under(i) + wide(i) * side; B = lambda i: under(i) - wide(i) * side
    g.mat(-1.0, 1.05); strap(g, 'R', A, tail=.14)
    for a, b in ((A, B), (B, over), (over, A)): strap(g, a, b, tail=0)

# the hands helper gives the upper arm another twist in the first key alone; where the clip holds still over the seam that key takes the second one's
_run = flow_.Flow.run
def run(self):
    Ms, Ws, bars = _run(self)
    if self.g.get('seam'): Ms[0], Ws[0] = Ms[1], Ws[1]
    return Ms, Ws, bars
flow_.Flow.run = run

ex('Intermediate Groin Stretch', 'ad h.5', [dict(hfR=122, haR=26, hR=(.30, -.40, .17)), dict(hfR=118, haR=60, hR=(.36, -.34, .14))], 7.6, CALM,
   {**LYB, 'hip': (0, 0, -.05), 'hfL': 87, 'haL': 3, 'kbL': 3, 'apL': 14, 'apR': -6, 'kbR': 4, 'uL': (.85, -.55, -.12), 'elL': (0, -1, 0), 'twL': 10, 'thR': (0, 1, .1), 'elR': (1, -.1, .35)},
   root='rest', seam=True, on=('pelvis', 'chest'), leg='fk', lf='w', af='c', armR='ik', rig='grip', hands=dict(R=fist(th=(0, 1, .1))), gear=round_sole, camera=(.45, .9, .8), **ids('kinetic-intermediate-groin-stretch'))

# --- sitting, soles together, hands behind the head, curl down between the knees
SIT = dict(hip=(0, .112, -.16), lean=-4, bend=2, nod=0, ft=(0, 0, .40), kn=(1, .28, 0), el=(1, -.1, .4), h=(-.10, .20, -.02), sh=(0, .030, .012))
ex('Groin and Back Stretch', 'ad lb.6 ub.4', [dict(), dict(lean=30, bend=50, nod=14, el=(.8, -.35, .9), kn=(1, .16, 0))], 4.8, [(0, 0), (.08, 0), (.46, 1), (.58, 1), (.94, 0), (1, 0)], SIT,
   root='fix', leg='ik', af='c', arm='ik', rig=hand_rig('lay', overhead=True), hands=dict(L=on('nape', x=.045, elbow=4), R=on('nape', x=.045, elbow=4)), groin=sole_to_sole, gear=mat(-.6, .75), camera=(.75, .35, 1), **ids('kinetic-groin-and-back-stretch'))

# --- on the back, soles together, the knees let down (the small squeeze first)
ex('Lying Bent Leg Groin', 'ad', [dict(kn=(1, .62, 0)), dict(kn=(1, 1.10, 0)), dict(kn=(1, .12, 0))], 8.0,
   [(0, 0), (.14, 1), (.34, 1), (.54, 2), (.78, 2), (.97, 0), (1, 0)], {'lean': -90, 'nod': 4, 'hip': (0, .108, -.22), 'ft': (0, 0, .44), 'u': (.62, -1, -.02), 'el': (1, 0, .1), 'eb': 8, 'tw': 176},
   root='rest', on=('pelvis', 'chest'), leg='ik', af='c', rig=hand_rig('flat'), hands=dict(L=floor_at(.58, -.26, fingers=(.7, 0, .7)), R=floor_at(.58, -.26, fingers=(.7, 0, .7))), groin=sole_to_sole, gear=mat(-1.0, .7), camera=(.6, .8, 1), **ids('kinetic-lying-bent-leg-groin'))

# --- on the side (right side down), head on the lower arm, the top knee drawn to the shoulder, the hand on the shin below it
ex('Side Lying Groin Stretch', 'ad h.6', [dict(hfR=88, haR=18, kbR=90, hrR=6, bend=18), dict(hfR=126, haR=48, kbR=106, hrR=20, bend=16)], 7.6, CALM,
   {'pside': 84, 'lean': 0, 'hfL': 62, 'kbL': 82, 'haL': -2.5, 'apL': 12, 'apR': 6, 'tilt': 14, 'nod': 4, 'uL': (1, -.10, .12), 'elL': (0, -1, .1), 'ebL': 6, 'twL': 20, 'hR': (.2, .2, .3), 'elR': (1, .3, -.3)},
   root='rest', seam=True, on=('pelvis', 'thigh', 'chest', 'upperL'), leg='fk', arm='fk', armR='ik', rig=hand_rig(L='lay', R='wrap', overhead=True), hands=dict(R=on('shin', at=.14, way=(1, 0, .3))),
   gear=lambda g: (g.box([0, .006, .10], [2.05, .012, 1.0], 0x6F93B8, .005), 0), camera=(.25, .5, 1), **ids('kinetic-side-lying-groin-stretch'))

# --- push-up position, both feet jump up beside the hands and back
PLK = dict(hip=(0, .405, -.195), lean=78, fz=-1.075, fw=.075, fp=62, fy=0, kn=(.1, -.2, 1), nod=-12, bend=0)
TUCK = dict(hip=(0, .420, -.215), lean=72, fz=.17, fw=.170, fp=0, fy=0, kn=(.55, .25, 1), nod=-30, bend=4)
AIR = dict(hip=(0, .450, -.135), lean=89, fz=-.45, fw=.140, fp=30, fy=.150, kn=(.35, .05, 1), nod=-20, bend=8)
def groiner(t):
    def mixk(a, b, s):
        return {n: tuple(np.array(a[n], float) * (1 - s) + np.array(b[n], float) * s) if isinstance(a[n], tuple) else a[n] * (1 - s) + b[n] * s for n in a}
    def jump(a, b, s):
        k = mixk(a, b, float(.5 - .5 * np.cos(np.pi * s))); h = 4 * s * (1 - s); up = .5 - .5 * np.cos(2 * np.pi * s)
        k['hip'] = (0, k['hip'][1] + (AIR['hip'][1] - (a['hip'][1] + b['hip'][1]) / 2) * h, k['hip'][2] + .045 * h)
        k['fy'] = AIR['fy'] * h; k['fw'] = k['fw'] + .022 * h; k['fp'] = k['fp'] + 14 * h; k['bend'] = k['bend'] + 4 * up
        return k
    if t < .16: return dict(PLK)
    if t < .35: return jump(PLK, TUCK, (t - .16) / .19)
    if t < .42: s = np.sin(np.pi * (t - .35) / .07); return {**TUCK, 'hip': (0, TUCK['hip'][1] - .022 * s, TUCK['hip'][2])}      # the landing gives a little
    if t < .60: return dict(TUCK)
    if t < .79: return jump(TUCK, PLK, (t - .60) / .19)
    if t < .86: s = np.sin(np.pi * (t - .79) / .07); return {**PLK, 'hip': (0, PLK['hip'][1] - .020 * s, PLK['hip'][2])}
    return dict(PLK)
ex('Groiners', 'ad hf.7 q.5 co.5', [groiner(j / 50) for j in range(50)], 2.6, None, {'fo': 8, 'th': (0, .2, 1), 'el': (.6, .1, -.8), 'hw': (.165, 0, .30), 'fl': 1}, flow=True,
   root='fix', arm='mix', palm=True, rig=hand_rig('flat'), hands=dict(L=floor_at(0.165, 0.3, fingers=(0, 0, 1)), R=floor_at(0.165, 0.3, fingers=(0, 0, 1))), fast=True, gear=mat(-1.2, .7), camera=(1, .28, .5), **ids('kinetic-groiners'))

# --- on hands and knees, one bent knee draws a large circle
QUAD_ = dict(lean=90, hf=90, kb=90, ap=62, ha=1, h=(.185, 0, .50), el=(.5, 0, -1), hy=0, pin=(0, .056, 0), nod=-10)
CIRCLE = [(78, 14, 100), (118, 16, 128), (106, 44, 118), (74, 60, 96), (38, 48, 80), (16, 20, 84), (44, 6, 92)]      # hip forward, out, knee bend
ex('Hip Circles (prone)', 'ab ad.8 g.6', [dict(hfR=f, haR=a, kbR=k, pturn=max(0, a - 16) / 16) for f, a, k in CIRCLE], 4.6,
   None, {**QUAD_, 'apR': 30}, flow=True, root='pin', at='kneeL', axes=(0, 1, 1), leg='fk', arm='flat', rig=hand_rig('flat'), hands=dict(L=floor_at(0.185, 0.5, fingers=(0, 0, 1)), R=floor_at(0.185, 0.5, fingers=(0, 0, 1))), gear=mat(-.75, .85), camera=(1, .6, -.15), **ids('kinetic-hip-circles-prone'))

# --- on hands and knees, one leg extends up and back until hip and knee are straight
ex('Rear Leg Raises', 'q g.8 h.5', [dict(hfR=87, kbR=90, apR=62), dict(hfR=-8, kbR=4, apR=36, nod=-18)], 3.2, [(0, 0), (.08, 0), (.42, 1), (.58, 1), (.93, 0), (1, 0)], QUAD_,
   root='pin', at='kneeL', axes=(0, 1, 1), leg='fk', arm='flat', rig=hand_rig('flat'), hands=dict(L=floor_at(0.185, 0.5, fingers=(0, 0, 1)), R=floor_at(0.185, 0.5, fingers=(0, 0, 1))), gear=mat(-1.05, .85), camera=(1, .25, .15), **ids('kinetic-rear-leg-raises'))

# --- standing, one hand on the back of a chair
CHX = .39
def by_chair(g): chair(g, -(CHX + .185), .02, face=-90, h=.60)
HOLDS = dict(fwL=.040, foL=4, knL=(.05, 0, 1), kbL=4, drop=-.005, hL=(CHX - .02, 1.05, .16), thL=(0, 0, 1), elL=(.5, -.2, -1), uR=(.52, -1, .22), elR=(.4, 0, -1), ebR=16, twR=82)
ST = dict(legR='fk', lf='w', stand='L', root='high', armR='fk', armL='ik', hand='w', soft=True, rig=hand_rig('flat'), hands=dict(L=floor_at(CHX, .19, y=1.006, fingers=(.3, 0, 1))), gear=by_chair)
ex('Side Leg Raises', 'ab g.8 ad.4', [dict(haR=-19, hfR=27, apR=-4, pside=2, side=-2), dict(haR=12, hfR=16, apR=-8, pside=6, side=-6), dict(haR=47, hfR=0, pside=-5), dict(haR=12, hfR=16, apR=-8, pside=6, side=-6)], 2.4, None,
   {**HOLDS, 'hip': (-.035, 0, 0), 'kbR': 3, 'hrR': 0}, flow=True, camera=(.25, .16, 1), **ST, **ids('kinetic-side-leg-raises'))
def front_swing(t):
    hf = 29 - 49 * np.cos(2 * np.pi * t); low = np.exp(-(hf / 22) ** 2)      # the knee gives a little where the foot passes the floor
    return dict(hfR=hf, kbR=4 + 17 * low, apR=-4 - 8 * low, lean=.5 - 4.5 * (hf - 29) / 49)
ex('Front Leg Raises', 'h hf.7 g.4', [front_swing(j / 24) for j in range(24)], 2.4, None,
   {**HOLDS, 'hip': (-.025, 0, 0), 'haR': 3, 'pside': 5, 'side': -5}, flow=True, camera=(1, .14, .45), **ST, **ids('kinetic-front-leg-raises'))

# --- face down, arms out to the sides, one bent leg crosses behind the back to the other side
# (ankle from the hips, knee pole, toes down, pelvis roll, chest twist, height of the hips): flat, knee bending on the floor, over, down
PATH = [((.13, -.112, -.86), (0, -1, 0), 80, 0, 0, .172),
        ((.13, -.03, -.845), (.02, -1, -.05), 77, 0, 0, .212),
        ((.13, .13, -.75), (.06, -1, -.15), 68, 3, -3, .213),
        ((.11, .27, -.52), (.12, -1, -.35), 55, 14, -12, .232),
        ((-.20, .33, -.20), (.15, -.2, -1), 45, 42, -34, .250),
        ((-.66, -.17, .26), (.15, .35, -1), 40, 62, -52, .275)]
ROWS = np.array([[*f, *k, ap, pt, tw, hy] for f, k, ap, pt, tw, hy in PATH], float)
AT = np.r_[0, np.cumsum(np.linalg.norm(np.diff(ROWS[:, :3], axis=0), axis=1))]      # by the way the ankle goes, so that its speed is even
SLOPE = np.gradient(ROWS, AT, axis=0)
def along(u):
    """u 0..1 along the whole way, smooth through every point."""
    x = u * AT[-1]; j = min(len(AT) - 2, int(np.searchsorted(AT, x, 'right')) - 1); h = AT[j + 1] - AT[j]; t = (x - AT[j]) / h
    return ROWS[j] * (2 * t ** 3 - 3 * t ** 2 + 1) + SLOPE[j] * h * (t ** 3 - 2 * t ** 2 + t) + ROWS[j + 1] * (-2 * t ** 3 + 3 * t ** 2) + SLOPE[j + 1] * h * (t ** 3 - t ** 2)
def cross_(u):
    v = along(u); ft, kn, ap, pt, tw, hy = tuple(v[:3]), tuple(v[3:6]), *v[6:]
    flat_ft, flat_kn, flat_ap = PATH[0][:3]; still = (flat_ft[0], flat_ft[1] - (hy - PATH[0][5]), flat_ft[2])      # the other leg stays on the floor while the hips lift
    return dict(ftL=still, knL=flat_kn, apL=flat_ap, ftR=ft, knR=kn, apR=ap, pturn=pt, twist=tw, hip=(0, hy, -.10))
def iron(t):
    half = t >= .5; t = t % .5 * 2
    soft = lambda x: .5 - .5 * np.cos(np.pi * np.clip(x, 0, 1))
    u = float(soft((t - .02) / .46) if t < .50 else soft((.99 - t) / .45))
    return mirror(cross_(u)) if half else cross_(u)
ex('Iron Crosses (stretch)', 'q hf.8 lb.5 g.4', [iron(j / 96) for j in range(96)], 8.8, None,
   {'lean': 90, 'nod': -16, 'h': (.695, 0, .42), 'hy': -90, 'el': (0, 1, -.3)}, flow=True,
   root='fix', leg='follow', arm='flat', rig=hand_rig('flat'), hands=dict(L=floor_at(0.695, 0.42, fingers=(1, 0, 0)), R=floor_at(0.695, 0.42, fingers=(1, 0, 0))), gear=mat(-1.15, .75), camera=(.75, .95, -.55), **ids('kinetic-iron-crosses-stretch'))
