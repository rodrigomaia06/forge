import React, { type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { ForgeText as Text } from './ui/ForgeText';
import { useForgeTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../theme/useThemedStyles';
import { typeScale } from '../theme/tokens';
import { scaleUI } from '../theme/scale';
import type { ForgeTheme } from '../types';

/**
 * Shared empty-state scaffold: a small on-brand line illustration over a title,
 * optional subtitle, and an optional action. Used across Plans, History, and the
 * Dashboard so every empty screen reads the same.
 */
export function EmptyState({
  illustration,
  title,
  subtitle,
  action,
  testID,
  illustrationTestID,
  rootTab = false,
  style,
}: {
  illustration: ReactNode;
  title: string;
  subtitle?: string;
  action?: ReactNode;
  testID?: string;
  illustrationTestID?: string;
  rootTab?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.container, rootTab && styles.rootTab, style]} testID={testID}>
      <View style={styles.art} testID={illustrationTestID}>{illustration}</View>
      <Text testID={testID ? `${testID}-title` : undefined} style={styles.title}>{title}</Text>
      {subtitle ? <Text style={[styles.subtitle, rootTab && styles.rootSubtitle]}>{subtitle}</Text> : null}
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

type ArtColors = { line: string; fill: string; accent: string; onAccent: string };

function useArtColors(): ArtColors {
  const theme = useForgeTheme();
  return {
    line: theme.slate,
    fill: theme.surfaceMuted,
    accent: theme.ink,
    onAccent: theme.onActionPrimary,
  };
}

/** Stacked routine cards with a checklist — "build a routine/plan". */
export function PlansArt() {
  const { line, fill, accent } = useArtColors();
  return (
    <Svg width={150} height={112} viewBox="0 0 150 112" fill="none">
      <Rect x={42} y={12} width={84} height={66} rx={12} stroke={line} strokeWidth={2} opacity={0.45} />
      <Rect x={20} y={26} width={96} height={74} rx={14} fill={fill} stroke={line} strokeWidth={2} />
      <Circle cx={40} cy={49} r={5} fill={accent} />
      <Line x1={54} y1={49} x2={98} y2={49} stroke={line} strokeWidth={2} strokeLinecap="round" />
      <Circle cx={40} cy={66} r={5} stroke={line} strokeWidth={2} />
      <Line x1={54} y1={66} x2={98} y2={66} stroke={line} strokeWidth={2} strokeLinecap="round" />
      <Circle cx={40} cy={83} r={5} stroke={line} strokeWidth={2} />
      <Line x1={54} y1={83} x2={86} y2={83} stroke={line} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

/** An upward progress line — training history trending up. */
export function HistoryArt() {
  const { line, fill, accent } = useArtColors();
  return (
    <Svg width={150} height={112} viewBox="0 0 150 112" fill="none">
      <Path d="M34 24 L34 88 L120 88" stroke={line} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M46 76 L68 62 L90 68 L112 40" stroke={line} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={46} cy={76} r={4} fill={fill} stroke={line} strokeWidth={2} />
      <Circle cx={68} cy={62} r={4} fill={fill} stroke={line} strokeWidth={2} />
      <Circle cx={90} cy={68} r={4} fill={fill} stroke={line} strokeWidth={2} />
      <Circle cx={112} cy={40} r={6} fill={accent} />
    </Svg>
  );
}

/** A widget grid with one active tile — "build your dashboard". */
export function DashboardArt() {
  const { line, fill, accent, onAccent } = useArtColors();
  return (
    <Svg width={150} height={112} viewBox="0 0 150 112" fill="none">
      <Rect x={29} y={20} width={44} height={34} rx={9} fill={accent} stroke={accent} strokeWidth={2} />
      <Path d="M37 45 L45 37 L51 41 L61 31" stroke={onAccent} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Rect x={81} y={20} width={44} height={34} rx={9} fill={fill} stroke={line} strokeWidth={2} />
      <Rect x={29} y={62} width={44} height={34} rx={9} fill={fill} stroke={line} strokeWidth={2} />
      <Rect x={81} y={62} width={44} height={34} rx={9} fill={fill} stroke={line} strokeWidth={2} />
    </Svg>
  );
}

/** A measuring tape curling over a value tile — "track a measurement". */
export function MeasurementsArt() {
  const { line, fill, accent } = useArtColors();
  return (
    <Svg width={150} height={112} viewBox="0 0 150 112" fill="none">
      <Rect x={26} y={26} width={98} height={60} rx={14} fill={fill} stroke={line} strokeWidth={2} />
      <Line x1={44} y1={26} x2={44} y2={40} stroke={line} strokeWidth={2} strokeLinecap="round" />
      <Line x1={62} y1={26} x2={62} y2={34} stroke={line} strokeWidth={2} strokeLinecap="round" />
      <Line x1={80} y1={26} x2={80} y2={40} stroke={line} strokeWidth={2} strokeLinecap="round" />
      <Line x1={98} y1={26} x2={98} y2={34} stroke={line} strokeWidth={2} strokeLinecap="round" />
      <Line x1={44} y1={66} x2={84} y2={66} stroke={line} strokeWidth={2} strokeLinecap="round" />
      <Circle cx={104} cy={66} r={6} fill={accent} />
    </Svg>
  );
}

/** A barbell — "a workout with no exercises yet". */
export function WorkoutArt() {
  const { line, fill, accent } = useArtColors();
  return (
    <Svg width={150} height={112} viewBox="0 0 150 112" fill="none">
      <Line x1={42} y1={56} x2={108} y2={56} stroke={line} strokeWidth={2} strokeLinecap="round" />
      <Rect x={26} y={34} width={14} height={44} rx={5} fill={fill} stroke={line} strokeWidth={2} />
      <Rect x={110} y={34} width={14} height={44} rx={5} fill={fill} stroke={line} strokeWidth={2} />
      <Rect x={14} y={42} width={10} height={28} rx={4} fill={accent} stroke={accent} strokeWidth={2} />
      <Rect x={126} y={42} width={10} height={28} rx={4} fill={accent} stroke={accent} strokeWidth={2} />
    </Svg>
  );
}

const createStyles = (theme: ForgeTheme) =>
  StyleSheet.create({
    container: { alignItems: 'center', paddingHorizontal: 28, gap: 8 },
    rootTab: { marginTop: scaleUI(48) },
    art: { marginBottom: 10 },
    title: { ...typeScale.sectionTitle, color: theme.ink, textAlign: 'center' },
    subtitle: { ...typeScale.body, color: theme.slate, textAlign: 'center', maxWidth: 300 },
    rootSubtitle: { minHeight: typeScale.body.lineHeight * 2 },
    action: { marginTop: 10, width: scaleUI(220), maxWidth: '100%' },
  });
