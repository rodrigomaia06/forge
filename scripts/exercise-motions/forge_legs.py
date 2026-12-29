"""Forge leg exercises: hip adduction, leg curls, kickback, tibialis and calves."""
from lib import *
from gym import Piece
from flow import skin_part
from sets.a_squat import UP_, SIDES_
from sets.c_legs import SIDEGRIP
from gear import FRAME, STEEL, PAD, DARK, RUBBER, WOOD, BAND, STRAP

SIDE = lambda k: -1 if k == 'L' else 1
def add(id, name, muscle, *a, **kw): ex(name, muscle, *a, id='forge-' + id, **kw)

# --- cable hip adduction: side on to the low pulley, the cuffed leg comes in and crosses in front of the standing one
def adduction_station(g):
    p = g.side_tower(-1.02, .16); g.cable(p, g.cuff('L'))
    f = g.sole('R', 0); g.box([f[0], (f[1] - .002) / 2, f[2] - .0055], [.17, f[1] - .002, .328], DARK)
    x, y, z = g.grip('L', 0); g.tube(V(x, y - .11, z), V(x, y + .11, z), .016, RUBBER)
    for dy in (-.11, .11): g.beam(V(x, y + dy, z), V(-1.18, y + dy, z), .03); g.beam(V(-1.18, y + dy, z), V(-1.18, y + dy, -.05), .03)      # into the upright of the column
add('cable-hip-adduction', 'Cable Hip Adduction', 'ad', [dict(haL=27, hfL=10, side=0), dict(haL=-23, hfL=25, side=-1)], 3.4, LOWER,
    {**HIPS, 'fwR': .024, 'foR': 5, 'knR': (.05, 0, 1), 'fyR': .05, 'drop': .010 - .05 / 1.82, 'kbL': 9, 'apL': -2, 'h': (.53, 1.10, .10), 'th': (0, 1, 0), 'elL': (.3, -1, -.4)},
    legL='fk', lf='w', root='balx', armL='ik', hand='w', rig='grip', gear=adduction_station, camera=(.35, .2, 1))

# --- standing leg curl: hips square, the working thigh stays against its pad, the roller behind the ankle goes round the knee
def front_pad(g, names, at, front, size, half=(.09, .09), press=.006):
    """Flat pad against the front of a part of the body. at: a point inside it, front: out of the body."""
    n = unit(front); t = unit(np.cross(n, X)); q = g.skin(names, every=2); v = q - at; m = (np.abs(v @ X) < half[0]) & (np.abs(v @ t) < half[1])
    c = at + n * (np.sort(v[m] @ n)[-4] - press); g.slab(c, -n, size); return c, n
def standing_curl_machine(g):
    ax = g.at('kneeR'); tc = g.at('hipR') * .28 + ax * .72; tn = Z
    def front(i): q = g.skin(('thighR',), every=g.n) if i is None else skin_part(g.b, ('thighR',), 3).pose(g.M[i]); m = (np.abs(q[:, 0] - tc[0]) < .07) & (np.abs(q[:, 1] - tc[1]) < .07); return q[m, 2].max()
    tc = V(tc[0], tc[1], (front(0) + front(g.n // 2)) / 2 - .006); g.slab(tc, -Z, (.17, .17, .07))
    c3 = g.M[0][g.J.index('chest')][:, :3] @ Z; cc, cn = front_pad(g, ('chest',), g.at('waist') * .35 + g.at('neck') * .65, c3, (.36, .24, .08), (.14, .10), press=.018)
    col = max(ax[2] + .34, cc[2] + .20); x = ax[0] + .17
    r = g.roller(.87, -.085, 'R', out=.075); g.lever(ax, r, x)                    # roller, its arm and the axle beside the knee
    g.beam([x + .03, ax[1], ax[2]], [x + .03, ax[1], col], .05); g.beam([x + .03, 0, col], [x + .03, ax[1], col], .06); g.beam([0, ax[1], col], [x + .03, ax[1], col], .05)
    g.beam([0, 0, col], [0, cc[1], col], .08); g.beam([0, cc[1], col], cc + cn * .08, .06); g.beam([tc[0], tc[1], col], tc + tn * .06, .05); g.beam([0, tc[1], col], [tc[0], tc[1], col], .05)
    f = g.sole('L', 0); top = f[1] - .002; g.box([f[0] - .02, top - .012, f[2]], [.24, .024, .36], DARK); g.beam([f[0] - .02, .03, f[2]], [f[0] - .02, top - .02, f[2]], .07)
    g.box([f[0] - .02, .025, (f[2] + col) / 2], [.08, .05, col - f[2] + .2]); g.box([.05, .025, col], [.70, .05, .09])
    g.tower(col + .20, .5, back=1, height=1.4); g.handles()
    pull = lambda i: V(x + .045, *(ax + (r(i) - ax) * .6)[1:]); low = V(x + .045, .16, col - .03)      # lever, low pulley, column: the stack has its cable
    g.cable(pull, low); g.rod(lambda i: pull(i) - X * .045, lambda i: pull(i) + X * .006, .009)      # on a pin of the lever
    g.cable(low, V(.02, .16, col)); g.tube(low - X * .012, low + X * .012, .045, DARK)
    y = g.grip('L', 0)[1]; zg = g.grip('L', 0)[2]; g.beam([g.grip('L', 0)[0], y, zg + .06], [g.grip('R', 0)[0], y, zg + .06], .035); g.beam([0, y, zg + .06], [0, y, col], .04)
add('standing-single-leg-curl', 'Standing Single-Leg Curl', 'h ca.35', [dict(kbR=10, apR=-4), dict(kbR=112, hfR=15, apR=-8)], 3.4, None,
    dict(drop=.012 - .125 / 1.82, lean=16, hfR=16, fyL=.125, h=(.03, -.20, .38), th=(0, 1, 0), el=(.6, -1, 0), hip=(0, 0, .02), fwL=.05, nod=-6),
    legR='fk', lf='w', arm='ik', rig='grip', root='bal', gear=standing_curl_machine, camera=(1, .2, .3))

# --- band kickback on hands and knees: the ends of the band under the palms, its middle round the sole of the working foot
def soften(g, n=10, rounds=8):
    """Rounds the corners of the last strand that was wrapped, ends unmoved."""
    E = g.ends[-n:]; P = np.stack([e[:, :3] for e in E] + [E[-1][:, 3:]], 1)
    for _ in range(rounds): P[:, 1:-1] = (P[:, :-2] + 2 * P[:, 1:-1] + P[:, 2:]) / 4
    g.ends[-n:] = [np.concatenate([P[:, j], P[:, j + 1]], 1) for j in range(n)]
def kickback_band(g):
    g.mat(-.75, .85); edge = [(lambda i, s=s: g.sole('L', i, .012, .02) + V(s * .074, 0, 0)) for s in (-1, 1)]
    g.stretch(edge[0], edge[1], .03)
    for (s, k), e in zip(SIDES_, edge):
        p = g.grip(k, 0) * V(1, 0, 1) + V(0, .015, 0)
        if k == 'L': g.wrap(p, e, V(-1, 0, 0), .024)
        else: g.wrap(p, e, V(-1, 0, 0), .024, gap=.036); soften(g, rounds=5)
        g.fix(1, .09, .012, BAND, p - Z * .035, p + Z * .035)
QUAD = dict(lean=90, hf=90, kb=90, ap=62, ha=1, h=(.19, 0, .50), el=(.5, 0, -1), hy=0, pin=(0, .056, 0), nod=-10)
add('band-glute-kickback', 'Band Glute Kickback', 'g h.6', [dict(hfL=74, kbL=92, apL=4), dict(hfL=-10, kbL=14, apL=4)], 3.0, None, QUAD,
    root='pin', at='kneeR', axes=(0, 1, 1), leg='fk', arm='flat', gear=kickback_band, camera=(-1, .25, .4))

def seat_handles(g, seat):
    g.handles()
    for k, s in (('L', -1), ('R', 1)):
        q = g.grip(k, 0) - Z * .062; g.beam(q, [s * .13, seat[1] - .06, q[2]], .025)

# --- tibialis machine: sitting, the heels on a ledge, the toes pull a weighted roller up about the line of the ankles
HEEL, LEDGE = V(.11, .235, .25), .0293      # the middle of the round of the heel, and its radius
def tib_step(k, sw, p):
    a = np.radians(14 + 32 * sw); toes, up = V(0, np.sin(a), np.cos(a)), V(0, np.cos(a), -np.sin(a)); b = p['b']
    return V(SIDE(k) * HEEL[0] * p['S'], HEEL[1], HEEL[2]) + toes * (.5 * (b.toe + b.heel) - b.heel - .030) + up * (.003 - .030), up, toes
def tib_machine(g):
    h = g.at('hips'); seat = g.pad(('pelvis', 'thigh'), UP_, (.40, .36, .08), centre=h * V(0, 1, 1) + V(0, 0, .03))
    back = g.pad(('chest',), g.M[0][g.J.index('chest')][:, :3] @ Z, (.34, .42, .07))
    g.beam([0, .03, seat[2]], [0, seat[1] - .07, seat[2]], .08); g.beam([0, .05, back[2] - .14], back - V(0, 0, .09), .05); g.beam([0, .05, back[2] - .14], [0, .05, seat[2]], .05)
    y, z = HEEL[1] - LEDGE, HEEL[2]; g.box([0, y - .024, z], [.50, .048, .085], DARK); g.beam([0, .03, z - .04], [0, y - .05, z - .04], .08)
    g.box([0, .025, (seat[2] + z) / 2], [.08, .05, z - seat[2] + .3]); g.box([0, .025, seat[2] - .1], [.5, .05, .08]); g.box([0, .025, z + .02], [.72, .05, .08])
    ax = (g.at('ankleL') + g.at('ankleR')) / 2 * V(0, 1, 1)
    F = lambda i: g.M[i][g.J.index('footR')][:, :3]
    ball = lambda i: (g.sole('L', i, 0, .055) + g.sole('R', i, 0, .055)) / 2 * V(0, 1, 1)
    roll_ = g.lay(ball, lambda i: F(i) @ V(0, 1, 0), ('footL', 'footR'), .3, .038, press=.006)
    g.rod(lambda i: roll_(i) - X * .22, lambda i: roll_(i) + X * .22, .038, PAD); g.rod(lambda i: roll_(i) - X * .36, lambda i: roll_(i) + X * .36, .014)
    for s in (-1, 1):
        g.move(1, .035, .035, FRAME, lambda i, s=s: ax + X * s * .27, lambda i, s=s: roll_(i) + X * s * .27)
        g.move(0, .16, .16, RUBBER, lambda i, s=s: roll_(i) + X * s * .30, lambda i, s=s: roll_(i) + X * s * .335)
        g.tube(ax + X * s * .25, ax + X * s * .31, .034, DARK); g.beam([s * .31, 0, ax[2]], [s * .31, ax[1], ax[2]], .045); g.beam([s * .31, .025, ax[2]], [s * .31, .025, z + .02], .05)
    seat_handles(g, seat)
add('machine-tibialis-raise', 'Machine Tibialis Raise', 'ti', [dict(sw=0), dict(sw=1)], 2.8, (.05, .38, .52, .92),
    {**SIDEGRIP, 'hip': (0, .66, -.34), 'lean': -10, 'kn': (.06, 1, .3), 'nod': 12},
    root='fix', leg='on', step=tib_step, rig='grip', gear=tib_machine, camera=(1, .25, .5))

# --- leg extension with one leg: the other shin stays where it started, the roller leaves it
def extension_one():
    R = yaw(0); P = Piece('leg-extension', -(R @ V(.255, 0, 0)), 0); seat, back, hs = P.spot('^seat'), P.spot('^back'), P.spots('^frame', 'grips')
    def on(names, s, look):
        M = P.group(s['group'])[:, :3]; c = (*P.face(s, V(*look)), M @ s['axes'][0], M @ s['axes'][1], s['half'][0], s['half'][1]); return (names, lambda sw, p: c)
    roller = P.spot('^shin roller'); T = np.linspace(0, 1, 49); path = np.array([P.point(roller['mid'], roller['group'], move=t) for t in T])
    def drive(g):
        def at(i):
            k = g.at('kneeR', i); d = unit((g.at('ankleR', i) - k) * V(0, 1, 1)); front = V(0, d[2], -d[1]); q = (path - k) @ front; o = np.argsort(q); return float(np.interp(.120, q[o], T[o]))
        return at
    add('single-leg-extension', 'Single-Leg Extension', 'q', [dict(kbR=80, apR=-5), dict(kbR=12, apR=-12)], 3.4, None,
        dict(hip=(0, .72, -.05), lean=-34, bend=4, hf=99, ha=3, nod=14, el=(.6, -.3, -1), kbL=82, apL=-5),
        root='sit', press=.022, own=lambda S: {'sh': (0, -.35 * (1 - S), 0), 'hf': 99 + 80 * (1 - S)},
        sit=[on(('chest', 'pelvis'), back, (0, 0, 1)), on(('pelvis', 'thigh'), seat, UP_)], leg='fk', lf='w', arm='on',
        hold=lambda k, sw, p: P.grab(hs[0 if k == 'L' else 1], (0, 0, 1)), rig='grip', gear=lambda g: g.place(P, move=drive(g)), camera=(1, .22, .8))
extension_one()

# --- glute-ham raise: feet locked against the plate, the thighs on the round pads, the knees just behind them
def ghd(g):
    knee = (g.at('kneeL') + g.at('kneeR')) / 2; R = .155; z = knee[2] + .095
    knee = (g.at('kneeL', g.n // 2) + g.at('kneeR', g.n // 2)) / 2
    low = g.lay(lambda i: V(0, knee[1], z), V(0, -1, 0), ('thighL', 'thighR', 'shinL', 'shinR', 'pelvis'), .28, R, press=.014)
    y = min(low(i)[1] for i in range(g.n // 3, 2 * g.n // 3))
    for s in (-1, 1): g.tube(V(s * .025, y, z), V(s * .29, y, z), R, PAD)
    g.tube(V(-.31, y, z), V(.31, y, z), .03, DARK)
    a = (g.at('ankleL') + g.at('ankleR')) / 2; sole = (g.sole('L', 0, .016) + g.sole('R', 0, .016)) / 2; pz = sole[2]
    g.slab(V(0, a[1] - .025, pz), V(0, 0, 1), (.52, .45, .03), FRAME, .008)
    feet = ('shinL', 'shinR', 'footL', 'footR')
    for d in (1, -1):
        r = g.lay(lambda i: V(0, a[1], a[2] + (.075 if d > 0 else .085)), V(0, d, 0), feet, .3, .048, press=.008)(0)
        for s in (-1, 1): g.tube(V(s * .035, r[1], r[2]), V(s * .25, r[1], r[2]), .048, PAD)
        g.tube(V(-.28, r[1], r[2]), V(.28, r[1], r[2]), .014)
        for s in (-1, 1): g.beam([s * .28, r[1], r[2]], [s * .28, r[1], pz - .03], .035)
    for s in (-1, 1): g.beam([s * .28, a[1] - .17, pz - .03], [s * .28, a[1] + .14, pz - .03], .05)
    g.beam([-.28, a[1], pz - .04], [.28, a[1], pz - .04], .06); g.beam([0, .05, pz - .06], [0, a[1], pz - .04], .08)
    g.beam([0, .05, z + .04], [0, y - R + .02, z], .09); g.beam([0, .05, pz - .06], [0, .05, z + .04], .08); g.beam([0, a[1] - .30, pz - .06], [0, y - R - .06, z], .06)
    g.box([0, .03, pz - .06], [.66, .06, .09]); g.box([0, .03, z + .30], [.70, .06, .09]); g.beam([0, .05, z], [0, .05, z + .30], .08)
# the ankles stay locked: as the trunk rises the knees sink behind the pads and the shins tip with them
def ghr(L, kb, knee): return dict(lean=L, kb=kb, pin=(0, *knee), ap=knee[0] < .9 and -9 or 0)
add('glute-ham-raise', 'Glute-Ham Raise', 'h g.6 ca.4 lb.4', [ghr(4, 97, (.89, -.005)), ghr(90, 3, (.96, 0))], 4.8, LOWER,
    dict(hf=2, ha=3, nod=-4, uL=(.16, -.98, .16), uR=(.16, -.95, .30), el=(1, -.4, 0), ebL=143, ebR=133, twL=55, twR=65), root='pin', at='knees', leg='fk', af='c', gear=ghd, camera=(1, .18, .45))

# --- calf raise with dumbbells: the balls of the feet on a foot bar, the heels go below it and high above
TOP = 36
def step_block(g, h=.10): g.box([0, h * g.S / 2, g.b.ball[2] - .012], [.56, h * g.S, .065], WOOD, .02)      # a narrow foot bar under the balls, the toes hang free
def calf(fp): return dict(fp=fp, fz=.085 * float(np.sin(np.radians(fp))), drop=-1.)      # fz keeps the ball of the foot where it is
add('dumbbell-standing-calf-raise', 'Dumbbell Standing Calf Raise', 'ca', [calf(-17), calf(TOP)], 3.0, (.06, .40, .54, .92),
    {**HANG, 'fw': .055, 'fo': 4, 'kn': (.05, 0, 1), 'lean': 1, 'fy': .10, 'hip': (0, 0, .055)},
    prop='dumbbell', held='LR', gear=step_block, ball=True, root='bal', lift=0, camera=(1, .2, .55))
