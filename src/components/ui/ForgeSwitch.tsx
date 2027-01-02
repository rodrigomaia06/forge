import React, { useEffect } from 'react';
import { I18nManager, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { forgeMotion, stretchEdges, useForgeReducedMotion } from '../../theme/motion';
import { useForgeTheme } from '../../theme/ThemeProvider';

interface ForgeSwitchProps {
  value: boolean;
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

const TRACK_WIDTH = 48;
const TRACK_HEIGHT = 28;
const TRACK_PADDING = 2;
const THUMB_SIZE = 24;
// Distance the thumb travels between the off and on positions.
const THUMB_TRAVEL = TRACK_WIDTH - TRACK_PADDING * 2 - THUMB_SIZE;

/**
 * Presentational switch; the containing row owns interaction and accessibility.
 * On toggle the track colour cross-fades and the thumb stretches toward its new
 * side (`stretchEdges`, as the segmented pills do), never leaving the track.
 */
export function ForgeSwitch({ value, disabled = false, testID, style }: ForgeSwitchProps) {
  const theme = useForgeTheme();
  const reducedMotion = useForgeReducedMotion();
  const progress = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    const target = value ? 1 : 0;
    progress.value = reducedMotion
      ? target
      : withTiming(target, { duration: forgeMotion.state, easing: forgeMotion.easing });
  }, [value, reducedMotion, progress]);

  // The thumb's two edges, measured from the off side.
  const off = value ? THUMB_TRAVEL : 0;
  const thumbStart = useSharedValue(off);
  const thumbEnd = useSharedValue(off + THUMB_SIZE);
  useEffect(() => {
    if (reducedMotion) {
      thumbStart.set(off);
      thumbEnd.set(off + THUMB_SIZE);
    } else stretchEdges(thumbStart, thumbEnd, off, off + THUMB_SIZE, forgeMotion.switchTrailEdge);
  }, [off, reducedMotion, thumbStart, thumbEnd]);
  // `left` mirrors in a right-to-left layout; the translation must mirror with it.
  const direction = I18nManager.isRTL ? -1 : 1;

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [theme.surfaceMuted, theme.selectionIndicator],
    ),
  }));
  const thumbStyle = useAnimatedStyle(() => ({
    width: thumbEnd.get() - thumbStart.get(),
    transform: [{ translateX: direction * thumbStart.get() }],
  }));

  return (
    <Animated.View
      testID={testID}
      style={[styles.track, styles.pointerEventsNone, trackStyle, disabled && styles.disabled, style]}
    >
      <Animated.View
        testID="forge-switch-thumb"
        style={[styles.thumb, { backgroundColor: theme.surface }, thumbStyle]}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pointerEventsNone: { pointerEvents: 'none' },
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: 14,
  },
  thumb: {
    position: 'absolute',
    top: TRACK_PADDING,
    left: TRACK_PADDING,
    height: THUMB_SIZE,
    borderRadius: 12,
  },
  disabled: { opacity: 0.55 },
});
