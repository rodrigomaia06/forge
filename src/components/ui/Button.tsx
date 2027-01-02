import { ForgePressable as Pressable } from './ForgePressable';
import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  type Insets,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { forgeMotion, useForgeReducedMotion } from '../../theme/motion';
import { Icon } from './Icon';
import { ForgeText as Text } from './ForgeText';
import { colors, radii, shadows, typeScale } from '../../theme/tokens';
import { scaleUI } from '../../theme/scale';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { lightHaptic, mediumHaptic } from './haptics';
import { resolveForgeControlFill, useForgeControlSurface } from './ForgeControlSurface';
import type { ForgeTheme, IconName, IconWeight } from '../../types';

interface ButtonProps {
  label?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost';
  icon?: IconName;
  iconSize?: number;
  iconWeight?: IconWeight;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  theme?: ForgeTheme;
  tone?: 'neutral' | 'success' | 'destructive';
  haptic?: 'none' | 'light' | 'medium';
  hitSlop?: number | Insets;
  /** Delay before the press engages, so a scroll starting on the button from
   * standstill is handed to an enclosing list instead of being swallowed. */
  pressDelay?: number;
  /** Off where a wrapper paints the shape, which must not end up larger than its tint. */
  pressScale?: boolean;
}

export function Button({
  label,
  accessibilityLabel,
  accessibilityHint,
  onPress,
  variant = 'primary',
  icon,
  iconSize = scaleUI(20),
  iconWeight = 'regular',
  loading = false,
  disabled = false,
  style,
  labelStyle,
  theme,
  tone,
  haptic,
  hitSlop,
  pressDelay,
  pressScale,
}: ButtonProps) {
  const contextTheme = useForgeTheme();
  const resolvedTheme = theme ?? contextTheme ?? colors;
  const parentSurface = useForgeControlSurface();
  const controlFill = resolveForgeControlFill(resolvedTheme, parentSurface);
  const disabledFill = controlFill;
  const isPrimary = variant === 'primary';
  const isOutline = variant === 'outline';
  const isGhost = variant === 'ghost';
  const resolvedTone = tone ?? 'neutral';
  const borderless = resolvedTheme.colorScheme === 'light';
  const textColor =
    disabled || loading
      ? resolvedTheme.textDisabled
      : foregroundFor(resolvedTone, isPrimary, resolvedTheme);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      aria-busy={loading}
      disabled={disabled || loading}
      hitSlop={hitSlop}
      unstable_pressDelay={pressDelay}
      pressScale={pressScale}
      onPress={() => {
        const feedback = haptic ?? (isPrimary ? 'medium' : 'light');
        if (feedback === 'light') lightHaptic();
        if (feedback === 'medium') mediumHaptic();
        onPress();
      }}
      style={({ pressed }) => [
        styles.base,
        isPrimary && styles.primary,
        buttonSurface(variant, resolvedTone, resolvedTheme, controlFill),
        // The `outline` variant keeps its 2px ring in BOTH themes — if a button is
        // outlined in Dark it is outlined in Light too (the deepened Light `border`
        // token makes the neutral ring visible). `secondary`/ghost stay borderless;
        // Light secondary separates by its tonal fill + the card shadow.
        isOutline && styles.outline,
        borderless &&
          !isPrimary &&
          !isGhost &&
          !isOutline && [styles.tonalShadow, { shadowColor: resolvedTheme.shadow }],
        isGhost && styles.ghost,
        (disabled || loading) && [
          styles.disabled,
          { backgroundColor: isGhost ? 'transparent' : disabledFill, borderColor: disabledFill },
        ],
        pressed && !(disabled || loading) && pressedSurface(variant, resolvedTone, resolvedTheme),
        style,
      ]}
    >
      {/* A busy button keeps its size: the content only fades, the spinner sits on top. */}
      {icon && (
        <BusyFade busy={loading}>
          <Icon
            name={icon}
            size={iconSize}
            weight={iconWeight}
            color={
              !disabled && !loading && !isPrimary && resolvedTone === 'success'
                ? resolvedTheme.success
                : textColor
            }
          />
        </BusyFade>
      )}
      {label && (
        <BusyFade busy={loading} style={styles.labelBox}>
          <Text style={[styles.label, { color: textColor }, labelStyle]}>{label}</Text>
        </BusyFade>
      )}
      {loading && (
        <View pointerEvents="none" style={styles.spinner}>
          <ActivityIndicator color={textColor} />
        </View>
      )}
    </Pressable>
  );
}

function BusyFade({
  busy,
  style,
  children,
}: {
  busy: boolean;
  style?: ViewStyle;
  children: React.ReactNode;
}) {
  const reducedMotion = useForgeReducedMotion();
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: busy ? 0 : 1,
          transitionProperty: 'opacity',
          transitionDuration: reducedMotion ? 0 : forgeMotion.feedback,
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 44,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: scaleUI(7),
    paddingHorizontal: scaleUI(14),
    // A label on two lines grows the button instead of filling it edge to edge.
    paddingVertical: scaleUI(8),
    borderRadius: radii.control,
  },
  primary: { minWidth: scaleUI(92) },
  outline: { borderWidth: 2 },
  ghost: { borderWidth: 0 },
  // Light-only raised-control shadow (dark sets cardShadowOpacity 0, so this stays
  // flat there). Matches ForgeCard so borderless buttons separate like nested cards.
  tonalShadow: { ...shadows.tonalControl },
  labelBox: { flexShrink: 1, minWidth: 0 },
  label: { ...typeScale.controlLabel, textAlign: 'center' },
  spinner: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 1 },
});

function foregroundFor(
  tone: NonNullable<ButtonProps['tone']>,
  primary: boolean,
  theme: ForgeTheme,
): string {
  if (primary && tone === 'neutral') return theme.onActionPrimary;
  if (primary && tone === 'success') return theme.onSuccess;
  // A solid destructive (primary) button takes contrasting text; the tinted
  // variants keep the bright-red label on their soft fill.
  if (primary && tone === 'destructive') return theme.onActionPrimary;
  if (tone === 'destructive') return theme.textDestructive;
  if (tone === 'success') return theme.textPrimary;
  return theme.textPrimary;
}

function buttonSurface(
  variant: NonNullable<ButtonProps['variant']>,
  tone: NonNullable<ButtonProps['tone']>,
  theme: ForgeTheme,
  controlFill: string,
): ViewStyle {
  if (variant === 'ghost') return { backgroundColor: 'transparent', borderColor: 'transparent' };
  if (variant === 'primary') {
    if (tone === 'neutral')
      return { backgroundColor: theme.actionPrimary, borderColor: theme.actionPrimary };
    if (tone === 'success') return { backgroundColor: theme.success, borderColor: theme.success };
    if (tone === 'destructive')
      return { backgroundColor: theme.textDestructive, borderColor: theme.textDestructive };
    return { backgroundColor: theme.surfaceElevated, borderColor: theme.surfaceElevated };
  }
  // `outline` keeps its 2px semantic ring in BOTH themes (same colours): soft fill +
  // a toned border (red destructive / green success / neutral `border`). So a button
  // outlined in Dark is outlined in Light too.
  if (variant === 'outline') {
    return {
      backgroundColor:
        tone === 'destructive'
          ? theme.destructiveSurface
          : tone === 'success'
            ? theme.successSurface
            : controlFill,
      borderColor:
        tone === 'destructive'
          ? theme.textDestructive
          : tone === 'success'
            ? theme.success
            : theme.border,
    };
  }
  const backgroundColor =
    tone === 'destructive'
      ? theme.destructiveSurface
      : tone === 'success'
        ? theme.successSurface
        : controlFill;
  return { backgroundColor, borderColor: backgroundColor };
}

function pressedSurface(
  variant: NonNullable<ButtonProps['variant']>,
  tone: NonNullable<ButtonProps['tone']>,
  theme: ForgeTheme,
): ViewStyle {
  // The solid destructive button darkens by dimming; the tinted ones deepen.
  if (variant === 'primary' && tone === 'destructive') return { opacity: 0.82 };
  if (tone === 'destructive') return { backgroundColor: theme.destructiveSurfacePressed };
  if (tone === 'success' && variant === 'outline')
    return { backgroundColor: theme.successSurfacePressed };
  if (variant === 'ghost') return { backgroundColor: theme.pressed };
  return { opacity: 0.76 };
}
