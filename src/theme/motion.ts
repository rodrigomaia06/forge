import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import {
  Easing,
  LinearTransition,
  makeMutable,
  useReducedMotion,
  withSequence,
  withTiming,
  type LayoutAnimationsValues,
  type SharedValue,
} from 'react-native-reanimated';

/**
 * Forge's shared motion vocabulary. Motion is reserved for causal feedback,
 * navigation hierarchy, and direct manipulation; it must not delay content.
 */
export const forgeMotion = {
  feedback: 120,
  state: 160,
  transition: 180,
  // Press scale: rounded painted surfaces shrink by at most `pressInset` points per
  // edge-pair (capped at `pressScaleMin`), so a 44 pt circle and a full-width card
  // read as the same physical press. Ease-out, quick in and quick out.
  pressScaleMin: 0.97,
  pressInset: 6,
  // Rolling digits settle with a strong ease-out so a change lands decisively.
  roll: 520,
  rollCurve: [0.23, 1, 0.32, 1] as const,
  // A completed check draws its stroke rather than fading in.
  checkDraw: 200,
  // A selection shape stretches: its front edge arrives first and its back edge follows. The
  // switch's short travel needs the longer tail to show (about 4 pt).
  leadEdge: 140,
  trailEdge: 220,
  switchTrailEdge: 230,
  // A list that loads faster than this never flashes a spinner.
  spinnerDelay: 150,
  // Modal-sheet timings (per Material/HIG: ~300ms enter, slightly quicker exit,
  // both ease-out so they start moving at full speed rather than accelerating
  // from rest like a spring — which read as "slow at first").
  sheetEnter: 300,
  sheetExit: 220,
  easing: Easing.out(Easing.cubic),
  // A dismiss must start moving immediately, not ease in-and-out (Reanimated's
  // withTiming default, which starts slow and feels frozen). Ease-out drops the
  // sheet away fast from the first frame; the slow tail lands off-screen.
  sheetExitEasing: Easing.out(Easing.cubic),
  // The sheet entrance (and drag snap-back): a responsive, critically damped
  // spring — quick off the mark, then settling smoothly with no bounce. Feel is
  // judged on device; stiffness/damping are the knobs to nudge it.
  sheetSpring: {
    damping: 30,
    stiffness: 260,
    mass: 0.85,
    overshootClamping: true,
  },
  swipeSpring: {
    damping: 22,
    stiffness: 280,
    mass: 0.65,
    overshootClamping: true,
  },
  reorderSpring: {
    damping: 28,
    stiffness: 340,
    mass: 0.65,
    overshootClamping: true,
  },
  dockSpring: {
    damping: 22,
    stiffness: 340,
    mass: 0.55,
    overshootClamping: true,
  },
} as const;

/** System Reduce Motion is Forge's only motion-preference control. */
export function useForgeReducedMotion(): boolean {
  return useReducedMotion();
}

/** Resolve a timed animation to an immediate state when motion is reduced. */
export function forgeMotionDuration(reducedMotion: boolean, duration: number): number {
  return reducedMotion ? 0 : duration;
}

/**
 * Moves a selection shape held as its two edges: the one in the direction of travel leads, so the
 * shape stretches and settles without overshoot. A retarget mid-move continues from where each is.
 */
export function stretchEdges(
  start: SharedValue<number>,
  end: SharedValue<number>,
  nextStart: number,
  nextEnd: number,
  trail: number,
): void {
  const forward = nextStart + nextEnd > start.get() + end.get();
  const edge = (duration: number) => ({ duration, easing: forgeMotion.easing });
  start.set(withTiming(nextStart, edge(forward ? trail : forgeMotion.leadEdge)));
  end.set(withTiming(nextEnd, edge(forward ? forgeMotion.leadEdge : trail)));
}

// One instance: a new builder on every render would register the transition again on every row.
const rowReflow = LinearTransition.duration(forgeMotion.transition).easing(forgeMotion.easing);

/**
 * `layout` for a view that glides to its place when rows or cards appear or go, on both platforms.
 * A view that has it must not also be reached by `animateNextLayout`: iOS would run both.
 * `paused` is for a change that must not glide, such as a drag. It lasts a little longer than asked,
 * because native draws two renders in a row as one: the glide would catch the change before it.
 */
export function useRowReflow(paused = false) {
  const reducedMotion = useForgeReducedMotion();
  const [held, setHeld] = useState(paused);
  useEffect(() => {
    if (paused) {
      setHeld(true);
      return undefined;
    }
    if (!held) return undefined;
    const timer = setTimeout(() => setHeld(false), forgeMotion.feedback);
    return () => clearTimeout(timer);
  }, [held, paused]);
  return reducedMotion || paused || held ? undefined : rowReflow;
}

const sheetResizeEasing = forgeMotion.easing;
/** How long the sheet takes to a new size or place: the shared transition, or the keyboard's own time while it moves. */
export const sheetResizeDuration = makeMutable<number>(forgeMotion.transition);
/**
 * Each value stays on its target for a few frames before it ends. Reanimated drops the frame in
 * which a native layout animation finishes, so without them the sheet keeps the size of the frame
 * before: higher than a shorter view, with dead space under it.
 */
const sheetResizeHold = 100;
const resizeTo = (target: number) => {
  'worklet';
  return withSequence(
    withTiming(target, { duration: sheetResizeDuration.value, easing: sheetResizeEasing }),
    withTiming(target, { duration: sheetResizeHold }),
  );
};

/** `layout` for the surface of every Forge sheet: the only thing that animates its size or place on the screen. */
export const sheetResizeTransition =
  Platform.OS === 'web'
    ? // The web builder only takes a bezier; this one is the same ease-out cubic.
      LinearTransition.duration(forgeMotion.transition).easing(Easing.bezier(0.215, 0.61, 0.355, 1))
    : (values: LayoutAnimationsValues) => {
        'worklet';
        return {
          initialValues: {
            originX: values.currentOriginX,
            originY: values.currentOriginY,
            width: values.currentWidth,
            height: values.currentHeight,
          },
          animations: {
            originX: resizeTo(values.targetOriginX),
            originY: resizeTo(values.targetOriginY),
            width: resizeTo(values.targetWidth),
            height: resizeTo(values.targetHeight),
          },
        };
      };

/** The keyboard's backing comes up with the sheet instead of showing above a short one. */
export const sheetKeyboardFillEntering = (values: { targetHeight: number }) => {
  'worklet';
  return {
    initialValues: { transform: [{ translateY: values.targetHeight }] },
    animations: { transform: [{ translateY: resizeTo(0) }] },
  };
};
