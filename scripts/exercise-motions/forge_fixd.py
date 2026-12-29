"""Forge exercises whose library clip was judged wrong or badly made: lateral band walk, leg press calf raise, pendulum, reverse hack,
lying leg curl, donkey calf raise machine, plate back extension and incline fly. Machine helpers are copies of the small ones in s_machines,
which cannot be imported from here: it changes exercises of sets that are read after this file."""
from lib import *
from gym import Piece
from gear import FRAME, STEEL, PAD, DARK, RUBBER, BLUE
from sets.c_legs import PRONE, CURL, prone_bench
from sets.d_hinge import BALL
from sets.e_glutes import backext, calf, BM
from sets.f_bench import fly, FLY, over

SIDE = lambda k: -1 if k == 'L' else 1
def pads(P, *who):
    """Constraints for root='sit': (names of the skin, spot, where its face looks, sweep or None)."""
    def one_(s, look, f):
        def at(sw, p): d = f(sw, p) if f else {}; M = P.group(s['group'], **d)[:, :3]; return (*P.face(s, look, **d), M @ s['axes'][0], M @ s['axes'][1], s['half'][0], s['half'][1])
        return at
    return [(names, one_(s, V(*look), f)) for names, s, look, f in who]
def lean_of(P, s, **drive):
    a = P.group(s['group'], **drive)[:, :3] @ s['axes'][0]; a = a if a[1] > 0 else -a; return float(np.degrees(np.arctan2(a[2], a[1])))
def bigger(p, sw, k): return float(np.clip(sw + (1 - p['S']) * k, -.25, 1.25))      # a smaller body starts further into the way of the machine
def mine(forge, name, m, keys, seconds, times, base, **kw): ex(name, m, keys, seconds, times, base, id='forge-' + forge, **kw)

# --- lateral band walk: two steps to one side and two back. The feet are [left, right] in shares of height from the middle of the room
def lateral_walk():
    feet = [(-.225, -.035), (-.225, .095), (-.095, .095), (-.095, .225), (.035, .225), (-.095, .225), (-.095, .095), (-.225, .095), (-.225, -.035)]      # 25 cm steps, never narrower than the start
    hands = {'u': (.20, -.72, .50), 'el': (.8, -.5, -.5), 'eb': 122, 'tw': 62}
    def key(i):
        L, R = feet[i]; return dict(fwL=-L, fwR=R, hip=((L + R) / 2 * 1.82, 0, 0), drop=.115 if i % 2 == 0 else .110)
    keys = [key(i) for i in range(8)]; times = []
    for i in range(8): times += [(i / 8, i), ((i + .12) / 8, i)]
    times.append((1., 0))
    mine('band-lateral-walk', 'Band Lateral Walk', 'ab g.9', keys, 6.8, times, {**hands, 'fo': 4, 'lean': 30, 'nod': -12, 'kn': (.16, 0, 1)}, root='high', af='c', lift=.085,
         gear=lambda g: g.loop('shin', .10, n=32, gap=.008), camera=(.45, .2, 1))
lateral_walk()

# --- calf raise on the 45 degree leg press: the knees hold one angle, so the sled goes where the ankles send it
def calf_press():
    P = Piece('leg-press-45', turn=180); plate, back, seat = P.spot('^sled', 'grip'), P.spot('^back'), P.spot('^seat'); n = V(0, -.7071, -.7071); along = V(0, .7071, -.7071); hip = {}
    def note(flow, w, M, pose): hip[flow.b.h] = w['hipR'].copy(); return V(0, 0, 0)
    travel = P.group(1, sled=1.)[:, 3] - P.group(1, sled=0.)[:, 3]
    def foot(k, p, sled):
        b = p['b']; a = np.radians(-6 + 38 * p['sw' + k]); toes = along * np.cos(a) - n * np.sin(a); up = n * np.cos(a) + along * np.sin(a)
        c = P.face(plate, n, sled=0.)[0] + travel * sled; ball = c + V(SIDE(k) * .13 * p['S'], 0, 0) - along * .12 + n * max(0., np.sin(a)) * (b.toe - b.ball[2]) * 1.15      # the heels at the lower edge, clear of the crossbar under it
        mid = ball + toes * (.5 * (b.toe + b.heel) - b.ball[2]); F = np.stack([np.cross(up, toes), up, toes], 1)
        return mid, up, toes, mid + F @ (b.p['ankle' + k] * V(0, 1, 1) - V(0, .003, .5 * (b.toe + b.heel)))
    def sled(p):
        b = p['b']; h = hip.get(b.h)
        if h is None: return .3
        far = (b.thigh + b.shin) * .992; gap = lambda s: np.linalg.norm((foot('R', p, s)[3] - h) * V(0, 1, 1)) - far; lo, hi = -1.5, 1.5
        rising = gap(hi) > gap(lo)
        for _ in range(30):
            s = (lo + hi) / 2
            if (gap(s) > 0) == rising: hi = s
            else: lo = s
        return float(s)
    mine('leg-press-calf-raise', 'Leg Press Calf Raise', 'ca', [dict(sw=0), dict(sw=1)], 3.0, (.05, .40, .52, .93), dict(hip=(0, .56, -.55), lean=lean_of(P, back), bend=4, kn=(.10, 1, -.35), el=(.7, -.8, -.4), nod=16),
         root='sit', sit=pads(P, (('chest', 'pelvis'), back, (0, 1, 1), None), (('pelvis', 'thigh'), seat, UPW, None)) + [(note, lambda sw, p: V(0, 0, 0), (0, 0, 0))],
         leg='on', step=lambda k, sw, p: foot(k, p, sled(p))[:3], arm='on', rig='grip',
         hold=lambda k, sw, p: (V(SIDE(k) * GRIPS['x'], GRIPS['y'], GRIPS['z'] - .20 * (1 - p['S'])), V(0, .45, 1)),
         gear=lambda g: (g.place(P, skip=(1,), sled=lambda i: 0.), g.carry(P.d['groups'][1]['mesh'], lambda i: (P.group(1, sled=0.)[:, :3], P.group(1, sled=0.)[:, 3] + travel * sled(g.W[i]['p']))), side_grips(g)), camera=(.5, .2, -.866))
UPW = V(0, 1, 0)
GRIPS = dict(x=.265, y=.50, z=-.70)
def side_grips(g):
    for s in (-1, 1): a, z_ = V(s * GRIPS['x'], GRIPS['y'], GRIPS['z']), .065; g.tube(a - Z * z_, a + Z * z_, .016, 0x24282C); g.tube(a + Z * z_, V(s * .15, a[1] - .07, a[2] + z_), .012); g.tube(a - Z * z_, V(s * .15, a[1] - .07, a[2] - z_), .012)
calf_press()

# --- pendulum squat: from nearly straight knees to a deep squat along the arc of the arm
def pendulum():
    P = Piece('pendulum-squat', turn=180); back = P.spots('^pads', least=.1)[0]; sh = [s for s in P.spots('^pads', least=.02) if abs(s['mid'][0]) > .1]; hs = P.spots('^arm .foam')
    f = lambda sw, p: dict(swing=bigger(p, sw, 2.2)); n = V(0, .891, -.454); along = V(0, .454, .891)
    step = lambda k, sw, p: (V(SIDE(k) * .14 * p['S'], .357, .455) + along * .03, n, along)
    down = lambda sw, p: P.group(1, **f(sw, p))[:, :3] @ -unit(back['axes'][0] * np.sign(back['axes'][0][1]))
    sit = pads(P, (('chest', 'pelvis'), back, (0, 0, 1), f)) + [('shoulders', lambda sw, p: P.point(sh[0]['mid'], 1, **f(sw, p)) + down(sw, p) * (sh[0]['half'][2] + .078 * p['S']), (0, 1, 0))]
    K = [dict(sw=s, lean=lean_of(P, back, swing=s), bend=b) for s, b in ((.025, 2), (1.0, 7))]
    mine('pendulum-squat', 'Pendulum Squat', 'q g.8 ad.35', K, 4.2, LOWER, dict(hip=(0, .95, .1), bend=2, kn=(.18, .3, 1), el=(1, -.6, .2), nod=33, fo=12), root='sit', still=False, sit=sit,
         leg='on', step=step, arm='on', hold=lambda k, sw, p: P.grab(hs[0 if k == 'L' else 1], (0, 0, 1), **f(sw, p)), rig='grip',
         gear=lambda g: g.place(P, swing=lambda i: f(g.W[i]['p']['swR'], g.W[i]['p'])['swing']), camera=(1, .22, .5))
pendulum()

WEDGE, TOE, GRIP = 29, .26, (.235, 1.24, .68)      # slope added to the plate, the thin edge down the plate, a hand at the start of the sweep

# --- reverse hack squat: the hack squat machine, chest to the pad, shoulders under its pads
def reverse_hack():
    P = Piece('hack-squat', turn=180); plate, back, upper, sh = P.spot('^footplate'), P.spot('^back'), P.spot('^upper'), P.spots('^shoulder', least=.02)
    d = V(0, -.7071, -.7071); f = lambda sw, p: dict(sled=bigger(p, sw, 2.7)); out = V(0, .7071, -.7071)
    top, up_ = P.face(plate, UPW); down = unit(V(0, -up_[2], up_[1])); down = down if down[2] > 0 else -down      # the plate and the way down its slope
    q = np.radians(WEDGE); n = up_ * np.cos(q) + down * np.sin(q); toes = down * np.cos(q) - up_ * np.sin(q); low = top + down * TOE      # a wedge on the plate, its thin edge at the toes
    step = lambda k, sw, p: (low - toes * .17 + V(SIDE(k) * .14 * p['S'], 0, 0), n, toes)
    grip = lambda s, sw, p: P.group(1, **f(sw, p)) @ np.append(P.R.T @ (V(s * GRIP[0], GRIP[1], GRIP[2]) - P.T), 1)
    def gear(g):
        g.place(P, sled=lambda i: f(g.W[i]['p']['swR'], g.W[i]['p'])['sled'])
        mid = low - toes * .17; g.slab(mid, n, (.56, .36, .03), DARK, .006)
        for t in (.02, .34):
            a = low - toes * t; h = float((a - top) @ up_) - .02
            for x in (-.24, 0, .24):
                if h > .012: g.beam(a - n * .02 + X * x, a - up_ * h + X * x, .03)
        for s in (-1, 1):
            at = lambda i, dx=0., dy=0., dz=0., s=s: grip(s, g.W[i]['p']['swR'], g.W[i]['p']) + V(s * dx, dy, dz)
            g.rod(lambda i, at=at: at(i, -.045), lambda i, at=at: at(i, .045), .017, RUBBER); g.rod(lambda i, at=at: at(i, -.045), lambda i, at=at: at(i, -.06, .01, -.10), .014, FRAME)
    sit = pads(P, (('chest',), back, out, f), (('chest',), upper, out, f)) + [('shoulders', lambda sw, p: P.point(sh[0]['mid'], 1, **f(sw, p)) + d * (sh[0]['half'][2] + .062 * p['S']), tuple(d))]
    mine('reverse-hack-squat', 'Reverse Hack Squat', 'g q.9 h.5', [dict(sw=-.25, lean=45, bend=-3), dict(sw=.22, lean=63, bend=-14)], 4.0, LOWER, dict(hip=(0, .9, -.3), kn=(.14, -.5, 1), el=(0, -1, -.2), nod=-22, fo=12),
         root='sit', still=False, sit=sit, leg='on', step=step, arm='on', rig='grip', hold=lambda k, sw, p: (grip(SIDE(k), sw, p), V(-SIDE(k), 0, 0)), gear=gear, camera=(1, .22, .2))
reverse_hack()

# --- lying leg curl: the machine of the library with a longer arm, so that the roller lies just above the heels and does not slide
def lying_curl():
    P = Piece('lying-leg-curl', (.222, 0, 0), 180); hip = max(P.spots('^bench', least=.1), key=lambda s: s['mid'][2]); hs = P.spots('^frame', 'grips'); axle = P.pivot(2, 'move')
    turn = lambda g, i: float(np.clip((g.W[i]['p']['kbR'] - 6) / 98, 0, 1)); c = V(.565, axle[1], axle[2])
    def gear(g):
        g.place(P, skip=(2,), move=lambda i: turn(g, i)); r = g.roller(.87, -.085, out=.11); g.lever(axle, r, .25, .045)      # one arm, on the side of the stack
        g.tube(V(.25, axle[1], axle[2]), c, .022, STEEL); g.tube(c - X * .02, c + X * .02, .045, DARK)
        # the cam of the cable: a sector that turns with the arm, its rim where the cable lies
        full = V(0, .154, -.193) / np.hypot(.154, .193); low = V(0, -1, 0); span = np.arccos(low @ full); arc = [(low * np.sin((1 - t) * span) + full * np.sin(t * span)) / np.sin(span) * .238 for t in np.linspace(0, 1, 7)]
        at = lambda i, v: c + P.group(2, move=turn(g, i))[:, :3] @ (P.group(2, move=1.)[:, :3].T @ v)
        for u, v in zip(arc, arc[1:]): g.move(1, .022, .030, FRAME, lambda i, u=u: at(i, u), lambda i, v=v: at(i, v))
        for v in arc[::3]: g.move(1, .022, .045, FRAME, lambda i: c, lambda i, v=v: at(i, v))
    mine('lying-leg-curl', 'Lying Leg Curl', 'h ca.35', [dict(kb=8), dict(kb=112)], 3.4, None, dict(hip=(0, .72, -.1), lean=80, bend=21, hf=13, ha=4, nod=-30, el=(1, .3, .3)), root='sit', press=.022,
         sit=pads(P, (('pelvis',), hip, UPW, None)) + [('kneeR', lambda sw, p: V(0, 0, float(axle[2])), (0, 0, 1))], leg='fk', arm='on', rig='grip',
         hold=lambda k, sw, p: P.grab(hs[0 if k == 'L' else 1], (0, 0, 1)), gear=gear, camera=(1, .3, .35))
lying_curl()

# --- donkey calf raise machine: hips bent, forearms on a rest, the pad of a lever on the lower back, the balls of the feet on a step
def donkey_machine(g):
    low = g.skin(('foreL', 'foreR', 'fore0L', 'fore0R', 'fore1L', 'fore1R', 'fore2L', 'fore2R'))
    el = (g.at('elbowL') + g.at('elbowR')) / 2; grip = g.mid(0); top = np.percentile(low[:, 1], .5) + .006; z0, z1 = el[2] - .07, grip[2] - .09
    g.slab([0, top, (z0 + z1) / 2], UPW, (.66, z1 - z0, .07))
    for s in (-1, 1): g.beam([s * .26, .02, z1 - .05], [s * .26, top - .06, z1 - .05], .06); g.box([s * .26, .02, el[2] + .1], [.07, .04, .62]); g.beam([s * .26, .02, z0 + .03], [s * .26, top - .06, z0 + .03], .05)
    g.beam([-.26, top - .09, z1 - .05], [.26, top - .09, z1 - .05], .05); g.handles()
    for k in 'LR': a = g.grip(k, 0); g.beam([a[0], top - .08, z1 - .03], [a[0], a[1], a[2]], .03)
    back = lambda i: g.at('hips', i) * V(0, 1, 1) + (g.at('waist', i) - g.at('hips', i)) * V(0, 1, 1) * .35
    pad = g.lay(back, UPW, ('pelvis', 'chest'), .17, .058, press=.010); side = .40
    axle = V(0, pad(0)[1] + .02, z1 + .06)
    g.rod(lambda i: pad(i) - X * .20, lambda i: pad(i) + X * .20, .058, PAD); g.rod(lambda i: pad(i) - X * side, lambda i: pad(i) + X * side, .022, FRAME)
    for s in (-1, 1):
        g.move(1, .05, .05, FRAME, lambda i, s=s: axle + X * s * side, lambda i, s=s: pad(i) + X * s * side)
        horn = lambda i: axle + (pad(i) - axle) * .86
        g.rod(lambda i, s=s: horn(i) + X * s * side, lambda i, s=s: horn(i) + X * s * (side + .17), .022, STEEL)
        g.move(0, .34, .34, RUBBER, lambda i, s=s: horn(i) + X * s * (side + .05), lambda i, s=s: horn(i) + X * s * (side + .10))
        g.beam([s * side, .02, axle[2]], [s * side, axle[1], axle[2]], .07); g.box([s * side, .02, axle[2] - .1], [.08, .04, .7]); g.tube([s * (side - .04), axle[1], axle[2]], [s * (side + .05), axle[1], axle[2]], .035, DARK)
        g.beam([s * side, .02, axle[2] - .42], [s * side, axle[1] * .55, axle[2]], .045)
    g.beam([-side, .10, axle[2]], [side, .10, axle[2]], .05)
ARMS = dict(h=(.17, .93, .80), th=(-1, 0, 0), el=(.5, -1, -.25))
calf('Bodyweight Donkey Calf Raise', base=dict(**ARMS, hip=(0, 0, -.02), nod=-14), keys=[dict(fp=-15, lean=76), dict(fp=36, lean=92)], arm='ik', hand='w', rig='grip', gear=donkey_machine, root='high', camera=(1, .2, .5))
def donkey_step(g): g.box([0, .05 * g.S, g.b.ball[2] + .05], [.46, .10 * g.S, .20], DARK, .01)      # the library's step, its rear edge closer to the balls so the sole cuts it less
ALL[-1].update(id='forge-donkey-calf-raise', name='Donkey Calf Raise', gear=lambda g: (donkey_step(g), donkey_machine(g)))

# --- 45 degree back extension with a plate held against the chest
def chest_plate(g):
    C = lambda i: g.M[i][g.J.index('chest')][:, :3]
    g.carry('gym-held-plate', lambda i: (C(i) * .76, g.mid(i) + C(i) @ V(0, 0, .014)))      # a 10 kg plate
def plate_extension(g):
    from sets.e_glutes import roman
    roman(45)(g); chest_plate(g)
backext('Weighted Back Extension', BM, 45, 46, 102, dict(h=(-.04, -.02, .20), th=(0, 1, 0), el=(.45, -1, -.15), hd=None), arm='ik', rig='grip', gear=plate_extension)
ALL[-1]['id'] = 'forge-weighted-back-extension'

# --- incline fly: the arms stand straight up over the shoulders, open in the vertical plane through them, the elbows keep their slight bend
UP30 = over(30, 0, 1)
fly('Incline Dumbbell Chest Fly', 'ch fd.5', a=30, keys=[dict(u=(.13, *UP30), el=(1, 0, 0), eb=20, tw=4), dict(u=(1, -.14 * UP30[0], -.14 * UP30[1]), el=(0, -UP30[0], -UP30[1]), eb=28, tw=4)])
ALL[-1]['id'] = 'forge-incline-dumbbell-chest-fly'

# --- neck flexion lying on the bench: the library's curl, with the arms along the trunk, the wrists straight and the palms on the thighs
mine('neck-flexion', 'Neck Flexion', 'ne', [dict(nod=-22), dict(nod=46)], 3.4, (.05, .40, .52, .93), {**lying(0), 'nod': 0, 'h': (.20, .647, -.295), 'hy': -12, 'el': (1, 0, 0)},
     arm='flat', gear=lambda g: g.flat_bench(1.07, .345), **LIE(0))      # the bench ends under the upper back, so the head can go below its line

# --- sliding leg curl: the bridge on the shoulders, a disc under each heel that goes wherever the heel goes
def heel(g, k, i): return g.M[i][g.J.index('foot' + k)][:, :3] @ V(0, -g.b.p['ankle' + k][1], g.b.heel + .045 - g.b.p['ankle' + k][2]) + g.W[i]['ankle' + k]
def heel_discs(g):
    g.mat(-1.5, -.45)
    for k in 'LR': g.move(0, .20, .20, DARK, lambda i, k=k: heel(g, k, i) * V(1, 0, 1), lambda i, k=k: heel(g, k, i) * V(1, 0, 1) + V(0, .014, 0))
mine('sliding-leg-curl', 'Sliding Leg Curl', 'h g.7 ca.3 lb.3', [{**up_(12), 'fz': .32, 'fp': -30, 'fy': .009}, {**up_(27), 'fz': -.06, 'fp': -14, 'fy': .016}], 4.0, (.05, .36, .46, .93), {**BRIDGE, 'h': (.30, .010, -.45), 'hy': 0}, gear=heel_discs, lift=0, arm='flat', **ONBACK)

# --- leg curl on the ball: the library's, the heels never leaving it; the ball rolls under them on the floor
def ball_under(g):
    g.mat(-1.5, -.5); at = lambda i: V(0, 0, (heel(g, 'L', i)[2] + heel(g, 'R', i)[2]) / 2)
    g.move(2, 2 * BALL, 2 * BALL, BLUE, at, lambda i: at(i) + V(0, 2 * BALL, 0))
mine('stability-ball-leg-curl', 'Stability Ball Leg Curl', 'h g.8 ca.4 co.4', [{**up_(20), 'fz': .21, 'fp': -52, 'fy': 2 * BALL - .025}, {**up_(35), 'fz': -.06, 'fp': -8, 'nod': 33, 'fy': 2 * BALL - .017}], 3.8, None, {**BRIDGE, 'h': (.30, .010, -.45), 'hy': 0, 'fw': .05},
     gear=ball_under, lift=0, arm='flat', **ONBACK)

# --- bench dip: open hands on the front edge of the bench behind the hips, fingers forward, heels on the floor
TOP = .48      # the bench's top, for a 1.82 m body
def dip_bench(g):
    y, z = TOP * g.S, g.grip('R', 0)[2] + .035 - .16; g.slab([0, y, z], UPW, (1.15, .32, .09))
    for s in (-1, 1): g.beam([s * .41, 0, z], [s * .41, y - .08, z], .05); g.box([s * .41, .02, z], [.05, .04, .42])
mine('bench-dip', 'Bench Dip', 'tr fd.6 ch.4', [dict(hip=(0, .615, .15), lean=-11), dict(hip=(0, .41, .165), lean=-7)], 3.2, LOWER,
     {'h': (.25, TOP + .008, 0), 'hy': 0, 'el': (.2, .1, -1), 'fw': .06, 'fo': 4, 'fz': .94, 'fp': -18, 'kn': (.05, 1, .2)}, root='fix', arm='flat', gear=dip_bench, camera=(1, .22, .5))
