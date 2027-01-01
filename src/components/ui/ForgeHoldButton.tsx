/**
 * A red button that acts only after a press and hold: it fills from left to right, then calls `onHold` once.
 * A quick tap shows `tapHint`. Releasing early, sliding off, a scroll taking over, the app leaving the front or the
 * screen losing focus cancels it. Assistive technology and the keyboard cannot be asked to hold, so their
 * activation calls `onActivate`, which asks for confirmation instead.
 */
import { NavigationContext } from '@react-navigation/native';
import React from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  AppState,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useT } from '../../state/LanguageContext';
import { forgeMotion } from '../../theme/motion';
import { scaleUI } from '../../theme/scale';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { typeScale } from '../../theme/tokens';
import { ForgeText as Text } from './ForgeText';
import { lightHaptic, mediumHaptic } from './haptics';

/** A scroll that starts on the button takes over within this time, before anything is shown or felt. */
const ARM_MS = 80;
const FILL_MS = 1200;
const HOLD_MS = ARM_MS + FILL_MS;
const HINT_MS = 2000;
/** How far a finger may drift past the edge before it counts as sliding off. */
const SLOP = 12;

interface ForgeHoldButtonProps {
  label: string;
  holdingLabel: string;
  tapHint: string;
  onHold: () => void;
  onActivate: () => void;
  /** The action is running: the button stays full with a spinner and takes no input. */
  busy?: boolean;
  disabled?: boolean;
  testID?: string;
}

// Web only: a long press must not select text or open the browser's menu.
const webNoSelect = { userSelect: 'none', WebkitTouchCallout: 'none', cursor: 'pointer' } as unknown as ViewStyle;

export function ForgeHoldButton({
  label,
  holdingLabel,
  tapHint,
  onHold,
  onActivate,
  busy = false,
  disabled = false,
  testID,
}: ForgeHoldButtonProps) {
  const theme = useForgeTheme();
  const t = useT();
  const { fontScale } = useWindowDimensions();
  const navigation = React.useContext(NavigationContext);
  const inactive = disabled || busy;
  const [phase, setPhase] = React.useState<'idle' | 'holding' | 'hint' | 'fired'>('idle');
  const [width, setWidth] = React.useState(0);
  const progress = useSharedValue(0);
  const size = React.useRef({ width: 0, height: 0 });
  /** The live touch: where the button's edges are on the page, and whether the fill has started. */
  const touch = React.useRef<{ left: number; top: number; filling: boolean } | null>(null);
  const timers = React.useRef<ReturnType<typeof setTimeout>[]>([]);
  const screenReader = React.useRef(false);

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  // The fill is the feedback itself, so Reduce Motion keeps it; running back is not.
  const fill = () => {
    progress.value = withTiming(1, { duration: FILL_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never });
  };
  const runBack = () => {
    progress.value = withTiming(0, { duration: forgeMotion.sheetExit, easing: forgeMotion.easing });
  };
  const cancel = React.useCallback(() => {
    if (!touch.current) return;
    touch.current = null;
    clearTimers();
    runBack();
    setPhase('idle');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const grant = (event: GestureResponderEvent) => {
    const { pageX, pageY, locationX, locationY } = event.nativeEvent;
    clearTimers();
    touch.current = { left: pageX - locationX, top: pageY - locationY, filling: false };
    timers.current = [
      setTimeout(() => {
        if (!touch.current) return;
        touch.current.filling = true;
        lightHaptic();
        setPhase('holding');
        fill();
      }, ARM_MS),
      setTimeout(() => {
        if (!touch.current) return;
        touch.current = null;
        mediumHaptic();
        setPhase('fired');
        onHold();
      }, HOLD_MS),
    ];
  };

  const move = (event: GestureResponderEvent) => {
    const start = touch.current;
    if (!start) return;
    const x = event.nativeEvent.pageX - start.left;
    const y = event.nativeEvent.pageY - start.top;
    if (x < -SLOP || y < -SLOP || x > size.current.width + SLOP || y > size.current.height + SLOP) cancel();
  };

  const release = () => {
    const start = touch.current;
    if (!start) return;
    const tapped = !start.filling;
    cancel();
    if (!tapped) return;
    // Some screen readers pass their activation on as a quick touch.
    if (screenReader.current) {
      onActivate();
      return;
    }
    setPhase('hint');
    timers.current = [setTimeout(() => setPhase('idle'), HINT_MS)];
  };

  const activate = () => {
    if (inactive) return;
    cancel();
    onActivate();
  };

  React.useEffect(() => clearTimers, []);
  React.useEffect(() => {
    if (inactive) cancel();
  }, [inactive, cancel]);
  React.useEffect(() => {
    // Empty again once the action has ended.
    if (phase === 'fired' && !busy) {
      runBack();
      setPhase('idle');
    }
  }, [busy, phase]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') cancel();
    });
    const unsubscribe = navigation?.addListener('blur', cancel);
    return () => {
      subscription.remove();
      unsubscribe?.();
    };
  }, [cancel, navigation]);
  React.useEffect(() => {
    // The web build cannot tell (it always answers yes), and needs no answer: its clicks say how they were made.
    if (Platform.OS === 'web') return undefined;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => { screenReader.current = on; });
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', (on) => { screenReader.current = on; });
    return () => subscription.remove();
  }, []);

  const fillStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));
  const text = phase === 'holding' ? holdingLabel : phase === 'hint' ? tapHint : label;
  // 44 with the border, like Button. Two lines of the label fit in it, also when the system text is larger, so a
  // longer holding label does not change the height under the finger.
  const minHeight = Math.max(40, typeScale.controlLabel.lineHeight * 2 * fontScale);
  const face = (color: string) => (
    <View style={[styles.face, { minHeight }]}>
      {busy ? <ActivityIndicator size="small" color={color} /> : null}
      <Text style={[styles.label, { color }]}>{text}</Text>
    </View>
  );

  // Keyboard and switch activation arrive differently on each platform.
  const platformProps = (Platform.OS === 'web'
    ? {
        tabIndex: inactive ? -1 : 0,
        onKeyDown: (event: { key: string; repeat?: boolean; preventDefault: () => void }) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          if (!event.repeat) activate();
        },
        // A screen reader's click has no pointer behind it; a finger's or a mouse's counts at least one.
        onClick: (event: { nativeEvent: { detail?: number } }) => {
          if (event.nativeEvent.detail === 0) activate();
        },
        onContextMenu: (event: { preventDefault: () => void }) => event.preventDefault(),
      }
    : Platform.OS === 'android'
      ? {
          focusable: !inactive,
          // Hardware keyboard. Finger taps never reach this: React Native's views do not click on touch.
          onClick: activate,
          // TalkBack and Switch Access.
          accessibilityActions: [{ name: 'activate' }],
          onAccessibilityAction: activate,
        }
      : // VoiceOver, Switch Control and Full Keyboard Access.
        { onAccessibilityTap: activate }) as ViewProps;

  return (
    <View
      {...platformProps}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={t('dataTransfer.holdHint')}
      accessibilityState={{ disabled: inactive, busy }}
      aria-disabled={inactive}
      testID={testID}
      onLayout={({ nativeEvent }) => { size.current = nativeEvent.layout; }}
      onStartShouldSetResponder={() => !inactive}
      onResponderGrant={grant}
      onResponderMove={move}
      onResponderRelease={release}
      // A scroll may take over; the browser's long-press menu may not.
      onResponderTerminationRequest={(event) => (event.nativeEvent as { type?: string }).type !== 'contextmenu'}
      onResponderTerminate={cancel}
      style={[
        styles.button,
        Platform.OS === 'web' && webNoSelect,
        { backgroundColor: theme.destructiveSurface, borderColor: theme.textDestructive },
        disabled && !busy && styles.disabled,
      ]}
    >
      <View style={styles.inert} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
        {face(theme.textPrimary)}
        <Animated.View
          testID={testID ? `${testID}-fill` : undefined}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
          style={[styles.fill, { backgroundColor: theme.textDestructive }, fillStyle]}
        >
          {/* The same label in the filled colours, uncovered by the fill. */}
          <View style={[styles.fillFace, { width }]}>{face(theme.onActionPrimary)}</View>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  button: { borderWidth: 2, borderRadius: scaleUI(16), overflow: 'hidden' },
  disabled: { opacity: 0.55 },
  inert: { pointerEvents: 'none' },
  face: {
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  label: { ...typeScale.controlLabel, flexShrink: 1, textAlign: 'center' },
  fill: { position: 'absolute', top: 0, bottom: 0, left: 0, overflow: 'hidden' },
  fillFace: { height: '100%', justifyContent: 'center' },
});
