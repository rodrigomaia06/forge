import { scheduleOnRN } from 'react-native-worklets';
import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { useT } from '../state/LanguageContext';
import { NavigationItem, selectionHaptic } from './ui';
import { centeredPressFeedback } from './ui/ForgePressable';
import { getWorkoutTypePresentation } from '../domain/workouts/presentation';
import { colors, radii } from '../theme/tokens';
import { forgeMotion, stretchEdges, useForgeReducedMotion } from '../theme/motion';
import { useSettings } from '../state/SettingsContext';
import { useActiveWorkout } from '../state/WorkoutContext';
import {
  dockIndexAtPosition,
  forgeDockGeometry,
  getDockSlotGeometry,
  getDockWidths,
} from './dockGeometry';
import type { ForgeTheme, IconName, RootTabParamList } from '../types';

interface BottomNavigationProps {
  tabBarProps: BottomTabBarProps;
  theme?: ForgeTheme;
  compact?: boolean;
  /** UI-thread dock width; required while the surface is animating. */
  surfaceWidth: SharedValue<number>;
  surfaceHeight: SharedValue<number>;
  canvasWidth: number;
  controlWidth: number;
  hasActiveWorkout: boolean;
  onNavigate?: () => void;
}
type BottomNavigationScreen = keyof RootTabParamList;
type NavigationItemEntry = [IconName, string, BottomNavigationScreen, boolean];
/** English testID suffixes; the labels follow the interface language. */
const testKeys: Record<BottomNavigationScreen, string> = {
  Dashboard: 'dashboard',
  History: 'history',
  ActiveWorkout: 'workout',
  Plans: 'plans',
  Settings: 'settings',
};

export function BottomNavigation({
  tabBarProps,
  theme = colors,
  compact = false,
  surfaceWidth,
  surfaceHeight,
  canvasWidth,
  controlWidth,
  hasActiveWorkout,
  onNavigate,
}: BottomNavigationProps) {
  const { navigation, state } = tabBarProps;
  const t = useT();
  const activeWorkout = useActiveWorkout();
  const { preferences } = useSettings();
  const indicatorOpacity = useSharedValue(0);
  // The pill's two edges in tab slots; equal at rest and under a dragging finger.
  const pillStart = useSharedValue(0);
  const pillEnd = useSharedValue(0);
  // The slot the pill is already moving to, so a landed drag does not restart it.
  const pillTarget = useSharedValue(0);
  const dragIndex = useSharedValue(0);
  const lastScrubIndex = useSharedValue(-1);
  // Grows the selection pill a touch while scrubbing, easing back on release.
  const dragScale = useSharedValue(1);
  // The tab the scrub is previewing, so its icon lights up before commit.
  const [previewIndex, setPreviewIndex] = React.useState<number | null>(null);
  const reducedMotion = useForgeReducedMotion();
  const activeWorkoutIcon = activeWorkout
    ? getWorkoutTypePresentation(activeWorkout.type, preferences.workoutTypes, theme, 1).icon
    : 'fitness-outline';
  const items: NavigationItemEntry[] = [
    ['home-outline', t('common.dashboard'), 'Dashboard', false],
    ['time-outline', t('common.history'), 'History', false],
    ...(hasActiveWorkout
      ? [[activeWorkoutIcon, t('common.workout'), 'ActiveWorkout', true] as NavigationItemEntry]
      : []),
    ['book', t('common.plans'), 'Plans', false],
    ['menu', t('common.settings'), 'Settings', false],
  ];
  // Every tab's press tint takes the resting selection pill's shape.
  const widths = getDockWidths(useWindowDimensions().width);
  const pill = getDockSlotGeometry(
    compact ? widths.compact : hasActiveWorkout ? widths.activeWorkout : widths.regular,
    compact ? forgeDockGeometry.compactSurfaceHeight : forgeDockGeometry.surfaceHeight,
    canvasWidth,
    items.length,
    0,
  );
  const pillFeedback = centeredPressFeedback(pill.indicatorWidth, radii.capsule, pill.indicatorHeight);
  const activeRoute = state.routes[state.index]?.name as BottomNavigationScreen;
  const currentActiveIndex = items.findIndex(([, , screen]) => screen === activeRoute);

  // The screen the pill last showed; null until it is first placed.
  const pillScreen = useRef<BottomNavigationScreen | null>(null);
  useEffect(() => {
    const next = Math.max(0, currentActiveIndex);
    // A screen with no tab of its own in the dock shows no pill.
    const shown = currentActiveIndex < 0 ? 0 : 1;
    // Only a new selection moves the pill. It is placed at once on first mount (a cold launch
    // onto another tab must not slide in from Dashboard) and when a workout adds or removes
    // a tab under the selected screen.
    const selected = pillScreen.current !== null && pillScreen.current !== activeRoute;
    const first = pillScreen.current === null;
    pillScreen.current = activeRoute;
    if (!selected || reducedMotion) {
      pillStart.value = next;
      pillEnd.value = next;
    } else if (pillTarget.get() !== next) {
      stretchEdges(pillStart, pillEnd, next, next, forgeMotion.trailEdge);
    }
    pillTarget.value = next;
    if (first) {
      indicatorOpacity.value = shown;
      setPreviewIndex(null);
      return;
    }
    indicatorOpacity.value = reducedMotion
      ? shown
      : withTiming(shown, { duration: forgeMotion.state, easing: forgeMotion.easing });
    // Once a navigation lands (from a tap or a committed scrub), the real active
    // tab is authoritative again, so drop any scrub preview.
    setPreviewIndex(null);
  }, [activeRoute, currentActiveIndex, indicatorOpacity, pillEnd, pillStart, pillTarget, reducedMotion]);

  const selectionIndicatorStyle = useAnimatedStyle(() => {
    const slot = getDockSlotGeometry(
      surfaceWidth.get(),
      surfaceHeight.get(),
      canvasWidth,
      items.length,
      pillStart.get(),
    );
    const stretch = Math.max(0, pillEnd.get() - pillStart.get()) * slot.slotWidth;
    return {
      opacity: indicatorOpacity.value,
      width: slot.indicatorWidth + stretch,
      height: slot.indicatorHeight,
      transform: [
        { translateX: slot.indicatorLeft },
        { translateY: slot.indicatorTop },
        { scale: dragScale.value },
      ],
    };
  });

  const goTo = (screen: BottomNavigationScreen): void => {
    const target = state.routes.find((route) => route.name === screen);
    if (!target || activeRoute === screen) return;
    const event = navigation.emit({
      type: 'tabPress',
      target: target.key,
      canPreventDefault: true,
    });
    if (event.defaultPrevented) return;
    selectionHaptic();
    onNavigate?.();
    navigation.navigate(screen);
  };

  const itemCount = items.length;
  const screens = items.map(([, , screen]) => screen);
  const commitScrub = (index: number): void => {
    const screen = screens[index];
    if (screen) goTo(screen);
  };
  // Tap a tab, or press-and-drag across the dock and the highlight scrubs to the
  // slot under the finger as a live preview, committing on release (iOS-26 dock
  // feel). activeOffsetX lets a plain tap flow through to the tab buttons.
  const scrub = Gesture.Pan()
    .activeOffsetX([-8, 8])
    .onStart(() => {
      lastScrubIndex.value = -1;
      dragIndex.value = Math.max(0, currentActiveIndex);
      indicatorOpacity.value = 1;
      // Reduce Motion: jump to the final scale/position instead of springing.
      dragScale.value = reducedMotion ? 1.12 : withSpring(1.12, forgeMotion.dockSpring);
    })
    .onUpdate((event) => {
      const index = dockIndexAtPosition(event.x, surfaceWidth.get(), canvasWidth, itemCount);
      // Glide the pill toward the slot under the finger rather than teleporting.
      pillStart.value = reducedMotion ? index : withSpring(index, forgeMotion.dockSpring);
      pillEnd.value = reducedMotion ? index : withSpring(index, forgeMotion.dockSpring);
      pillTarget.value = index;
      if (index !== lastScrubIndex.value) {
        lastScrubIndex.value = index;
        dragIndex.value = index;
        scheduleOnRN(selectionHaptic);
        scheduleOnRN(setPreviewIndex, index);
      }
    })
    .onEnd(() => {
      // Settle on the committed slot; the preview highlight holds there until the
      // navigation lands and the real active tab takes over (see the effect).
      const index = dragIndex.value;
      pillStart.value = reducedMotion ? index : withSpring(index, forgeMotion.dockSpring);
      pillEnd.value = reducedMotion ? index : withSpring(index, forgeMotion.dockSpring);
      pillTarget.value = index;
      scheduleOnRN(commitScrub, dragIndex.value);
    })
    .onFinalize((_event, success) => {
      if (!success && currentActiveIndex < 0) {
        indicatorOpacity.value = 0;
        scheduleOnRN(setPreviewIndex, null);
      }
      dragScale.value = reducedMotion ? 1 : withSpring(1, forgeMotion.dockSpring);
    });

  return (
    <GestureDetector gesture={scrub}>
      <Animated.View
        pointerEvents="box-none"
        style={[
          styles.navigation,
          {
            width: canvasWidth,
            height: forgeDockGeometry.surfaceHeight,
            position: 'absolute',
            bottom: 0,
          },
        ]}
      >
        <Animated.View
          testID="dashboard-nav-selection-pill"
          style={[
            styles.selectionPill,
            styles.pointerEventsNone,
            selectionIndicatorStyle,
            {
              backgroundColor: theme.dockSelected || theme.slate,
            },
          ]}
        />
        {items.map(([icon, label, screen, emphasis], index) => {
          const active = activeRoute === screen;
          // While scrubbing, the previewed tab reads as selected so the icon
          // matches the pill under the finger; icon size stays keyed to the real
          // active tab so the row never resizes mid-scrub.
          const highlighted = previewIndex != null ? index === previewIndex : active;
          // The live-workout (emphasis) icon is larger (40) but wears the muted
          // slate tint, so it stands out by size without the loud accent colour.
          const iconSize = compact
            ? active
              ? emphasis
                ? 34
                : 27
              : 23
            : emphasis
              ? 40
              : hasActiveWorkout
                ? 27
                : 29;
          return (
            <DockItemSlot
              key={screen}
              index={index}
              itemCount={items.length}
              surfaceWidth={surfaceWidth}
              surfaceHeight={surfaceHeight}
              canvasWidth={canvasWidth}
              controlWidth={controlWidth}
              compact={compact}
            >
              <NavigationItem
                icon={icon}
                label={label}
                testKey={testKeys[screen]}
                active={highlighted}
                emphasis={emphasis}
                onPress={() => goTo(screen)}
                theme={theme}
                iconSize={iconSize}
                compact={compact}
                pressFeedbackStyle={pillFeedback}
                accessibilityLabel={label}
              />
            </DockItemSlot>
          );
        })}
      </Animated.View>
    </GestureDetector>
  );
}

/** Keep tab content in a fixed layout; resizing only moves each slot's transform. */
function DockItemSlot({
  index,
  itemCount,
  surfaceWidth,
  surfaceHeight,
  canvasWidth,
  controlWidth,
  compact,
  children,
}: {
  index: number;
  itemCount: number;
  surfaceWidth: SharedValue<number>;
  surfaceHeight: SharedValue<number>;
  canvasWidth: number;
  controlWidth: number;
  compact: boolean;
  children: React.ReactNode;
}) {
  const position = useAnimatedStyle(() => {
    const slot = getDockSlotGeometry(
      surfaceWidth.get(),
      surfaceHeight.get(),
      canvasWidth,
      itemCount,
      index,
    );
    return {
      transform: [
        { translateX: slot.centerX - controlWidth / 2 },
        { translateY: slot.centerY - forgeDockGeometry.surfaceHeight / 2 },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: 0,
          top: 0,
          width: controlWidth,
          height: forgeDockGeometry.surfaceHeight,
          justifyContent: 'center',
        },
        position,
      ]}
    >
      <View style={{ width: '100%', height: compact ? 44 : 58 }}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pointerEventsNone: { pointerEvents: 'none' },
  navigation: {
    zIndex: 1,
    backgroundColor: 'transparent',
  },
  selectionPill: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderRadius: radii.capsule,
  },
});
