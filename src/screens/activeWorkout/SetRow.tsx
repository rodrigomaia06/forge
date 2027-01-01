import { inputText, localNumbers } from '../../utils/numberFormat';
import { previousText, useSetRowLayout, type SetRowLayout } from './useSetRowLayout';
import { ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { ForgeNumericRangeInput, ForgeText as Text, ForgeTextInput as TextInput } from '../../components/ui';
import { useSettings } from '../../state/SettingsContext';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { restTimerColors, typeScale } from '../../theme/tokens';
import { scaleUI } from '../../theme/scale';
import { forgeMotion, forgeMotionDuration, useForgeReducedMotion } from '../../theme/motion';
import { errorHaptic } from './activeWorkoutFeedback';
import { CompletionCheck, completionCheckFeedback, SplitCompletionCheck } from './CompletionCheck';
import type { SetRowProps } from './activeWorkoutTypes';
import {
  canonicalMeasurementText, displayMeasurementText, previousMeasurementSummary,
  missingTrackingFields,
  formatDuration,
  parseDuration,
  measurementText, measurementUnit, trackingFieldLabel, trackingFields, updateMeasurement,
} from '../../domain/exercises/tracking';
import { SetNumberBadge, useSetNumberBadgeLayout } from './SetNumberBadge';
import { formatRangeEntry, rangeEntryText, rangeEntryValues, recordedIntervalText, withoutRecordedInterval } from '../../domain/workouts/rangeEntry';
import { useT } from '../../state/LanguageContext';

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

export function SetRow({
  set,
  index,
  onChange,
  onToggle,
  unilateral = false,
  leadSide = 'left',
  onSetSides,
  onDelete,
  onOpenDetails,
  onInputTouchStart,
  onInputTouchMove,
  onInputTouchEnd,
  onInputFocus,
  showCompletion = true,
  showPrevious = true,
  trackingType = 'weight-reps',
  shortDistance = false,
  setTargetMode = 'next-session',
  layout,
  warn,
}: SetRowProps) {
  const theme = useForgeTheme();
  const t = useT();
  const { preferences: { units } } = useSettings();
  const styles = useThemedStyles(createStyles);
  const weightInvalidProgress = useRef(new Animated.Value(0)).current;
  const repsInvalidProgress = useRef(new Animated.Value(0)).current;
  const reducedMotion = useForgeReducedMotion();
  const invalidTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setRowRef = useRef<View>(null);
  const [routineRangeDrafts, setRoutineRangeDrafts] = useState<Partial<Record<import('../../types').SetMeasurementKind, string>>>({});
  const [focusedInputs, setFocusedInputs] = useState<Partial<Record<import('../../types').SetMeasurementKind, boolean>>>({});
  const { stacked } = layout;
  const previous = previousMeasurementSummary(set, units, shortDistance) || '—';
  const badgeLayout = useSetNumberBadgeLayout();

  useEffect(
    () => () => {
      if (invalidTimerRef.current) clearTimeout(invalidTimerRef.current);
      weightInvalidProgress.stopAnimation();
      repsInvalidProgress.stopAnimation();
    },
    [repsInvalidProgress, weightInvalidProgress],
  );

  useEffect(() => {
    setRoutineRangeDrafts({});
  }, [set.id]);

  const animateInvalidField = (field: 'weight' | 'reps', value: number, duration: number = forgeMotion.feedback): void => {
    Animated.timing(field === 'weight' ? weightInvalidProgress : repsInvalidProgress, {
      toValue: value,
      duration: forgeMotionDuration(reducedMotion, duration),
      useNativeDriver: false,
    }).start();
  };

  const updateField = (field: 'weight' | 'reps', value: string): void => {
    animateInvalidField(field, 0, forgeMotion.transition);
    onChange({ [field]: value });
  };

  const validateForCompletion = (): boolean => {
    const missing = missingTrackingFields(trackingType, set);
    const missingWeight =
      missing.some((kind) => kind !== 'reps') ||
      (routineRangeDrafts.duration !== undefined && !Number.isFinite(parseDuration(routineRangeDrafts.duration)));
    const missingReps = missing.includes('reps');
    if (missingWeight || missingReps) {
      animateInvalidField('weight', missingWeight ? 1 : 0);
      animateInvalidField('reps', missingReps ? 1 : 0);
      if (invalidTimerRef.current) clearTimeout(invalidTimerRef.current);
      invalidTimerRef.current = setTimeout(() => {
        animateInvalidField('weight', 0, forgeMotion.transition);
        animateInvalidField('reps', 0, forgeMotion.transition);
        invalidTimerRef.current = null;
      }, 1200);
      errorHaptic();
      return false;
    }
    return true;
  };

  const handleToggle = (): void => {
    if (!set.completed && !validateForCompletion()) return;
    onToggle();
  };

  // One tap advances the unilateral completion: none -> left -> both -> none.
  // Validation runs only while adding a side, mirroring the full-set rule.
  const handleUnilateralAdvance = (): void => {
    const sides = set.sideCompletion ?? { left: false, right: false };
    const both = sides.left && sides.right;
    const anyDone = sides.left || sides.right;
    // none -> lead side -> both -> none, so the favoured side is completed first.
    const next = both
      ? { left: false, right: false }
      : anyDone
        ? { left: true, right: true }
        : leadSide === 'right'
          ? { left: false, right: true }
          : { left: true, right: false };
    const adding = (next.left && !sides.left) || (next.right && !sides.right);
    if (adding && !validateForCompletion()) return;
    onSetSides?.(next);
  };
  const sidesDone = (set.sideCompletion?.left ? 1 : 0) + (set.sideCompletion?.right ? 1 : 0);
  // The lead side is completed first, so the pending side is the lead one until a side is done.
  const nextSideIsRight = (leadSide === 'right') === (sidesDone === 0);
  const unilateralLabel =
    sidesDone >= 2
      ? t('live.setCompleted', { set: index + 1 })
      : t(nextSideIsRight ? 'live.completeRightSide' : 'live.completeLeftSide', { set: index + 1 });

  const fieldLabelFor = (kind: import('../../types').SetMeasurementKind, interval: string): string => {
    const params = { field: trackingFieldLabel(trackingType, kind, units, shortDistance), set: index + 1 };
    return interval ? t('live.fieldForSetWithInterval', { ...params, interval }) : t('live.fieldForSet', params);
  };

  const invalidStyle = (progress: Animated.Value) => ({
    borderColor: progress.interpolate({
      inputRange: [0, 1],
      outputRange: [theme.divider, theme.textDestructive],
    }),
    borderWidth: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 2] }),
    borderRadius: progress.interpolate({ inputRange: [0, 1], outputRange: [scaleUI(9), scaleUI(8)] }),
  });
  const reportInputFocus = (): void => {
    onInputFocus?.((onMeasured) => {
      setRowRef.current?.measureInWindow((_x, y, _width, height) => onMeasured({ y, height }));
    });
  };

  return (
    <View
      ref={setRowRef}
      testID={`set-row-${index + 1}`}
      style={[
        styles.setRow,
        stacked && styles.stackedRow,
        set.completed && styles.setCompleted,
      ]}
    >
      {onOpenDetails ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('live.openSetDetails', { set: index + 1 })}
          accessibilityHint={t(setTargetMode === 'routine' ? 'live.routineSetHint' : 'live.setHint')}
          accessibilityActions={[{ name: 'delete', label: t('live.deleteSetAction') }]}
          onPress={onOpenDetails}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === 'delete') onDelete?.();
          }}
          style={[styles.setNumberWrap, { minHeight: Math.max(44, badgeLayout.height + 4) }]}
          pressFeedbackStyle={badgeLayout.feedback}
        >
          <SetNumberBadge set={set} index={index} testID={`live-set-number-chip-${index + 1}`} />
        </Pressable>
      ) : (
        <View style={[styles.setNumberWrap, { minHeight: Math.max(44, badgeLayout.height + 4) }]}>
          <SetNumberBadge set={set} index={index} />
        </View>
      )}
      {showPrevious ? (
        <View style={[styles.previousColumn, stacked && styles.stackedPrevious]}>
          <Text style={[styles.previous, stacked && styles.stackedPreviousText]}>
          {previousText(stacked ? t('live.previousValue', { value: previous }) : previous)}
          </Text>
        </View>
      ) : null}
      {trackingFields[trackingType].map((kind, column) => {
        const allowsRange = setTargetMode === 'routine' && (kind === 'reps' || kind === 'duration' || kind === 'distance');
        const planned = plannedIntervalText(set, kind, units, shortDistance) || (allowsRange ? recordedIntervalText(set, kind, units, shortDistance) : '');
        // The exact text is the editable value; the placeholder and accessibility label are read-only, so they round.
        const plannedShown = plannedIntervalText(set, kind, units, shortDistance, true) || (allowsRange ? recordedIntervalText(set, kind, units, shortDistance, true) : '');
        const storedValue = allowsRange ? planned : storedFieldText(set, kind, units, shortDistance);
        const draftValue = routineRangeDrafts[kind];
        const value = draftValue !== undefined ? draftValue : storedValue;
        // Every set field keeps its normal neutral box. A live empty field is
        // guidance rather than a recorded value, so only its text hierarchy
        // changes; completion remains exclusively with the check control.
        const quietValue = setTargetMode !== 'routine' && !value.trim();
        const inputFocused = focusedInputs[kind] === true;
        const warned = warn?.includes(kind) === true;
        const inputTextColor = warned ? theme.textWarning : quietValue ? theme.textSecondary : theme.ink;
        const writeMeasurement = (text: string): void => {
          if (allowsRange) {
            const draft = rangeEntryText(text, kind);
            setRoutineRangeDrafts((current) => ({ ...current, [kind]: draft }));
            onChange({
              plannedTargets: updateRoutineRangeTargets(set.plannedTargets, set.id, kind, draft, units, shortDistance),
              ...withoutRecordedInterval(set, kind),
            });
            return;
          }
          if (kind === 'duration') {
            text = text.replace(/[,.]/g, ':').replace(/[^0-9:]/g, '');
          }
          setRoutineRangeDrafts((current) => ({ ...current, [kind]: text }));
          const canonical = canonicalMeasurementText(text, kind, units, shortDistance);
          onChange({
            // Legacy rows still read weight/reps when their structured entry
            // is absent. Use the incoming text—not the previous rendered
            // value—so deleting the final digit persists an actual empty
            // legacy field instead of resurrecting that digit on rerender.
            ...(kind === 'reps'
              ? { reps: canonical }
              : kind === 'weight' || kind === 'addedWeight'
                ? { weight: canonical }
                : {}),
            measurements: updateMeasurement(set, kind, canonical),
          });
        };
        return (
          <View key={kind} style={stacked ? styles.stackedField : undefined}>
            {stacked ? <Text style={styles.fieldLabel}>{trackingFieldLabel(trackingType, kind, units, shortDistance)}</Text> : null}
            {allowsRange ? (
              <ForgeNumericRangeInput
                lockCursorToEnd
                accessibilityLabel={fieldLabelFor(kind, localNumbers(plannedShown))}
                value={inputText(value)}
                onChangeText={writeMeasurement}
                onTouchStart={onInputTouchStart}
                onTouchMove={onInputTouchMove}
                onTouchEnd={onInputTouchEnd}
                onFocus={() => {
                  setFocusedInputs((current) => ({ ...current, [kind]: true }));
                  reportInputFocus();
                }}
                onBlur={() => {
                  setFocusedInputs((current) => ({ ...current, [kind]: false }));
                  setRoutineRangeDrafts((current) => {
                    const next = { ...current };
                    delete next[kind];
                    return next;
                  });
                }}
                placeholder={inputText(plannedShown) || '—'}
                placeholderTextColor={theme.textDisabled}
                textAlign="center"
                textColor={inputTextColor}
                fontSize={typeScale.body.fontSize}
                style={[
                  styles.input,
                  styles.inputColumn,
                  { width: layout.widths[column] },
                  stacked && styles.stackedInput,
                  styles.inputFilled,
                  inputFocused && styles.inputFocused,
                  { color: inputTextColor },
                ]}
              />
            ) : (
              <AnimatedTextInput
              accessibilityLabel={fieldLabelFor(kind, localNumbers(plannedShown))}
              accessibilityHint={warned ? t('live.toCheck') : undefined}
              value={inputText(value)}
              lockCursorToEnd
              onChangeText={writeMeasurement}
              onTouchStart={onInputTouchStart}
              onTouchMove={onInputTouchMove}
              onTouchEnd={onInputTouchEnd}
              onFocus={() => {
                  setFocusedInputs((current) => ({ ...current, [kind]: true }));
                  reportInputFocus();
                }}
              onBlur={() => {
                setFocusedInputs((current) => ({ ...current, [kind]: false }));
                setRoutineRangeDrafts((current) => {
                    const next = { ...current };
                    delete next[kind];
                    return next;
                  });
              }}
              inputMode="decimal"
              keyboardType="decimal-pad"
              returnKeyType="done"
              selectTextOnFocus={false}
              placeholder={inputText(plannedShown) || '—'}
              placeholderTextColor={theme.textDisabled}
              style={[
                styles.input,
                styles.inputColumn,
                { width: layout.widths[column] },
                stacked && styles.stackedInput,
                styles.inputFilled,
                inputFocused && styles.inputFocused,
                { color: inputTextColor },
                invalidStyle(kind === 'reps' ? repsInvalidProgress : weightInvalidProgress),
                warned && styles.inputWarned,
              ]}
            />
            )}
          </View>
        );
      })}
      {showCompletion ? (
        <View style={styles.check}>
          {unilateral ? (
            <SplitCompletionCheck
              testID={`set-split-check-${index + 1}`}
              done={sidesDone}
              leadSide={leadSide}
              accessibilityLabel={unilateralLabel}
              onAdvance={handleUnilateralAdvance}
            />
          ) : (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: set.completed }}
              accessibilityLabel={
                t(set.completed ? 'live.setCompleted' : 'live.completeSet', { set: index + 1 })
              }
              onPress={handleToggle}
              style={styles.checkPressable}
              pressFeedbackStyle={completionCheckFeedback(set.completed)}
            >
              <CompletionCheck selected={set.completed} />
            </Pressable>
          )}
        </View>
      ) : null}
    </View>
  );
}


/** A unilateral set is completed once both sides are. */
export function sideCompletionChanges(sides: { left: boolean; right: boolean }): import('../../types').WorkoutSetChanges {
  const both = sides.left && sides.right;
  return { sideCompletion: sides, completed: both, completedAt: both ? Date.now() : undefined };
}

function storedFieldText(set: import('../../types').WorkoutSet, kind: import('../../types').SetMeasurementKind, units: import('../../types').UnitsPreference, short: boolean): string {
  if (kind === 'duration' && measurementText(set, kind)) return formatDuration(Number(measurementText(set, kind)));
  // Prefer the raw legacy string so a decimal being typed ("9.5", "9,5")
  // is preserved as-is; formatting through the parsed number would drop a
  // trailing separator mid-entry. Fall back to the structured value only
  // when there is no legacy text (e.g. migrated, measurement-only data).
  const legacyRaw = kind === 'reps' ? set.reps : kind === 'weight' || kind === 'addedWeight' ? set.weight : '';
  return displayMeasurementText(legacyRaw || measurementText(set, kind), kind, units, short);
}

/** What a set's field shows at rest (value, else planned placeholder), to size its column. */
export function setFieldText(set: import('../../types').WorkoutSet, kind: import('../../types').SetMeasurementKind, units: import('../../types').UnitsPreference, short: boolean, setTargetMode: string): string {
  const allowsRange = setTargetMode === 'routine' && (kind === 'reps' || kind === 'duration' || kind === 'distance');
  const value = allowsRange
    ? plannedIntervalText(set, kind, units, short) || recordedIntervalText(set, kind, units, short)
    : storedFieldText(set, kind, units, short);
  return value.trim() || plannedIntervalText(set, kind, units, short, true) || '—';
}

function updateRoutineRangeTargets(
  targets: import('../../types').WorkoutSet['plannedTargets'],
  setId: string,
  kind: import('../../types').SetMeasurementKind,
  text: string,
  units: import('../../types').UnitsPreference,
  short: boolean,
): NonNullable<import('../../types').WorkoutSet['plannedTargets']> {
  const values = rangeEntryValues(text, kind, units, short);
  const retained = (targets ?? []).filter((target) => target.kind !== kind);
  if (!values.length) return retained;
  return [
    ...retained,
    {
      id: `${setId}-planned-${kind}`,
      kind,
      unit: measurementUnit[kind],
      minValue: values[0],
      maxValue: values[1] ?? values[0],
    },
  ];
}


function plannedIntervalText(set: import('../../types').WorkoutSet, kind: import('../../types').SetMeasurementKind, units: import('../../types').UnitsPreference, short: boolean, readOnly = false): string {
  const target = set.plannedTargets?.find((item) => item.kind === kind);
  if (target?.minValue === undefined) return '';
  return formatRangeEntry(kind, target.minValue, target.maxValue, units, short, readOnly);
}

const createStyles = (theme: import('../../types').ForgeTheme) => {
  const dashboardTheme = theme;
  return StyleSheet.create({
  setRow: {
    position: 'relative',
    minHeight: scaleUI(48),
    flexDirection: 'row',
    alignItems: 'center',
    gap: scaleUI(6),
  },
  stackedRow: { flexWrap: 'wrap', alignItems: 'flex-start', paddingVertical: scaleUI(8) },
  stackedField: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: scaleUI(12) },
  stackedPrevious: { flexBasis: '70%' },
  stackedPreviousText: { textAlign: 'left' },
  fieldLabel: { flex: 1, ...typeScale.body, color: theme.textSecondary },
  stackedInput: { flex: 1, minWidth: 0, width: undefined, minHeight: 44, paddingVertical: scaleUI(8) },
  setCompleted: {},
  // Keep the touch target accessible while the badge grows with text scaling.
  setNumberWrap: { position: 'relative', minWidth: 46, flexShrink: 0, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  previousColumn: { flex: 1 },
  previous: {
    color: dashboardTheme.ink,
    // Previous performance is a primary scanning value, not compact metadata,
    // so it reads a step larger than the body text elsewhere.
    ...typeScale.body,
    fontSize: scaleUI(16),
    lineHeight: scaleUI(22),
    textAlign: 'center',
  },
  inputColumn: { width: scaleUI(60) },
  firstInputWithoutPrevious: { marginLeft: 'auto' },
  input: {
    minHeight: scaleUI(36),
    borderWidth: 1,
    borderRadius: scaleUI(8),
    ...typeScale.body,
    textAlign: 'center',
    // Center the value within the cell on Android, where the default font
    // padding otherwise pushes it off-centre and inflates the row.
    textAlignVertical: 'center',
    includeFontPadding: false,
    paddingVertical: 0,
    paddingHorizontal: 3,
  },
  inputFilled: {
    backgroundColor: dashboardTheme.surfaceMuted,
    borderColor: dashboardTheme.divider,
  },
  inputFocused: {
    backgroundColor: dashboardTheme.surfaceMuted,
    borderColor: dashboardTheme.focus,
  },
  inputWarned: { borderColor: restTimerColors.warning, borderWidth: 1.5 },
  check: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  checkPressable: { width: Platform.OS === 'android' ? 48 : 44, minHeight: Platform.OS === 'android' ? 48 : 44, alignItems: 'center', justifyContent: 'center' },
  });
};
