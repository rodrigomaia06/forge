import { localNumbers } from '../../utils/numberFormat';
import { useSettings } from '../../state/SettingsContext';
import { previousText, useSetRowLayout, type SetRowLayout } from './useSetRowLayout';
import { ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { ForgeText as Text } from '../../components/ui';
import { formatRangeEntry } from '../../domain/workouts/rangeEntry';
import {
  measurementDisplay,
  previousMeasurementSummary,
  measurementText,
  trackingFieldLabel,
  trackingFields,
} from '../../domain/exercises/tracking';
import { SetNumberBadge, useSetNumberBadgeLayout } from './SetNumberBadge';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { typeScale } from '../../theme/tokens';
import { scaleUI } from '../../theme/scale';
import type { SetMeasurementKind, TrackingType, WorkoutSet } from '../../types';
import { CompletionCheck } from './CompletionCheck';
import { selectionHaptic } from './activeWorkoutFeedback';
import { useT } from '../../state/LanguageContext';

/** Read-only recorded-set row shared by workout details and Previous sessions. */
export function HistorySetRow({
  set,
  index,
  trackingType,
  shortDistance = false,
  compact = false,
  isLast = false,
  showPrevious = false,
  showCompletion = !compact,
  onOpenDetails,
  layout,
}: {
  set: WorkoutSet;
  index: number;
  trackingType: TrackingType;
  /** Show distance in metres (yards for imperial) instead of km (mi). */
  shortDistance?: boolean;
  compact?: boolean;
  isLast?: boolean;
  /** Workout detail tables share the live-workout Previous column. */
  showPrevious?: boolean;
  /** Recorded workouts show a completion tick; routines have no completion. */
  showCompletion?: boolean;
  onOpenDetails: () => void;
  /** Given by a table with a header, so both share one layout. */
  layout?: SetRowLayout;
}) {
  const theme = useForgeTheme();
  const t = useT();
  const { preferences: { units } } = useSettings();
  const styles = useThemedStyles(createStyles);
  const own = useSetRowLayout(
    trackingFields[trackingType].map((kind) => ({ header: '', values: [recordedFieldText(set, kind, units, shortDistance)], baseWidth: 60 })),
    showPrevious ? [previousMeasurementSummary(set, units, shortDistance) || '—'] : undefined,
    showCompletion,
  );
  const { stacked, widths } = layout ?? own;
  const previous = previousMeasurementSummary(set, units, shortDistance);
  const badgeLayout = useSetNumberBadgeLayout();
  return (
    <View
      testID={`workout-details-set-${set.id}`}
      onLayout={layout ? undefined : own.onLayout}
      style={[
        styles.fullRow,
        stacked && styles.stackedRow,
        compact && styles.insetRow,
        !isLast && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: theme.divider,
        },
      ]}
    >
      {layout ? null : own.probe}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('live.openSetDetails', { set: index + 1 })}
        onPress={() => {
          selectionHaptic();
          onOpenDetails();
        }}
        pressFeedbackStyle={badgeLayout.feedback}
        style={[styles.numberButton, { minHeight: Math.max(44, badgeLayout.height + 4) }]}
      >
        <SetNumberBadge set={set} index={index} testID={`history-set-number-chip-${index + 1}`} />
      </Pressable>
      {showPrevious ? (
        <View style={[styles.previousColumn, stacked && styles.stackedPrevious]}>
          <Text
            accessibilityLabel={previous ? undefined : t('live.previousValue', { value: t('share.notRecorded') })}
            style={[styles.previous, stacked && styles.stackedPreviousText]}
          >
            {previousText(stacked ? t('live.previousValue', { value: previous || '—' }) : previous || '—')}
          </Text>
        </View>
      ) : null}
      {trackingFields[trackingType].map((kind, column) => (
        <View
          key={kind}
          accessibilityLabel={trackingFieldLabel(trackingType, kind, units, shortDistance)}
          style={[
            styles.value,
            showPrevious ? { width: widths[column] } : styles.flexibleValue,
            stacked && styles.stackedField,
            { borderColor: theme.divider, backgroundColor: theme.surfaceMuted },
            compact && { borderWidth: 0, backgroundColor: 'transparent' },
          ]}
        >
          {stacked ? <Text style={styles.valueText}>{trackingFieldLabel(trackingType, kind, units, shortDistance)}</Text> : null}
          <Text style={styles.valueText}>
            {recordedFieldText(set, kind, units, shortDistance)}
          </Text>
        </View>
      ))}
      {showCompletion ? (
        <View style={styles.check}>
          <CompletionCheck
            selected={set.completed}
            testID={`workout-details-set-completion-${set.id}`}
          />
        </View>
      ) : null}
    </View>
  );
}

// A recorded value wins; otherwise show the set's planned target (routines
// have targets, not recordings) and fall back to a clean dash rather than a
// wrapping "Not recorded" inside the narrow value box.
export function recordedFieldText(set: WorkoutSet, kind: SetMeasurementKind, units: import('../../types').UnitsPreference, shortDistance: boolean): string {
  const recorded = measurementDisplay(set, kind, units, shortDistance, true);
  if (recorded) return localNumbers(recorded);
  const target =
    set.plannedTargets?.find((item) => item.kind === kind) ??
    set.targets?.find((item) => item.kind === kind);
  const lower = target?.minValue ?? target?.maxValue;
  return !target || lower === undefined
    ? '—'
    : localNumbers(formatRangeEntry(target.kind, lower, target.maxValue, units, shortDistance, true)) || '—';
}

const createStyles = (theme: import('../../types').ForgeTheme) =>
  StyleSheet.create({
    stackedRow: { flexWrap: 'wrap' },
    stackedPrevious: { flexBasis: '70%' },
    stackedPreviousText: { textAlign: 'left' },
    stackedField: { flexBasis: '100%', width: '100%', flexDirection: 'row', justifyContent: 'space-between', padding: scaleUI(8) },
    fullRow: {
      minHeight: Math.max(44, scaleUI(48)),
      paddingVertical: scaleUI(4),
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    numberButton: { minWidth: 46, flexShrink: 0, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    value: {
      width: 60,
      minHeight: scaleUI(36),
      borderWidth: 1,
      borderRadius: scaleUI(8),
      alignItems: 'center',
      justifyContent: 'center',
    },
    valueText: { flexShrink: 1, minWidth: 0, color: theme.ink, ...typeScale.body },
    previousColumn: { flex: 1 },
    previous: { color: theme.ink, ...typeScale.body, textAlign: 'center' },
    check: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    // Compact history cards drop the row's vertical padding; the 44 pt set
    // chip still sets the floor, so the tap target is unchanged.
    insetRow: { paddingHorizontal: scaleUI(12), paddingVertical: 0, minHeight: 44 },
    flexibleValue: { flex: 1, minWidth: 0 },
  });
