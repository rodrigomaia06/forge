"""Forge: the barbell clean and jerk family: clean deadlift, shrug and variations of the clean, rack delivery, jerk drills and the push press behind the neck.

Written in seconds like Forge's own power lifts, whose key poses (clean from the floor) are copied here.
The bar of the block lifts rests with its plates on two solid blocks, the bar about at knee height.
"""
from lib import *
import numpy as np

CAM = (1, .20, .62)
WOOD = 0xC9A67B
def heel(fp):
    """How far forward the ankle goes when the heel comes up, so that the sole does not slide on the floor."""
    return .085 * float(np.sin(np.radians(fp)))

def lift(id, name, m, steps, sec, base, **kw):
    """steps: (second, key pose) through which the movement flows; sec: length of the loop."""
    ex(name, m, [{'fz': heel(k.get('fp', 0)), **k} for _, k in steps], sec, [t / sec for t, _ in steps], base, id=id, flow=True, **{'camera': CAM, **kw})

OL = dict(arm='bar', barf='sh', rig='grip', load=.4, fast=170, prop='bar', stiff=True)
CB = dict(fw=.095, fo=17, kn=(.28, 0, 1), th=(-1, 0, 0), gw=.175, el=(1, 0, -.3))
# --- the clean from the floor, as in forge_power
FLOOR = dict(drop=.225, lean=57, bar=(-.70, -.02), nod=-12, hip=(0, 0, 0))
LOW = dict(drop=.202, lean=58.5, bar=(-.70, -.005), nod=-11.5, hip=(0, 0, -.005))
SHIN = dict(drop=.136, lean=62, bar=(-.70, .008), nod=-10, hip=(0, 0, -.02))
KNEE = dict(drop=.070, lean=62, bar=(-.70, -.030), nod=-9, hip=(0, 0, -.015))
ABOVE = dict(drop=.040, lean=54, bar=(-.70, -.055), nod=-7, hip=(0, 0, -.007))
THIGH = dict(drop=.030, lean=37, bar=(-.70, .010), nod=-4, hip=(0, 0, -.007))
POWER = dict(drop=.046, lean=9, bar=(-.68, .212))
EXTEND = dict(drop=-.052, lean=1, fp=28, bar=(-.58, .185), el=(1, .1, -.3), sh=(0, .055, 0))
HIGH = dict(drop=.02, lean=0, fp=10, bar=(-.24, .20), el=(1, .75, -.1), sh=(0, .05, 0))
UNDER = dict(drop=.16, lean=6, bar=(-.05, .20), el=(1, -.7, -.1))
TURN = dict(bar=(.0, .14), el=(.4, -1, .4), sh=(0, .025, .02))
def rack(drop=.004, lean=-1, **m): return dict(drop=drop, lean=lean, bar=(.035, .092), el=(.24, -.12, 1), kn=(.45, 0, 1), sh=(0, .03, .03), **m)
DOWN = dict(drop=.03, lean=6, bar=(-.30, .20), el=(1, .3, -.2))
ROUND = dict(drop=.012, lean=2, bar=(-.10, .20), el=(1, -.7, -.1))
TALL = dict(drop=.004, lean=1, bar=(-.70, .20))
FROM_FLOOR = {**OL, 'fit': {0: ('hands', .226), 1: ('hands', .226), 2: ('hands', .262), -1: ('hands', .262)}}
UP = [(0, FLOOR), (.32, FLOOR), (.55, LOW), (.90, SHIN), (1.12, KNEE), (1.28, ABOVE), (1.45, THIGH), (1.63, POWER)]
def lowered(t): return [(t, {**TURN, 'drop': .008, 'lean': 0}), (t + .14, ROUND), (t + .34, DOWN), (t + .62, TALL)]
def to_floor(t): return [(t, THIGH), (t + .17, ABOVE), (t + .34, KNEE), (t + .58, SHIN), (t + .90, LOW)]

def full(t, held=.45):
    """From the full extension at t into the front squat below parallel, up again and a pause standing."""
    return [(t, EXTEND), (t + .17, HIGH), (t + .30, UNDER), (t + .40, {**TURN, 'drop': .235, 'lean': 11}),
            (t + .54, rack(.285, 15)), (t + .72, rack(.318, 18)), (t + 1.00, rack(.312, 18)), (t + 1.65, rack(.12, 9)), (t + 2.15, rack()), (t + 2.15 + held, rack())]

# --- clean deadlift: the pull of the clean, slower, to standing, without shrug or calf raise
HIPS_IN = dict(drop=.020, lean=15, bar=(-.70, .15), nod=-2)
STOOD = dict(drop=.004, lean=-2, bar=(-.70, .19), sh=(0, -.004, -.012))
lift('forge-kinetic-clean-deadlift', 'Clean Deadlift', 'h q.8 g.9 lb.7 ub.5 tp.5 fa.4', [
    (0, FLOOR), (.45, FLOOR), (.75, LOW), (1.20, SHIN), (1.50, KNEE), (1.70, ABOVE), (1.90, THIGH), (2.12, HIPS_IN), (2.38, STOOD), (2.90, STOOD),
    (3.20, HIPS_IN), (3.45, THIGH), (3.65, ABOVE), (3.85, KNEE), (4.15, SHIN), (4.55, LOW)], 4.9, CB, **FROM_FLOOR)

# --- clean shrug: the bar hangs at the middle of the thigh, only the shoulders move
MIDTHIGH = dict(drop=.064, lean=28, bar=(-.70, .055), nod=-5, sh=(0, -.006, 0), hip=(0, 0, -.01))
SHRUGGED = {**MIDTHIGH, 'bar': (-.625, .055), 'sh': (0, .070, -.008)}
lift('forge-kinetic-clean-shrug', 'Clean Shrug', 'tp fa.4 sd.4', [(0, MIDTHIGH), (.45, MIDTHIGH), (.75, SHRUGGED), (1.10, SHRUGGED), (1.75, MIDTHIGH)], 2.1, CB, **OL)

# --- from blocks
def blocks(g):
    """Two solid wooden blocks, their tops right under the plates of the bar at rest."""
    c = g.mid(0); h = float(c[1]) - .225
    for s in (-1, 1): g.box([s * .73, h / 2, float(c[2])], [.24, h, .56], WOOD, .012)
BLOCK = dict(drop=.075, lean=57, bar=(-.70, -.025), nod=-9, hip=(0, 0, -.015))
OFF = dict(drop=.066, lean=57, bar=(-.70, -.032), nod=-9, hip=(0, 0, -.014))      # just off the blocks
ONTO = {**OL, 'fit': {0: ('hands', .522), 1: ('hands', .522), 2: ('hands', .540), -1: ('hands', .540)}}
BUP = [(0, BLOCK), (.40, BLOCK), (.62, OFF), (.84, ABOVE), (1.02, THIGH), (1.19, POWER)]
def to_blocks(t): return [(t, THIGH), (t + .20, ABOVE), (t + .50, OFF)]
lift('forge-kinetic-clean-from-blocks', 'Clean from Blocks', 'q ca.5 g.9 h.7 sd.4 tp.8', [*BUP, *full(1.39), *lowered(4.15), *to_blocks(5.00)], 5.9, CB, gear=blocks, **ONTO)

def powered(t):
    """From the full extension at t into a catch with the thighs well above parallel."""
    return [(t, EXTEND), (t + .17, HIGH), (t + .29, {**UNDER, 'drop': .045, 'lean': 2}), (t + .39, {**TURN, 'drop': .070, 'lean': 5}), (t + .52, rack(.098, 8)), (t + .75, rack(.104, 8)), (t + 1.25, rack()), (t + 1.90, rack())]
lift('forge-kinetic-power-clean-from-blocks', 'Power Clean from Blocks', 'h q.9', [*BUP, *powered(1.39), *lowered(3.45), *to_blocks(4.30)], 5.2, CB, gear=blocks, **ONTO)

# --- split clean: the front foot goes forward and the other back, then they come together again, front foot first
def split(drop, lean, **m): return rack(drop, lean, **{'fzR': .37, 'fzL': -.52, 'fpL': 55, 'fp': 0, 'knL': (.08, -.25, 1), 'knR': (.2, 0, 1), **m})
FLY = dict(fzR=.18, fzL=-.25, fyR=.055, fyL=.05, fpL=30)
lift('forge-kinetic-split-clean', 'Split Clean', 'q ca.4 fa.3 g.9 h.6 lb.4 sd.4 tp.7', [
    *UP, (1.80, EXTEND), (1.97, HIGH), (2.09, {**UNDER, 'drop': .085, 'lean': 3, **FLY}), (2.25, split(.145, 4)), (2.48, split(.205, 4)), (2.80, split(.202, 4)),
    # recovery: half a step back with the front foot, the back foot up to the start line, then the front foot the last little way.
    # hip: where the weight is from the middle of the feet, so that body and bar only travel forward
    (3.35, split(.105, 2)), (3.48, split(.085, 2, fzR=.26, fyR=.07, hip=(0, 0, .055))), (3.62, split(.075, 2, fzR=.12, fyR=.012, hip=(0, 0, .125))),
    (3.70, split(.070, 2, fzR=.12, fzL=-.50, fyL=.012, hip=(0, 0, .130))),
    (3.88, rack(.045, 0, fzR=.12, fzL=-.24, fyL=.09, fpL=28, hip=(0, 0, .030))), (4.04, rack(.022, -1, fzR=.12, fzL=0, hip=(0, 0, -.075))),
    (4.18, rack(.020, -1, fzR=.07, fzL=0, fyR=.05, hip=(0, 0, -.045))), (4.32, rack(.008, -1, hip=(0, 0, 0))), (4.60, rack()), *lowered(4.80), *to_floor(5.62)], 6.8, {**CB, 'fo': 10}, **FROM_FLOOR)

# --- hang clean from below the kneecap, into the full front squat
BELOW = dict(drop=.095, lean=60, bar=(-.70, -.02), nod=-10, hip=(0, 0, -.016))
lift('forge-kinetic-hang-clean-below-the-knees', 'Hang Clean - Below the Knees', 'q ca.4 fa.4 g.9 h.7 lb.6 sd.4 tp.8', [
    (0, TALL), (.35, TALL), (.75, THIGH), (.95, {**ABOVE, 'bar': (-.70, -.042)}), (1.20, BELOW), (1.55, BELOW), (1.75, KNEE), (1.89, ABOVE), (2.03, THIGH), (2.19, POWER),
    *full(2.36, .35), *lowered(5.03)], 5.9, CB, fit={4: ('hands', .435), 5: ('hands', .435)}, **OL)

# --- rack delivery: from upper arms level and forearms hanging, the elbows go round the bar to the front
SCARE = dict(drop=.004, lean=0, bar=(-.17, .165), el=(1, .12, -.02), sh=(0, .012, 0))
ROUNDING = dict(drop=.008, lean=0, bar=(-.075, .17), el=(1, -.55, .05), sh=(0, .02, .01))
lift('forge-kinetic-rack-delivery', 'Rack Delivery', 'sd fa.5 tp.5', [
    (0, SCARE), (.55, SCARE), (.71, ROUNDING), (.82, {**TURN, 'drop': .010, 'lean': 0, 'bar': (.005, .14)}), (.96, rack(.014)), (1.12, rack()), (1.80, rack()),
    (1.99, {**TURN, 'drop': .006, 'lean': 0, 'bar': (.0, .145)}), (2.15, ROUNDING), (2.35, SCARE)], 2.7, CB, **OL)

# --- jerks. The bar lies on the front of the shoulders, the elbows lower than in the front squat
JRACK = dict(drop=.004, lean=-1, bar=(.025, .100), el=(.34, -.62, 1), kn=(.45, 0, 1), sh=(0, .03, .03))
def jr(drop, **m): return {**JRACK, 'drop': drop, **m}
DIP = jr(.062)
lift('forge-kinetic-jerk-dip-squat', 'Jerk Dip Squat', 'q ab.5 ca.4', [(0, JRACK), (.55, JRACK), (.82, jr(.040)), (1.05, DIP), (1.15, DIP), (1.32, jr(.022)), (1.50, jr(.001)), (1.75, JRACK)], 2.3, CB, **OL)

DRIVE = dict(drop=-.022, lean=-2, fp=22, bar=(.27, .10), el=(1, -.7, .4), sh=(0, .035, .01))
OH = dict(drop=.004, lean=1, bar=(.63, -.03), el=(1, -.4, .3), sh=(0, .035, 0))
# the feet start a little apart, one ahead of the other; the back one stays on its spot and only its heel comes up
BACK = -.15
def stance(k, front=.09, fpL=8, **m): return {**k, 'fzR': front, 'fzL': BACK + heel(fpL), 'fpL': fpL, 'foR': 6, 'foL': 8, **m}
def deep(drop, **m): return stance({**OH, 'drop': drop, 'lean': 1, 'hip': (0, 0, -.035)}, .57, 44, knL=(.08, -.2, 1), knR=(.2, 0, 1), **m)
lift('forge-kinetic-jerk-balance', 'Jerk Balance', 'sd g.7 h.5 q.9 tr.7', [
    (0, stance(JRACK)), (.55, stance(JRACK)), (.85, stance(DIP)), (.95, stance(DIP)), (1.05, stance({**DRIVE, 'drop': .004, 'bar': (.17, .11)}, fpL=10, fpR=8, fzR=.09 + heel(8))), (1.15, stance({**DRIVE, 'drop': -.055}, fpL=22, fpR=18, fzR=.09 + heel(18))),
    (1.25, stance({**OH, 'drop': .030, 'bar': (.50, .03), 'hip': (0, 0, -.03)}, .37, 34, fyR=.065, knL=(.1, -.1, 1))), (1.40, deep(.085, fyR=.018)), (1.60, deep(.096)), (1.95, deep(.093)),
    (2.20, deep(.085)), (2.45, stance(OH, .55, 28, fyR=.022, drop=.050, hip=(0, 0, -.05))), (2.65, stance(OH, .33, 14, fyR=.07, drop=.030, hip=(0, 0, -.025))), (2.85, stance(OH)), (3.45, stance(OH)),
    (3.75, stance({**OH, 'bar': (.34, .09), 'el': (1, -.8, .4)}, drop=.012)), (4.05, stance(jr(.035))), (4.30, stance(JRACK))], 4.6, CB, **OL)

# --- push press from behind the neck: dip, drive, and the arms finish while the legs stay straight
def neck(drop, **m): return dict(drop=drop, lean=m.pop('lean', 3), bar=m.pop('bar', (.02, -.005)), el=(.6, -1, -.1), nod=6, **m)
lift('forge-kinetic-push-press-behind-the-neck', 'Push Press - Behind the Neck', 'fd sd.8 ca.4 q.6 tr.8', [
    (0, neck(.004)), (.55, neck(.004)), (.80, neck(.045)), (.96, neck(.060)), (1.08, neck(.022, bar=(.07, -.005))), (1.16, neck(.001, bar=(.13, -.003), lean=2)),
    (1.25, dict(drop=-.050, lean=1, fp=20, bar=(.25, .0), el=(1, -.8, .0), nod=8, sh=(0, .02, 0))), (1.40, dict(drop=.002, lean=2, bar=(.45, .01), el=(1, -.6, .1), nod=6, sh=(0, .03, 0))),
    (1.65, dict(drop=.004, lean=2, bar=(.62, .02), el=(1, -.4, .1), nod=2, sh=(-.004, .032, 0))), (2.25, dict(drop=.004, lean=2, bar=(.62, .02), el=(1, -.4, .1), nod=2, sh=(-.004, .032, 0))),
    (2.60, dict(drop=.004, lean=2, bar=(.40, .01), el=(1, -.7, .0), nod=7, sh=(0, .02, 0))), (2.92, neck(.010, bar=(.09, -.005))), (3.10, neck(.042, lean=5)), (3.45, neck(.010))], 3.7,
    {**CB, 'fw': .085, 'fo': 12, 'gw': .19}, arm='bar', barf='back2', rig='grip', load=.3, fast=170, prop='bar', stiff=True, camera=(1, .20, .62))
