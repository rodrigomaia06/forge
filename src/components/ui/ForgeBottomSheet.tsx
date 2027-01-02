import { scheduleOnRN } from 'react-native-worklets';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { useForgeTheme } from '../../theme/ThemeProvider';
import { addForgeSheetKeyboardListener, dismissForgeKeyboard } from './forgeKeyboard';
import { ForgeControlSurface } from './ForgeControlSurface';
import { forgeMotion, sheetKeyboardFillEntering, sheetResizeDuration, sheetResizeTransition, useForgeReducedMotion } from '../../theme/motion';
import { scaleUI } from '../../theme/scale';
import { NoticeLayer } from '../../state/NoticeContext';
import { lightHaptic } from './haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Detectors share motion state, never a gesture object: RNGH native handlers
// attach one instance to one view. Handle/header/body each need their own pan.
const SheetDragContext = createContext<(() => ReturnType<typeof Gesture.Pan>) | null>(null);
const SheetDragAreaContext = createContext(false);
const SheetKeyboardContext = createContext(false);
export const useForgeSheetKeyboardVisible = () => useContext(SheetKeyboardContext);
/** Shared sheet-header geometry keeps titles and close actions aligned. */
export const forgeSheetHeader = {
  height: scaleUI(56),
  horizontalPadding: 20,
  closeSize: 44,
} as const;
const webViewportFill = Platform.OS === 'web'
  ? ({ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0 } as unknown as ViewStyle)
  : undefined;
interface ForgeBottomSheetProps {
  visible: boolean;
  onClose: () => void;
  accessibilityLabel: string;
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
  overlay?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  closeDistance?: number;
  initialOffset?: number;
  dismissThreshold?: number;
  onCloseStart?: () => void;
  /** Return false while a durable action must retain the sheet and its drafts. */
  onBeforeClose?: () => boolean;
  /**
   * Fires one frame after the sheet has fully dismissed and its Modal has
   * unmounted. Only a follow-up Modal or system sheet waits for it, so iOS never
   * drops it for racing this dismissal; see useAfterSheetClose.
   */
  onClosed?: () => void;
  onBackRequest?: () => boolean;
  keyboardAvoiding?: boolean;
  backdropTestID?: string;
  surfaceTestID?: string;
  dragArea?: (children: React.ReactNode) => React.ReactNode;
  /** Reserve a stronger backdrop for a blocking, high-attention choice. */
  backdropIntensity?: 'default' | 'strong';
  /** Disable for sheets whose primary content is a tall vertical scroller. */
  dragEnabled?: boolean;
  /**
   * Compose and measure mandatory content before beginning the entrance.
   * This prevents a tall first-use sheet from moving while its primary card
   * is still being laid out.
   */
  waitForContentLayoutBeforeEnter?: boolean;
  /**
   * Present the next entrance with no slide/fade — the sheet is simply already
   * there. Used when a sheet is restored after it was temporarily dismissed to
   * push a screen (previous sessions -> workout detail -> back): returning must
   * not replay the pop-up animation, it should reappear in place.
   */
  enterInstant?: boolean;
  testID?: string;
}

/**
 * The sheet's surface. A body that changes height, and the keyboard that lifts
 * the sheet, both ease it here (ADR 0005). Callers must not add a
 * LayoutAnimation: two mechanisms on one view leave it at a wrong height.
 */
function SheetSurface(props: React.ComponentProps<typeof Animated.View>) {
  const reducedMotion = useForgeReducedMotion();
  // What a body measures as it mounts is not a change: it must not move during the entrance.
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setEntered(true), forgeMotion.sheetEnter);
    return () => clearTimeout(timer);
  }, []);
  return <Animated.View {...props} layout={entered && !reducedMotion ? sheetResizeTransition : undefined} />;
}

/** Shared modal mechanics for Forge's bottom-attached sheets. */
export function ForgeBottomSheet({
  visible,
  onClose,
  accessibilityLabel,
  children,
  overlay,
  style,
  closeDistance = 520,
  initialOffset = closeDistance,
  dismissThreshold = 190,
  onCloseStart,
  onBeforeClose,
  onClosed,
  onBackRequest,
  keyboardAvoiding = true,
  backdropTestID,
  surfaceTestID,
  dragArea,
  dragEnabled = true,
  waitForContentLayoutBeforeEnter = false,
  enterInstant = false,
  backdropIntensity = 'default',
  testID,
}: ForgeBottomSheetProps) {
  const theme = useForgeTheme();
  const customSurface = StyleSheet.flatten(style)?.backgroundColor;
  const sheetSurface = typeof customSurface === 'string' ? customSurface : theme.surface;
  const reducedMotion = useForgeReducedMotion();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const translateY = useSharedValue(closeDistance);
  const backdropOpacity = useSharedValue(0);
  const closing = useSharedValue(false);
  const dragStart = useSharedValue(0);
  /** How far down the surface has to go to be off the screen. */
  const hiddenAt = useSharedValue(windowHeight);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [naturalSheetHeight, setNaturalSheetHeight] = useState(0);
  const [entryContentReady, setEntryContentReady] = useState(false);
  // The Modal stays mounted for a bounded exit even after the parent has been
  // told to close, so the shared sheet fully owns its own dismissal lifecycle.
  const [rendered, setRendered] = useState(visible);
  // While exiting, the still-mounted Modal must stop capturing touches so the
  // dismissal takes effect from the interaction itself and the screen below is
  // immediately usable — an interrupted exit can never swallow the next tap.
  const [exiting, setExiting] = useState(false);
  const closingRef = useRef(false);
  // Tracks the open transition so we dismiss the keyboard exactly once on open.
  const wasVisibleRef = useRef(false);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const entryFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const entryOffsetRef = useRef(initialOffset);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // Fire onClosed exactly once per open→close, one frame after the Modal has
  // unmounted, so a follow-up Modal presents only when this sheet is fully gone.
  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;
  const closedFiredRef = useRef(true);
  // Keep the last visible content mounted through the slide-out. `close()` fires
  // the parent's onClose synchronously, which usually clears the state the
  // children read (e.g. the selected item, or a sub-view), so re-rendering the
  // children during the exit would blank — and collapse — the still-sliding
  // surface. Snapshot it here, mirroring how ForgeConfirmationDialog retains its
  // `shown` copy through the fade-out.
  const lastChildrenRef = useRef<React.ReactNode>(null);
  const lastStyleRef = useRef(style);
  // Read inside the entrance effect without adding it to the deps: it must be
  // sampled at the moment `visible` flips true, and toggling it afterwards must
  // never re-run (and thus re-animate) the entrance.
  const enterInstantRef = useRef(enterInstant);
  enterInstantRef.current = enterInstant;

  const clearExitTimer = useCallback(() => {
    if (exitTimerRef.current) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  }, []);

  const completeExit = useCallback(() => {
    // A sheet opened again meanwhile keeps its new state.
    if (!closingRef.current) return;
    clearExitTimer();
    closing.value = false;
    setExiting(false);
    setRendered(false);
    // The Modal unmounts with this render; wait until it has torn down before
    // notifying, so any follow-up Modal (e.g. a confirmation) is presented into a
    // clear screen. On web one frame suffices; on native a single frame is too
    // short — iOS can drop the second modal if it is presented while the first is
    // still dismissing — so give it a short beat. (A deeper fix would gate this on
    // the Modal's onDismiss, which needs a mount-lifecycle change.)
    if (!closedFiredRef.current) {
      closedFiredRef.current = true;
      const notify = onClosedRef.current;
      if (notify) {
        if (Platform.OS === 'web') {
          requestAnimationFrame(() => notify());
        } else {
          setTimeout(() => notify(), 120);
        }
      }
    }
  }, [clearExitTimer, closing]);

  const offscreen = keyboardVisible || !naturalSheetHeight ? windowHeight : naturalSheetHeight + 16;
  useEffect(() => {
    // The keyboard goes with the sheet: a mark that came closer during the exit would end it half-way.
    if (visible) hiddenAt.value = offscreen;
  }, [hiddenAt, offscreen, visible]);

  // Either exit ends here, as soon as the surface is out of sight: a spring's
  // last points take longer than the rest of its way.
  useAnimatedReaction(
    () => closing.value && translateY.value >= hiddenAt.value,
    (gone, before) => {
      if (gone && !before) scheduleOnRN(completeExit);
    },
  );

  // Bounded internal exit. An interrupted or dropped Reanimated completion must
  // never leave the native Modal mounted and swallowing touches on the screen
  // below, so a JS fallback always unmounts within a fixed budget.
  // `flung`: the finger's spring is already taking the sheet away.
  const beginExit = useCallback((flung = false) => {
    if (closingRef.current) return;
    closingRef.current = true;
    dismissForgeKeyboard();
    closing.value = true;
    setExiting(true);
    clearExitTimer();
    // On the web there is no separate native Modal window: the sheet is a DOM
    // overlay, so any mounted-exit frame keeps its container in the hit-test and
    // can swallow the next tap. Unmount immediately once the parent has been
    // notified. Native keeps the animated exit, bounded by the JS fallback.
    if (reducedMotion || Platform.OS === 'web') {
      translateY.value = closeDistance;
      backdropOpacity.value = 0;
      completeExit();
      return;
    }
    if (!flung) {
      translateY.value = withTiming(Math.max(closeDistance, offscreen), { duration: forgeMotion.sheetExit, easing: forgeMotion.sheetExitEasing });
      backdropOpacity.value = withTiming(0, { duration: forgeMotion.state, easing: forgeMotion.sheetExitEasing });
    }
    exitTimerRef.current = setTimeout(completeExit, forgeMotion.sheetExit + 160);
  }, [backdropOpacity, clearExitTimer, closeDistance, closing, completeExit, offscreen, reducedMotion, translateY]);

  const close = useCallback((withHaptic = false, flung = false) => {
    if (closingRef.current) return;
    if (onBeforeClose?.() === false) {
      if (flung) {
        // The sheet was already leaving: bring it back to rest, usable.
        closing.value = false;
        translateY.value = reducedMotion ? 0 : withSpring(0, forgeMotion.sheetSpring);
      }
      return;
    }
    try {
      onCloseStart?.();
      if (withHaptic) lightHaptic();
      // Notify the parent synchronously on every close intent (close button,
      // backdrop, drag, Android Back). The exit animation is a local courtesy;
      // parent close state must never wait on Reanimated completing.
      onCloseRef.current();
    } finally {
      beginExit(flung);
    }
  }, [beginExit, closing, onBeforeClose, onCloseStart, reducedMotion, translateY]);

  useEffect(() => {
    if (!visible) {
      entryOffsetRef.current = initialOffset;
      setEntryContentReady(false);
      wasVisibleRef.current = false;
      return undefined;
    }
    // Dismiss the keyboard once as the sheet opens over the screen below. Without
    // this, iOS restores the previous first responder (e.g. the search field)
    // when this Modal later unmounts, so the keyboard reopens by itself. None of
    // Forge's sheets auto-focus a field on open, so this is safe.
    if (!wasVisibleRef.current) dismissForgeKeyboard();
    wasVisibleRef.current = true;
    clearExitTimer();
    closingRef.current = false;
    closing.value = false;
    // Arm onClosed for this open→close cycle.
    closedFiredRef.current = false;
    setExiting(false);
    setRendered(true);
    translateY.value = waitForContentLayoutBeforeEnter && entryContentReady
      ? entryOffsetRef.current
      : initialOffset;
    backdropOpacity.value = 0;
    // The source chooser is a required first step. Do not make its sheet
    // visible until its action card has a stable layout to travel with it.
    if (waitForContentLayoutBeforeEnter && !entryContentReady) {
      // Guarantee entry even if the content onLayout never sets readiness (for
      // example the keyboard is already up when the sheet opens, so onLayout
      // skips): the sheet must never get stuck mounted-but-invisible.
      entryFallbackRef.current = setTimeout(() => setEntryContentReady(true), 160);
      return () => {
        if (entryFallbackRef.current) clearTimeout(entryFallbackRef.current);
        entryFallbackRef.current = null;
      };
    }
    // Reduced motion, or a restore-in-place, presents the sheet already open.
    if (reducedMotion || enterInstantRef.current) {
      translateY.value = 0;
      backdropOpacity.value = 1;
      return undefined;
    }
    const frame = requestAnimationFrame(() => {
      // A timed ease-out (not a spring) so the open starts at full speed and
      // decelerates into place — no spring "accelerate from rest" lag. The spring
      // stays for the interactive drag snap-back below.
      translateY.value = withTiming(0, { duration: forgeMotion.sheetEnter, easing: forgeMotion.easing });
      backdropOpacity.value = withTiming(1, { duration: forgeMotion.transition, easing: forgeMotion.easing });
    });
    return () => cancelAnimationFrame(frame);
  }, [backdropOpacity, clearExitTimer, closing, entryContentReady, initialOffset, reducedMotion, translateY, visible, waitForContentLayoutBeforeEnter]);

  // Parent-driven close (visible flipped without a local close intent) runs the
  // same bounded exit, so a programmatic dismissal never abandons a mounted
  // Modal either.
  useEffect(() => {
    if (!visible && rendered && !closingRef.current) beginExit();
  }, [beginExit, rendered, visible]);

  // A parent that kept `visible` after the exit would leave an invisible Modal
  // over the app, taking its touches: show the sheet again instead.
  useEffect(() => {
    if (!visible || rendered || !closingRef.current) return;
    closingRef.current = false;
    closing.value = false;
    closedFiredRef.current = false;
    translateY.value = 0;
    backdropOpacity.value = 1;
    setRendered(true);
  }, [backdropOpacity, closing, rendered, translateY, visible]);

  useEffect(() => clearExitTimer, [clearExitTimer]);

  useEffect(() => {
    if (!visible || !keyboardAvoiding) {
      setKeyboardVisible(false);
      setKeyboardHeight(0);
      return undefined;
    }
    let restore: ReturnType<typeof setTimeout> | undefined;
    const subscription = addForgeSheetKeyboardListener((height, event) => {
      // iOS gives the keyboard's own duration: the sheet moves with it. Android reports 0.
      const duration = event.duration || forgeMotion.transition;
      sheetResizeDuration.value = duration;
      clearTimeout(restore);
      restore = setTimeout(() => { sheetResizeDuration.value = forgeMotion.transition; }, duration);
      setKeyboardVisible(height > 0);
      setKeyboardHeight(height);
    });
    return () => {
      subscription.remove();
      clearTimeout(restore);
      sheetResizeDuration.value = forgeMotion.transition;
    };
  }, [keyboardAvoiding, visible]);

  const createPan = useCallback(() => Gesture.Pan()
    .enabled(dragEnabled)
    .hitSlop({ top: 12, bottom: 12, left: 0, right: 0 })
    .activeOffsetY([-6, 6])
    .failOffsetX([-24, 24])
    .onStart(() => { dragStart.value = translateY.value; })
    .onUpdate((event) => {
      if (!closing.value) translateY.value = Math.max(0, dragStart.value + event.translationY);
    })
    // `completed` is false when the system takes the touch away: never a dismissal.
    .onEnd((event, completed) => {
      if (closing.value) return;
      const spring = { ...forgeMotion.sheetSpring, velocity: event.velocityY };
      const projected = Math.max(0, dragStart.value + event.translationY + event.velocityY * 0.12);
      if (completed && (projected >= dismissThreshold || event.velocityY > 900)) {
        // Leave with the finger's speed at once, on this thread; the target is a
        // little past the edge so that the sheet is still fast when it gets there.
        closing.value = true;
        translateY.value = withSpring(Math.max(closeDistance, hiddenAt.value) + 44, spring);
        // The rest is the same JS path as the close button and backdrop.
        scheduleOnRN(close, false, true);
      } else {
        translateY.value = reducedMotion || translateY.value <= 0 ? 0 : withSpring(0, spring);
      }
    }), [dragEnabled, dragStart, translateY, closing, closeDistance, dismissThreshold, close, hiddenAt, reducedMotion]);
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: reducedMotion ? 0 : translateY.value }] }));
  // The dimmer follows the sheet: wherever a finger, an opening or an exit puts it.
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: reducedMotion
      ? backdropOpacity.value
      : backdropOpacity.value * Math.max(0, 1 - translateY.value / hiddenAt.value),
  }));
  const keyboardBreathingRoom = 16;
  const compactSheetFitsAboveKeyboard =
    keyboardVisible &&
    naturalSheetHeight > 0 &&
    naturalSheetHeight + keyboardBreathingRoom <= windowHeight - keyboardHeight - insets.top;
  const keyboardSurfaceFillHeight = keyboardHeight + insets.bottom + (
    compactSheetFitsAboveKeyboard ? keyboardBreathingRoom : 0
  );
  // A sheet can never grow past the screen space above the top safe area. Its
  // body must own any overflow so a short viewport or the keyboard cannot
  // create an unreachable lower region.
  const maximumSheetHeight = windowHeight - insets.top;

  if (!visible && !rendered) return null;
  // While open, render (and remember) the live content; while exiting, keep
  // rendering the remembered content so the surface slides out with what the
  // user was looking at instead of an empty, collapsed card.
  const liveChildren = typeof children === 'function' ? children(() => close(false)) : children;
  if (visible && liveChildren != null && liveChildren !== false) lastChildrenRef.current = liveChildren;
  const renderedChildren = visible ? liveChildren : lastChildrenRef.current;
  // A caller that resets its view on closing may also change the height it asks for.
  if (visible) lastStyleRef.current = style;
  return (
    <Modal
      visible
      transparent
      animationType="none"
      hardwareAccelerated={Platform.OS === 'android'}
      statusBarTranslucent={Platform.OS === 'android'}
      navigationBarTranslucent={Platform.OS === 'android'}
      onRequestClose={() => {
        if (Platform.OS === 'android' && Keyboard.isVisible()) {
          dismissForgeKeyboard();
          return;
        }
        if (!onBackRequest?.()) close(true);
      }}
    >
      <View
        testID={testID}
        // `!visible` covers the render that closes a parent-driven sheet, before its exit starts.
        pointerEvents={exiting || !visible ? 'none' : 'auto'}
        style={[
          styles.backdrop,
          webViewportFill,
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.backdropVisual,
            backdropStyle,
            backdropIntensity === 'strong' && styles.strongBackdrop,
          ]}
        />
        <Pressable
          testID={backdropTestID}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          onPress={() => close(true)}
          style={StyleSheet.absoluteFill}
        />
        {keyboardVisible ? (
          <Animated.View
            entering={reducedMotion || Platform.OS === 'web' ? undefined : sheetKeyboardFillEntering}
            style={[
              styles.keyboardSurfaceFill,
              { height: keyboardSurfaceFillHeight, backgroundColor: sheetSurface },
            ]}
          >
            <Pressable accessible={false} onPress={dismissForgeKeyboard} style={StyleSheet.absoluteFill} />
          </Animated.View>
        ) : null}
        <View style={[styles.keyboardArea, styles.pointerEventsBoxNone]} accessibilityViewIsModal={!overlay}
          accessibilityElementsHidden={Boolean(overlay)}
          importantForAccessibility={overlay ? 'no-hide-descendants' : 'auto'}
          onAccessibilityEscape={!overlay ? () => { if (!onBackRequest?.()) close(true); } : undefined}
        >
          <NoticeLayer active={!exiting} surface={naturalSheetHeight}>
            <SheetDragContext.Provider value={dragEnabled ? createPan : null}>
            <SheetKeyboardContext.Provider value={keyboardVisible}>
              {/* Moved by its own view: the surface inside animates its size (never both on one view). */}
              <Animated.View pointerEvents="box-none" style={[styles.keyboardArea, sheetStyle]}>
              <SheetSurface
                testID={surfaceTestID}
                onLayout={(event) => {
                  if (keyboardVisible) return;
                  const height = event.nativeEvent.layout.height;
                  setNaturalSheetHeight(height);
                  if (visible && waitForContentLayoutBeforeEnter && !entryContentReady) {
                    // A fixed entry offset can leave the lower half of a tall
                    // sheet visible before its first animation frame. Place the
                    // measured sheet entirely below the viewport first.
                    entryOffsetRef.current = Math.max(initialOffset, height + 16);
                    if (!reducedMotion && !enterInstantRef.current) translateY.value = entryOffsetRef.current;
                    setEntryContentReady(true);
                  }
                }}
                style={[
                  styles.sheet,
                  // The sheet is a base surface; elevated controls and nested cards
                  // (surfaceElevated) then separate from it by tone in both themes.
                  { backgroundColor: theme.surface, shadowColor: theme.shadow },
                  lastStyleRef.current,
                  { maxHeight: maximumSheetHeight },
                  keyboardVisible && (compactSheetFitsAboveKeyboard
                    ? styles.keyboardRaisedSheet
                    : styles.keyboardExpandedSheet),
                  keyboardVisible && compactSheetFitsAboveKeyboard && {
                    bottom: keyboardHeight + keyboardBreathingRoom,
                  },
                  keyboardVisible && !compactSheetFitsAboveKeyboard && {
                    top: insets.top,
                    bottom: keyboardHeight,
                  },
                  // Only before the entrance: a closing sheet is not ready either, and must be seen leaving.
                  visible && waitForContentLayoutBeforeEnter && !entryContentReady && styles.preparingSheet,
                ]}
              >
                <ForgeControlSurface.Provider value={sheetSurface}>
                  {dragArea ? dragArea(renderedChildren) : renderedChildren}
                </ForgeControlSurface.Provider>
              </SheetSurface>
              </Animated.View>
            </SheetKeyboardContext.Provider>
            </SheetDragContext.Provider>
          </NoticeLayer>
        </View>
        {overlay}
      </View>
    </Modal>
  );
}

export function ForgeBottomSheetHandle() {
  const theme = useForgeTheme();
  const createPan = useContext(SheetDragContext);
  const pan = React.useMemo(() => createPan?.() ?? null, [createPan]);
  const isInsideDragArea = useContext(SheetDragAreaContext);
  const handle = (
    <View testID="forge-sheet-drag-tab" collapsable={false} style={styles.handleTouchArea}>
      <View style={[styles.handle, { backgroundColor: theme.divider }]} />
    </View>
  );
  return pan && !isInsideDragArea ? <GestureDetector gesture={pan}>{handle}</GestureDetector> : handle;
}

export function ForgeBottomSheetDragArea({ children, enabled = true }: { children: React.ReactNode; enabled?: boolean }) {
  const createPan = useContext(SheetDragContext);
  const pan = React.useMemo(() => createPan?.() ?? null, [createPan]);
  const isInsideDragArea = useContext(SheetDragAreaContext);
  const inactivePan = React.useMemo(() => Gesture.Pan().enabled(false), []);
  const area = (
    <SheetDragAreaContext.Provider value>
      <View testID="forge-sheet-drag-area" collapsable={false} style={styles.dragArea}>
        {children}
      </View>
    </SheetDragAreaContext.Provider>
  );
  return pan && !isInsideDragArea ? <GestureDetector gesture={enabled ? pan : inactivePan}>{area}</GestureDetector> : area;
}

const styles = StyleSheet.create({
  pointerEventsBoxNone: { pointerEvents: 'box-none' },
  backdrop: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
  },
  // Only the dimmer fades. The sheet must stay fully opaque throughout its
  // entrance, otherwise the underlying screen becomes readable through it.
  backdropVisual: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(23,25,28,0.24)',
  },
  strongBackdrop: { backgroundColor: 'rgba(23,25,28,0.42)' },
  keyboardArea: { flex: 1, justifyContent: 'flex-end' },
  keyboardSurfaceFill: { position: 'absolute', right: 0, bottom: 0, left: 0 },
  sheet: {
    overflow: 'hidden',
    borderTopLeftRadius: scaleUI(28),
    borderTopRightRadius: scaleUI(28),
    shadowOpacity: 0.22,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: -8 },
    elevation: 12,
  },
  preparingSheet: { opacity: 0 },
  keyboardExpandedSheet: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    left: 0,
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  keyboardRaisedSheet: {
    position: 'absolute',
    right: 0,
    left: 0,
  },
  // Enlarges the drag tab's target without changing the visible handle or header geometry.
  handleTouchArea: {
    width: 120,
    height: scaleUI(29),
    alignSelf: 'center',
    alignItems: 'center',
    paddingTop: 10,
    marginTop: 0,
    marginBottom: -10,
  },
  handle: { width: scaleUI(48), height: scaleUI(5), borderRadius: scaleUI(3) },
  dragArea: { alignSelf: 'stretch' },
});
