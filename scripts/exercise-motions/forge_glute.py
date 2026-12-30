"""Forge glute and hip mobility: figure fours, knees to chest, crossovers, strap, pigeon, ball hug, pelvic tilts.

Every hand that holds or rests on something is laid there by forge_hands (limbs, mat, hips, ball). In on(): L is the
person's right hand, and `way` is (out, up, forward) of the body part as it stands."""
from lib import *
import numpy as np
from gear import BLUE, STRAP
from sets import forge_hands as hands_
from sets.forge_hands import on, plane, floor_at, fist, hand_rig

hands_.SHAPES['gball'] = (.28, 50)      # fingers that close on a big ball
hands_.SHAPES['strap'] = (.017, 210)
SLOW = [(0, 0), (.06, 0), (.34, 1), (.68, 1), (.94, 0), (1, 0)]
THIGH, SHIN = .43, .42
# --- lying on the back, head towards -z. Right side of the body (L) at -x
BACK = dict(lean=-90, hip=(0, .11, 0), floor=.012, nod=4, fw=.07, fo=6, kn=(.05, 1, 0))
def lying(name, id, m, keys, legs, base={}, gear=None, sec=7.0, times=SLOW, **kw):
    ex(name, m, keys, sec, times, {**BACK, **base}, id=id, root='rest', on=('pelvis', 'chest'), rig=kw.pop('rig', None) or hand_rig('wrap'), gear=gear or (lambda g: g.mat(-1.0, 1.15)),
       camera=kw.pop('camera', (1, .42, .55)), **{**legs, **kw})
def leg(k, knee, ankle, hip=.092):
    """ik leg from where knee and ankle are, measured from the middle of the hips in (x, up, towards the feet)."""
    sd = -1 if k == 'L' else 1; h = V(sd * hip, 0, 0); n = unit(V(*knee) - h) * THIGH; kne = h + n; s = unit(V(*ankle) - kne) * SHIN; a = kne + s
    pole = n - (a - h) * (n @ (a - h)) / ((a - h) @ (a - h))
    return {'ft' + k: (sd * a[0], a[1], a[2]), 'kn' + k: tuple(unit(V(sd * pole[0], pole[1], pole[2])))}
def rest(x, z, fingers=(1, 0, 0), **kw): return floor_at(x, z, y=.012, fingers=fingers, **kw)
FLAT = lambda k: {'hf' + k: 2, 'kb' + k: 4, 'ha' + k: 3, 'ap' + k: 12}
def thigh(hf): return V(0, np.sin(np.radians(hf)), np.cos(np.radians(hf)))
def bent(k, hf, kb, ha=0):
    """Leg in the air, hip bent hf, knee bent kb."""
    return {'hf' + k: hf, 'kb' + k: kb, 'ha' + k: ha, 'ap' + k: 8}

# 1. figure four: the right ankle on the left knee, both hands behind the left thigh
def four(hf, kb):
    h = V(.092, 0, 0); front = V(0, np.cos(np.radians(hf)), -np.sin(np.radians(hf))); a = h + thigh(hf) * .385 + front * .118 + V(-.035, 0, 0)
    d = a - V(-.092, 0, 0); out = unit(V(-1, .10, .22)); out = unit(out - d * (out @ d) / (d @ d)); L = np.linalg.norm(d); x = (THIGH**2 - SHIN**2 + L*L) / (2 * L); r = np.sqrt(max(0, THIGH**2 - x*x))
    knee = V(-.092, 0, 0) + unit(d) * x + out * r
    return {**bent('R', hf, kb, 3), **leg('L', knee, a)}
L1 = dict(legR='fk', legL='follow')
lying('Ankle On The Knee', 'forge-kinetic-ankle-on-the-knee', 'g ab.6', [four(100, 85), four(112, 85)], L1, {'u': (.5, .4, .77), 'el': (1, -.1, .1), 'eb': 40}, arm='fk',
      hands=dict(L=on('hamstring', 'R', at=.7, way=(-.6, 0, -1), fingers=(1, 0, 0)), R=on('hamstring', at=.75, way=(1, 0, -.6))))

# 2. knee across the body: the knee stays high, the right hand holds it down, the left arm lies out, the head turns left
ACROSS = dict(uR=(1, 0, -.05), elR=(0, 0, -1), ebR=6, twR=0, uL=(.2, .5, .8), elL=(.9, .1, .3), ebL=40)
L2 = dict(legR='follow', legL='fk')
def across(k, a, look, extra={}): return dict(pturn=a, twist=-a, look=look, **k, **extra)
lying('Knee Across The Body', 'forge-kinetic-knee-across-the-body', 'g ab.8 lb.6',
      [across(leg('R', (-.06, .40, -.14), (.10, .16, .24)), -14, 0), across(leg('R', (-.33, .10, -.14), (-.13, .11, .24)), -46, 40)], L2,
      {**FLAT('L'), **ACROSS}, arm='fk', rig=hand_rig(L='lay', R='flat'), hands=dict(L=on('thigh', 'R', at=.75, way=(1, 0, .5), fingers=(0, 0, -1), spin=45), R=rest(.76, -.47)), camera=(.55, .75, .8))

# 3. crossover without the partner: the same legs, both arms out to hold the shoulders down, nothing holds the knee
TEE = dict(u=(1, 0, .09), el=(0, 0, -1), eb=6, tw=0)
lying('Lying Crossover', 'forge-kinetic-lying-crossover', 'ab g.8 lb.4',
      [across(leg('R', (.092, .44, -.06), (.11, .12, .28)), 0, 0), across(leg('R', (-.36, .03, .08), (-.16, .02, .44)), -58, 0, {'hfL': 9})], L2,
      {**FLAT('L'), **TEE}, arm='fk', rig=hand_rig('flat'), hands=dict(L=rest(.76, -.47), R=rest(.76, -.47)), camera=(.55, .8, .75))

# 4. lying glute: the other leg flat, the shin across the chest, one hand on the knee and one on the ankle
def cradle(y, z): return leg('L', (-.21, y, z), (.21, y - .01, z + .02))
L4 = dict(legL='follow', legR='fk')
lying('Lying Glute', 'forge-kinetic-lying-glute', 'g ab.6', [cradle(.36, -.22), cradle(.27, -.40)], L4, {**FLAT('R'), 'u': (.2, .4, .9), 'el': (1, -.3, .1), 'eb': 40}, arm='fk',
      hands=dict(L=on('knee', way=(1, 0, .3)), R=on('ankle', 'L', way=(1, 0, 0))))

# 8. both knees to the chest, the arms under the knees
def both(hf, kb, up=0): return {**bent('L', hf, kb, 2), **bent('R', hf, kb, 2), 'lean': -90 - up, 'bend': up}
L8 = dict(leg='fk')
ARMS_IN = {'u': (.2, .4, .9), 'el': (1, -.12, .08), 'eb': 40}
lying('Hug Knees To Chest', 'forge-kinetic-hug-knees-to-chest', 'lb g.8', [both(112, 92, 4), both(132, 98, 12)], L8, ARMS_IN, arm='fk',
      hands=dict(L=on('hamstring', at=.66, way=(1, 0, -.6)), R=on('hamstring', at=.66, way=(1, 0, -.6))))
# 9. one knee to the chest, the other leg flat
lying('One Knee To Chest', 'forge-kinetic-one-knee-to-chest', 'g h.5 lb.5', [bent('L', 108, 90), bent('L', 130, 96)], L8, {**FLAT('R'), **ARMS_IN}, arm='fk',
      hands=dict(R=on('hamstring', 'L', at=.5, way=(-.8, 0, -1), fingers=(1, 0, 0)), L=on('hamstring', at=.75, way=(1, 0, -.6))))

# 7. strap round the right foot, the straight leg goes over to the left
def strap(g):
    g.mat(-1.0, 1.15)
    toe = lambda i: g.M[i][g.J.index('footL')][:, :3]
    mid = lambda i: g.sole('L', i, .006, .06)
    side = lambda i, s: mid(i) + toe(i) @ V(s * .058, 0, 0)
    g.move(1, .032, .008, STRAP, lambda i: side(i, -1), lambda i: side(i, 1))
    for s in (-1, 1): g.stretch(lambda i, s=s: side(i, s), lambda i, s=s: g.grip('R', i) + V(s * .012, 0, 0), .028, STRAP)
    g.stretch(lambda i: g.grip('R', i), lambda i: g.grip('R', i) + V(.02, -.16, -.01), .028, STRAP)
def over(hf, ha): return {**bent('L', hf, 3, ha), 'apL': -6}
lying('IT Band and Glute Stretch', 'forge-kinetic-it-band-and-glute-stretch', 'ab g.8',
      [dict(**over(46, -10), pturn=0, twist=0, hR=(.34, .34, -.14)), dict(**over(62, -33), pturn=55, twist=-55, hfR=5, hR=(.52, .28, -.22))], dict(leg='fk'),
      {**FLAT('R'), 'uL': TEE['u'], 'elL': TEE['el'], 'ebL': 6, 'twL': 0, 'thR': (0, .3, -1), 'elR': (1, -.15, .2)}, armL='fk', armR='ik', hand='w', soft=True, gear=strap, rig=hand_rig(L='flat', R='strap'), hands=dict(L=rest(.76, -.47), R=fist()), camera=(.75, .5, .85))

# 11. tailbone first, then the whole spine up to the neck
TUCK = dict(lean=-114, bend=24, nod=5, fy=0)
ARMS = dict(h=(.29, 0, -.47), el=(1, .2, 0), hy=-8)
ex('Pelvic Tilt Into Bridge', 'lb g.7 co.5', [dict(lean=-90, bend=0, nod=5), TUCK, {**up_(31), 'nod': 30}], 7.6, [(0, 0), (.06, 0), (.22, 1), (.34, 1), (.52, 2), (.66, 2), (.80, 1), (.94, 0), (1, 0)],
   {**BRIDGE, 'fz': -.02}, id='forge-kinetic-pelvic-tilt-into-bridge', leg='plant', arm='fk', rig=hand_rig('flat'), hands=dict(L=rest(.56, -.51, fingers=(.7, 0, .7)), R=rest(.56, -.51, fingers=(.7, 0, .7))), gear=lambda g: g.mat(-1.5, .6), **{**ONBACK, 'camera': (1, .2, .12)})

# 12. standing: the pelvis rocks forward and back twice, then the tailbone stays tucked under
BACKW = dict(lean=23, bend=-25, drop=.012)
UNDER = dict(lean=-20, bend=25, drop=.026)
ex('Standing Pelvic Tilt', 'lb g.7 co.6', [dict(lean=0, bend=0, drop=.016), BACKW, UNDER], 7.0,
   [(0, 0), (.05, 0), (.17, 1), (.30, 2), (.42, 1), (.56, 2), (.86, 2), (.97, 0), (1, 0)], {**HIPS, 'fw': .058, 'fo': 6, 'kn': (.06, 0, 1), 'nod': 0},
   id='forge-kinetic-standing-pelvic-tilt', root='high', rig=hand_rig('lay'), hands=dict(L=on('hip'), R=on('hip')), camera=(1, .12, .22))

# 5. seated glute: right ankle on the left knee, lean over the shin
SEAT5 = dict(hip=(0, .11, -.20), floor=.012, fw=.085, fo=6, kn=(.08, 1, 0))
def sit5(lean, bend): return dict(lean=lean, bend=bend, nod=-lean * .35, **leg('L', (-.36, .19, .30), (.10, .28, .42)))
L5 = dict(legL='follow', legR='plant')
ex('Seated Glute', 'g ad.4 ab.6', [sit5(2, 8), sit5(18, 12)], 7.0, SLOW, {**SEAT5, 'fzR': .49, 'u': (.3, -.5, .8), 'el': (1, -.4, -.3), 'eb': 50}, id='forge-kinetic-seated-glute', root='rest', on=('pelvis', 'thigh'), arm='fk',
   rig=hand_rig('lay'), hands=dict(L=on('knee'), R=on('knee', way=(-.7, 0, 1))), gear=lambda g: g.mat(-.75, .85), camera=(.55, .35, 1), **L5)

# 6. pigeon: right shin across under the hips, left leg long behind, then fold over the front shin
def pigeon(y, lean, bend, hz, **k):
    front = leg('L', (-.27, -.13, .35), (.16, -y + .115, .22))
    back = leg('R', (.11, -y + .14, -.40), (.12, -y + .095, -.845))
    back['knR'] = (0, -1, 0)
    return dict(hip=(0, y, 0), lean=lean, bend=bend, nod=-lean * .3, **front, **back, **k)
UP6 = pigeon(.215, 56, -24, 0, hL=(.29, 0, .30), hR=(.25, 0, .32), el=(.3, 0, -1))
DOWN = pigeon(.215, 72, 6, 0, hL=(.21, 0, .46), hR=(.16, 0, .48), el=(.7, .2, -.6))
def tips(a, b):
    """Where a hand is on the mat: near while upright, forward with the fold. Heel up 30 degrees, so the wrist is not folded back."""
    def at(t):
        u = float(np.interp(t, *zip(*SLOW))); u = u * u * (3 - 2 * u); return (a[0] + (b[0] - a[0]) * u, .082, a[1] + (b[1] - a[1]) * u)
    return plane(at, (0, .866, .5), (0, -.5, .866))
ex('Pigeon Stretch', 'g ad.5 hf.6', [UP6, DOWN], 8.0, SLOW, {'apL': 30, 'apR': 55, 'hy': 6}, id='forge-pigeon-stretch', root='fix', leg='follow', arm='flat', rig=hand_rig('flat'),
   hands=dict(L=tips((.39, .30), (.28, .46)), R=tips((.36, .32), (.25, .48))), gear=lambda g: g.mat(-1.0, 1.0, .9), camera=(.9, .4, .65))

# 10. ball hug: deep sit behind the ball, a leg on each side of it, the arms round it
R10 = .26; Z10 = .45       # the ball's radius and how far in front it stands
def ball10(g):
    g.mat(-.55, 1.0, .9); g.fix(2, 2 * R10, 2 * R10, BLUE, (0, .012, Z10), (0, .012 + 2 * R10, Z10))
def on_ball(out, up, forward):
    """A hand on the ball, on the side (out, up, forward) of its middle. The plane is tipped 13 degrees toward the fingers, which would stand off the ball."""
    d = unit(V(out, up, forward)); f = V(-d[2], -.7, d[0]); f = unit(f - d * (f @ d)); c, s = np.cos(np.radians(13)), np.sin(np.radians(13))
    return plane(tuple(V(0, .012 + R10, Z10) + d * (R10 - .002)), tuple(d * c + f * s), tuple(f * c - d * s), spin=8)
ex('Hug A Ball', 'lb g.7 ca.4', [dict(hip=(0, .31, -.12), lean=24, bend=10, nod=-14), dict(hip=(0, .235, -.10), lean=26, bend=23, nod=-10)], 7.0, SLOW,
   {'fw': .205, 'fo': 36, 'fz': .23, 'kn': (1.15, 0, 1), 'u': (.6, -.4, .7), 'el': (.96, -.08, -.22), 'eb': 40}, id='forge-kinetic-hug-a-ball', root='fix', arm='fk', rig=hand_rig('gball'), hands=dict(L=on_ball(.9, .15, .45), R=on_ball(.9, .15, .45)), gear=ball10, camera=(.7, .3, 1))
