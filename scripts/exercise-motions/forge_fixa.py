"""Forge: seven exercises whose upstream clip was judged wrong, written again."""
from lib import *
import importlib
import numpy as np
from gym import Piece
from flow import Flow
from gear import PAD, FRAME, DARK
# importing a set here, before the build does, must not file its exercises under this one
for name_ in ('h_press', 'i_raise', 'j_arms', 'g_push'):
    n_ = len(ALL); importlib.import_module('sets.' + name_); [e.setdefault('set', name_) for e in ALL[n_:]]
from sets.h_press import CH, SITP, seat_back
from sets.i_raise import PRONEI, PIK
from sets.j_arms import PRE, PU_, PE
from sets.g_push import dip_machine

def on_pad(P, s, look):
    """A pad of a finished bench as a rest for root='sit'."""
    def at(sw, p): M = P.group(s['group'])[:, :3]; return (*P.face(s, V(*look)), M @ s['axes'][0], M @ s['axes'][1], s['half'][0], s['half'][1])
    return at
def forge(i, name, muscle, keys, seconds=3.2, times=REP, base=None, **kw): ex(name, muscle, keys, seconds, times, base, id='forge-' + i, **kw)

# --- spider curl: chest on the incline bench, the upper arms hang straight down and stay there
def short_incline(g):
    """The incline bench of i_raise with its high end 12 cm shorter, so that the dumbbells pass over it at the top."""
    C = g.M[0][1][:, :3]; n, t = C @ V(0, 0, -1), C @ Y; c = g.pad(('chest',), n, (.28, .40, .08), centre=g.at('waist') + t * .21); e = c - n * .11; g.beam(e - t * .16, e + t * .16, .06); f, h = e + t * .10, e - t * .12
    g.beam([0, .03, f[2]], f, .06); g.beam([0, .03, h[2] - .02], h, .06); g.beam([0, .03, h[2]], [0, .03, f[2]], .06); [g.box([0, .025, z], [.55, .05, .06]) for z in (f[2], h[2])]
forge('spider-curl', 'Spider Curl', 'bi fa.5', [dict(u=(.10, -1, .07), eb=8), dict(u=(.10, -1, .15), eb=124)], base={**PRONEI, 'hip': (0, .80, -.32), 'fz': -.66, 'el': (.05, 0, -1), 'tw': 4}, prop='dumbbell', held='LR', **{**PIK, 'gear': short_incline, 'af': 'w', 'rig': 'grip'})

# --- seal row: face down on a high narrow bench, the bar comes up to the underside of the pad
SEAL = dict(lean=90, hip=(0, 1.00, 0), hf=-3, kb=8, ha=2, ap=52, nod=-14)
def seal_bench(g):
    """Narrow pad from under the upper chest to the shins. Its legs stand behind the path of the bar."""
    q = g.skin(('chest', 'pelvis')); top = np.percentile(q[:, 1], .5) + .010; z0 = g.at('ankleL')[2] + .22; z1 = g.at('shoulderL')[2] + .07; T = .05
    g.slab(V(0, top, (z0 + z1) / 2), Y, (.24, z1 - z0, T), PAD); under_ = top - T; a, b = z0 + .10, g.at('hips')[2] + .06
    g.beam(V(0, under_ - .025, a - .05), V(0, under_ - .025, b + .05), .05)
    for z in (a, b): g.beam([0, .03, z], [0, under_ - .03, z], .07); g.box([0, .025, z], [.56, .05, .08])
    g.beam([0, .12, a], [0, .12, b], .05)
forge('seal-row', 'Seal Row', 'ub la.8 rd.7 bi.5', [dict(bar=(.0, .62)), dict(bar=(-.20, .268))], 3.2, REP, {**SEAL, 'th': (-1, 0, 0), 'gw': .20, 'el': (.8, -.1, -1)},
      prop='bar', arm='bar', barf='press', af='c', root='fix', leg='fk', rig='grip', gear=seal_bench, camera=(1, .14, .55))

# --- machine chest press: long levers hang from the top, so the handles go forward at the height of the middle of the chest
def chest_keys(z0=.13, z1=.60, x=.12, y=-.14, arm=.90):
    mid = (z0 + z1) / 2
    return [dict(h=(x, y + arm - np.sqrt(arm * arm - (z - mid) ** 2), z)) for z in (z0, mid, z1)], (y + arm, mid)
def top_levers(axle, x=.40, post=.49):
    """h_press.sit_machine with the uprights outside the levers, which turn about one axle across the top. axle: (up, forward) from the shoulders."""
    def g_(g):
        a, c = seat_back(g); m = (g.at('shoulderL') + g.at('shoulderR')) / 2; ax = V(0, *(m[1:] + np.array(axle) * g.S)); zb = c[2] - .52
        g.tube([-post - .04, ax[1], ax[2]], [post + .04, ax[1], ax[2]], .022)
        for s in (-1, 1):
            k = 'L' if s < 0 else 'R'; g.handle(k); f = lambda i, k=k, s=s: V(s * x, *g.grip(k, i)[1:]); g.move(1, .045, .045, FRAME, lambda i, s=s: V(s * x, *ax[1:]), f); g.rod(f, lambda i, k=k: g.grip(k, i), .013)
            g.tube([s * x - .035, ax[1], ax[2]], [s * x + .035, ax[1], ax[2]], .04, DARK); g.beam([s * post, 0, ax[2]], [s * post, ax[1] + .05, ax[2]], .055); g.box([s * post, .03, (ax[2] + c[2]) / 2], [.06, .05, abs(ax[2] - c[2]) + .7])
        g.beam([-post, .08, ax[2]], [post, .08, ax[2]], .05)
        g.tower(min(ax[2], c[2] - .30) - .22, .5, height=1.7)
    return g_
KC, AXLE = chest_keys()
forge('machine-chest-press', 'Machine Chest Press', CH, [KC[0], KC[1], KC[2], KC[1]], 3.4, [0, .24, .52, .76], {**SITTING, 'th': (-1, 0, 0), 'el': (1, -.75, -.25)},
      flow=True, root='fix', arm='ik', rig='grip', gear=top_levers(AXLE), camera=(.9, .2, .75))

# --- machine dip: the elbows go straight back beside the ribs, the hands push down beside the hips
forge('machine-dip', 'Machine Dip', 'tr ch.7 fd.5', [dict(h=(.05, -.30, .05), th=(0, .75, 1)), dict(h=(.06, -.575, .07), th=(0, .1, 1))], 3.2, REP, {**SITTING, 'lean': 6, 'el': (-.08, .1, -1)},
      root='fix', arm='ik', rig='grip', gear=dip_machine, camera=(1, .22, .6))

# --- Arnold press, sitting: starts with the palms to the face, turns them out on the way up
def upright(piece='bench-75', deep=.20):
    """Sits the last exercise on a finished bench with its back nearly upright."""
    e = ALL[-1]; b, m = e['spec']['base'], e['spec']['modes']; hz = b['hip'][2]; P = Piece(piece, (0, 0, hz - deep))
    back = P.spot('back|^pad', 'uphol'); seat = max(P.spots('seat', 'uphol'), key=lambda s: s['area'])
    a = back['axes'][0]; a = a if a[2] < 0 else -a; b['lean'] = -90 + np.degrees(np.arctan2(a[1], -a[2]))
    m.update(root='sit', piece=P, sit=[(('chest', 'pelvis'), on_pad(P, back, (0, .1, 1))), (('pelvis', 'thigh'), on_pad(P, seat, (0, 1, 0)))])
    b['hip'] = (0, b['hip'][1] + .06, hz); e['gear'] = lambda g: g.place(g.piece)
ARN = [dict(h=(-.03, .02, .21), th=(1, .1, .1), el=(.25, -1, .25)), dict(h=(.14, .20, .11), th=(.1, .1, -1), el=(.9, -1, .35)), dict(h=(-.01, .63, .02), th=(-1, 0, -.15), el=(1, -.4, .3), sh=(-.004, .03, 0))]
forge('arnold-press', 'Arnold Press', 'fd sd.7 tr.7', [*ARN, ARN[1]], 3.8, [0, .22, .48, .76], {**SITP, 'fw': .19, 'fo': 22, 'fz': .15}, flow=True, prop='dumbbell', held='LR', root='fix', arm='ik', rig='overhead', load=.15, camera=(.8, .2, 1))
upright()

# The engine turns a hand with its forearm or lays it level. A hand that rests on a slope is turned here,
# for the exercises that give rest_on=(grip, way out of the surface, way of the fingers), right hand, in metres of the male body.
def turned_hands():
    old = Flow.pose
    def pose(self, i, hips):
        out = old(self, i, hips)
        if 'rest_on' in self.g:
            at, n, f = (V(*v) for v in self.g['rest_on']); n = unit(n); f = unit(f - n * (f @ n)); rest = np.stack([X, unit(V(0, .40, .92)), unit(V(0, -.92, .40))])      # thumb side, palm, fingers of the fist
            Q = np.stack([unit(np.cross(-n, f)), -n, f], 1) @ rest; out['hands']['R'] = (at * self.S, lambda axis: Q, out['hands']['R'][2])
        return out
    Flow.pose = pose
turned_hands()

# --- kickback, one arm: split stance, the free hand on the front thigh, only the elbow of the working arm moves
KICK = dict(fw=.075, fo=8, fzR=.22, fzL=-.22, fpL=20, kn=(.12, 0, 1), drop=.065, lean=62, nod=-16,
            uL=(.13, -1, -.29), elL=(0, 0, -1), twL=90, elR=(1, .1, -.45))
forge('dumbbell-kickback', 'Dumbbell Triceps Kickback', 'tr', [dict(ebL=94), dict(ebL=6)], 3.0, REP, KICK, af='c', armR='flat', rest_on=((.118, .688, .077), (.25, .55, .8), (-.45, -.7, .55)), prop='dumbbell', held='L', rig='grip', camera=(-1, .2, .35))

# --- preacher curl with dumbbells, one arm after the other
def preacher_bench():
    """The finished preacher bench, as s_machines sets it up, with the upper arms 9 degrees lower: flat on the slope of the pad."""
    e = ALL[-1]; P = Piece('preacher-curl-bench'); pad, seat = P.spot('^arm-pad', 'uphol'), P.spot('^seat', 'uphol'); edge = P.face(pad, unit(V(0, .77, .64)))[0] + unit(V(0, .64, -.77)) * (pad['half'][1] + .004)
    down = lambda S: np.radians(53 if S > .97 else 45); s = e['spec']; s['base'] = {**s['base'], 'hip': (0, .69, -.36), 'lean': 22, 'sh': (0, .004, .030), 'fz': .185, 'fy': .085, 'fw': .105, 'fo': 6}
    s['modes'].update(root='sit', piece=P, own=lambda S: {'u': V(0, -np.sin(down(S)), np.cos(down(S)))}, sit=[(('pelvis', 'thigh'), on_pad(P, seat, (0, 1, 0))), (('chest',), lambda sw, p: (edge + V(0, -.05, .020), V(0, 0, -1)))]); e['gear'] = lambda g: g.place(g.piece)
P0, P1 = 14, 122
forge('preacher-curl-dumbbell', 'Dumbbell Preacher Curl', 'bi fa.5', [dict(ebL=P0, ebR=P0), dict(ebL=P1, ebR=P0), dict(ebL=P0, ebR=P1)], 5.6, ALT,
      {**PRE, 'u': PU_, 'el': V(*PE) + V(-.16, 0, 0), 'tw': 2}, prop='dumbbell', held='LR', root='fix', rig='grip', camera=(1, .26, .6))
preacher_bench()
