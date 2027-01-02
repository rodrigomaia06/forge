import { scaleUI } from '../../theme/scale';
import { StyleSheet } from 'react-native';
import { spacing, typeScale } from '../../theme/tokens';
import type { ForgeTheme } from '../../types';

export const createActiveWorkoutStyles = (theme: ForgeTheme) => {
  const dashboardTheme = theme;
  return StyleSheet.create({
    screen: { backgroundColor: dashboardTheme.background },
    header: {
      position: 'relative',
      zIndex: 2,
      paddingHorizontal: 16,
      paddingTop: scaleUI(12),
      paddingBottom: 12,
      borderBottomWidth: 0,
      backgroundColor: dashboardTheme.background,
    },
    headerTop: {
      position: 'relative',
      minHeight: 44,
      gap: scaleUI(12),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    joinedHeaderAction: { borderRadius: 0 },
    headerTitle: {
      maxWidth: '100%',
      color: dashboardTheme.ink,
      ...typeScale.headerTitle,
      textAlign: 'center',
    },
    elapsedPanel: {
      height: 44,
      marginTop: 10,
      overflow: 'hidden',
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: 12,
      backgroundColor: dashboardTheme.colorScheme === 'light'
        ? dashboardTheme.surface
        : dashboardTheme.surfaceElevated,
    },
    // Half the strip, and more only when a long "Elapsed" label needs it.
    elapsedInfo: {
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 'auto',
      // Just under half: the 1 pt divider comes out of both halves.
      minWidth: '49.9%',
      paddingHorizontal: 8,
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderTopLeftRadius: 12,
      borderBottomLeftRadius: 12,
    },
    timerDivider: { width: 1, height: 22, backgroundColor: dashboardTheme.divider },
    timerLabel: { color: dashboardTheme.slate, ...typeScale.caption },
    elapsedValue: {
      minWidth: 40,
      color: dashboardTheme.ink,
      ...typeScale.cardTitle,
    },
    timerReset: {
      flex: 1,
      minWidth: 0,
      height: 44,
      paddingHorizontal: 0,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderTopRightRadius: 12,
      borderBottomRightRadius: 12,
    },
    timerIndicator: {
      minHeight: 40,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    restValue: {
      minWidth: 40,
      marginLeft: 0,
      color: dashboardTheme.ink,
      ...typeScale.cardTitle,
      textAlign: 'left',
    },
    keyboardArea: { flex: 1 },
    content: { padding: 16, gap: 12 },
    listSectionHeader: { gap: spacing.section },
    liveAttributesSection: { gap: 10 },
    listSectionTitle: { color: dashboardTheme.ink, ...typeScale.sectionTitle },
    liveAttributeInput: {
      flex: 1,
      minWidth: 0,
      minHeight: 44,
      paddingHorizontal: 8,
      paddingVertical: 8,
      color: dashboardTheme.ink,
      ...typeScale.body,
      textAlign: 'right',
      textAlignVertical: 'center',
    },
    addExercise: {
      minHeight: 52,
      alignSelf: 'stretch',
      width: '100%',
      marginTop: 2,
      // Dashed add-outline in both themes (it has an outline in Dark, so Light matches).
      borderStyle: 'dashed',
      borderWidth: 2,
    },
    muted: { color: dashboardTheme.slate, ...typeScale.label, textAlign: 'center' },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
    title: { color: dashboardTheme.ink, ...typeScale.sectionTitle },
    restTimerSheet: {
      width: '100%',
      paddingTop: 12,
      paddingBottom: 20,
      gap: 8,
      // Raised-card tone (surfaceElevated in dark), matching the header timer panel.
      backgroundColor: dashboardTheme.surfaceElevated,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
    },
    restTimerSheetPicker: { minHeight: 458, paddingBottom: 48 },
    // Extra lower breathing room raises the whole active composition—handle, title, timer, and controls—together.
    restTimerSheetActive: { minHeight: 0, paddingBottom: 48, gap: 2 },
    activeRestTimer: {
      width: '100%',
      alignItems: 'stretch',
      gap: 18,
      paddingTop: 8,
      paddingHorizontal: 20,
    },
    restTimeDisplay: { alignItems: 'center', gap: 2 },
    restTimeValue: {
      color: dashboardTheme.ink,
      fontFamily: typeScale.metricLarge.fontFamily,
      fontSize: 64,
      lineHeight: 70,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
      letterSpacing: -2,
    },
    restTimeCaption: { color: dashboardTheme.slate, ...typeScale.supporting },
    restProgressTrack: {
      width: '100%',
      height: 8,
      borderRadius: 4,
      overflow: 'hidden',
    },
    restProgressFill: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 4 },
    restQuickActions: {
      width: '100%',
      flexDirection: 'row',
      gap: 12,
    },
    restQuickButton: {
      flex: 1,
      minHeight: 48,
    },
    restStopButton: { width: '100%', minHeight: 48 },
    // Compact primary pill that lives in the sheet header's trailing slot.
    restStartAction: { minWidth: 0, minHeight: 44, paddingHorizontal: 22, borderRadius: 22 },
  });
};
