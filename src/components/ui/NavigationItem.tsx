import { ForgePressable as Pressable } from './ForgePressable';
import React, { useEffect, useRef } from 'react';
import {
  Animated as RNAnimated,
  Easing as RNEasing,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Icon } from './Icon';
import { ForgeText as Text } from './ForgeText';
import { colors } from '../../theme/tokens';
import { typeScale } from '../../theme/tokens';
import { forgeDockGeometry } from '../dockGeometry';
import { forgeMotion, forgeMotionDuration, useForgeReducedMotion } from '../../theme/motion';
import type { ForgeTheme, IconName } from '../../types';

const RESTING_ICON_SCALE = 0.96;
const SELECTED_ICON_SCALE = 1.1;

interface NavigationItemProps {
  icon: IconName;
  label: string;
  /** Language-independent testID suffix. */
  testKey: string;
  active?: boolean;
  emphasis?: boolean;
  onPress: () => void;
  theme?: ForgeTheme;
  iconSize?: number;
  compact?: boolean;
  /** The tint of the selection pill's shape, which is wider than the tab itself. */
  pressFeedbackStyle?: StyleProp<ViewStyle>;
  /** A compact, live metadata value such as the active rest countdown. */
  badge?: string;
  accessibilityLabel?: string;
}

export function NavigationItem({
  icon,
  label,
  testKey,
  active = false,
  emphasis = false,
  onPress,
  theme = colors,
  iconSize = 23,
  compact = false,
  pressFeedbackStyle,
  badge,
  accessibilityLabel,
}: NavigationItemProps) {
  const activeProgress = useRef(new RNAnimated.Value(0)).current;
  // The selected icon reads 10% larger. A transform that scales a view above 1
  // stretches its already-rendered glyph, which pixelates mid-animation, so draw the
  // icon at the selected size and only ever scale it down (resting ≈0.87, selected 1).
  const drawnIconSize = Math.round(iconSize * SELECTED_ICON_SCALE);
  const restingScale = (iconSize * RESTING_ICON_SCALE) / drawnIconSize;
  const selectedScale = (iconSize * SELECTED_ICON_SCALE) / drawnIconSize;
  const reducedMotion = useForgeReducedMotion();

  useEffect(() => {
    RNAnimated.timing(activeProgress, {
      toValue: active ? 1 : 0,
      duration: forgeMotionDuration(reducedMotion, forgeMotion.transition),
      easing: RNEasing.out(RNEasing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [active, activeProgress, reducedMotion]);

  return (
    <View style={styles.itemAnimation}>
      <Pressable
        testID={active ? 'dashboard-nav-active' : `dashboard-nav-${testKey}`}
        // The dock's feedback is the moving selection pill and the icon's own selected
        // size; also shrinking the whole tab on press made the icon resample (soft) on iOS.
        pressScale={false}
        pressFeedbackStyle={pressFeedbackStyle}
        accessibilityRole="tab"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ selected: active }}
        aria-selected={active}
        onPress={onPress}
        style={({ pressed }) => [
          styles.item,
          compact && styles.itemCompact,
          active && styles.activeItem,
          emphasis && styles.emphasisItem,
          pressed && styles.pressed,
        ]}
      >
        <RNAnimated.View
          style={[
            styles.iconFrame,
            compact && styles.iconFrameCompact,
            active && styles.activeIconFrame,
            active && compact && styles.activeIconFrameCompact,
            {
              opacity: activeProgress.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }),
              transform: emphasis
                ? []
                : [
                    {
                      scale: activeProgress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [restingScale, selectedScale],
                      }),
                    },
                  ],
            },
          ]}
        >
          <Icon
            name={
              (active || emphasis
                ? icon.replace('-outline', '')
                : icon) as import('../../types').IconName
            }
            size={emphasis ? iconSize : drawnIconSize}
            color={
              active
                ? theme.dockForeground || theme.surface
                : emphasis
                  ? // A mid-tone so the larger live-workout icon reads as distinct
                    // without the loud near-black/near-white of actionPrimary.
                    theme.slate
                  : theme.dockMuted || theme.slate
            }
            weight={emphasis ? 'thin' : active ? 'fill' : 'regular'}
          />
          {badge ? (
            <View
              style={[
                styles.badge,
                { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.badgeText, { color: theme.textPrimary }]}>{badge}</Text>
            </View>
          ) : null}
        </RNAnimated.View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  itemAnimation: { flex: 1, alignItems: 'center' },
  item: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: forgeDockGeometry.minimumTouchSize,
    minHeight: 52,
    paddingHorizontal: 3,
    borderRadius: 1000,
    marginVertical: 3,
  },
  iconFrame: {
    position: 'relative',
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  iconFrameCompact: { width: 44, height: 44, borderRadius: 22 },
  activeItem: { width: '100%', marginHorizontal: 2 },
  emphasisItem: { width: '100%', marginHorizontal: 2 },
  activeIconFrame: { width: 44, height: 44, borderRadius: 22 },
  activeIconFrameCompact: { width: 44, height: 44, borderRadius: 22 },
  inactiveLabel: { opacity: 0.68 },
  activeLabel: { color: colors.selectionIndicator, fontWeight: '700' },
  badge: {
    position: 'absolute',
    top: -4,
    right: -16,
    minWidth: 34,
    minHeight: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { ...typeScale.caption, fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.65 },
  itemCompact: { height: 44, minHeight: 44, marginVertical: 0 },
});
