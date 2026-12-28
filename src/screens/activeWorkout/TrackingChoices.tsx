import { scaleUI } from '../../theme/scale';
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import {
  Button,
  ForgeSingleSelectList,
  ForgeCard,
  ForgeSheetScrollView,
  ForgeText,
} from '../../components/ui';
import type { TrackingType, WorkoutExercise } from '../../types';
import {
  effectiveTracking,
  trackingChoices,
  trackingModeLabel,
  trackingFields,
} from '../../domain/exercises/tracking';
import {
  hasRecordedSets,
  losesTrackingData,
  type TrackingChangeResult,
} from '../../domain/exercises/trackingChanges';
import { spacing, typeScale } from '../../theme/tokens';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useT } from '../../state/LanguageContext';

export interface TrackingConfirmation {
  mode: TrackingType;
  busy: boolean;
  error: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function TrackingChoices({
  exercise,
  onSelect,
  onApplied,
  resolveSelection = false,
  onConfirmationChange,
}: {
  onConfirmationChange?: (confirmation: TrackingConfirmation | null) => void;
  exercise: WorkoutExercise;
  onSelect: (mode: TrackingType, confirmed?: boolean) => void | Promise<TrackingChangeResult>;
  onApplied: () => void;
  /** Live requests decide confirmation against the reducer's current block. */
  resolveSelection?: boolean;
}) {
  const theme = useForgeTheme();
  const t = useT();
  const [pending, setPending] = useState<TrackingType | null>(null);
  const [pendingExercise, setPendingExercise] = useState(exercise);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const applying = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const apply = async (mode: TrackingType, confirmed = false): Promise<void> => {
    if (applying.current) return;
    applying.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await onSelect(mode, confirmed);
      if (!mounted.current) return;
      if (
        resolveSelection &&
        (!result ||
          ((result.status === 'applied' || result.status === 'unchanged') &&
            (result.mode !== mode || result.blockId !== exercise.id)))
      ) {
        setError(t('live.trackingFailed'));
        return;
      }
      if (result?.status === 'confirmation') {
        setPendingExercise(result.exercise);
        setPending(mode);
      } else if (
        result?.status === 'missing' ||
        result?.status === 'incompatible' ||
        result?.status === 'failed'
      ) {
        setError(
          t(result.status === 'missing'
            ? 'live.trackingMissing'
            : result.status === 'incompatible'
              ? 'live.trackingIncompatible'
              : 'live.trackingFailed'),
        );
      } else if (result?.status !== 'unchanged') {
        setPending(null);
        onApplied();
      }
    } catch {
      if (mounted.current) setError(t('live.trackingFailed'));
    } finally {
      applying.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const applyRef = useRef(apply);
  applyRef.current = apply;
  useEffect(() => {
    if (!resolveSelection || !onConfirmationChange) return;
    onConfirmationChange(
      pending
        ? {
            mode: pending,
            busy,
            error,
            onConfirm: () => void applyRef.current(pending, true),
            onCancel: () => {
              if (applying.current) return;
              setPending(null);
              setError('');
            },
          }
        : null,
    );
  }, [pending, busy, error, resolveSelection, onConfirmationChange]);
  useEffect(() => () => onConfirmationChange?.(null), [onConfirmationChange]);
  const recorded = hasRecordedSets(exercise);
  const current = effectiveTracking(exercise);
  const fields = {
    weight: t('live.fieldWeight'),
    addedWeight: t('live.fieldLoad'),
    reps: t('live.fieldReps'),
    duration: t('live.fieldTime'),
    distance: t('live.fieldDistance'),
    rpe: t('live.fieldEffort'),
  };
  const listed = (items: string[]) =>
    items.length ? items.reduce((first, second) => t('live.and', { first, second })) : '';
  const cleared = pending
    ? listed(trackingFields[effectiveTracking(pendingExercise)]
        .filter((kind) => !trackingFields[pending].includes(kind))
        .map((kind) => fields[kind]))
    : '';
  const next = pending
    ? listed(trackingFields[pending]
        .filter((kind) => kind !== 'weight' && kind !== 'addedWeight')
        .map((kind) => fields[kind]))
    : '';
  return (
    <ForgeSheetScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingHorizontal: spacing.screen,
        paddingTop: scaleUI(4),
        paddingBottom: scaleUI(32),
      }}
    >
      {!pending || onConfirmationChange ? (
        <ForgeCard variant="nested" size="compact">
          <ForgeSingleSelectList
            embedded
            showSeparators={false}
            options={trackingChoices(exercise).map((value) => ({
              value,
              label: trackingModeLabel(value),
            }))}
            selectedValue={current}
            onSelect={(mode) => {
              if (applying.current) return;
              if (resolveSelection) {
                void apply(mode);
                return;
              }
              if (mode === current) return;
              if (!recorded && losesTrackingData(exercise, mode)) {
                setPendingExercise(exercise);
                setPending(mode);
                setError('');
              } else void apply(mode);
            }}
          />
        </ForgeCard>
      ) : null}
      {pending && !onConfirmationChange ? (
        <View
          accessibilityRole="alert"
          accessibilityLabel={
            resolveSelection
              ? t('live.discardAndChange', { mode: trackingModeLabel(pending) })
              : t('live.clearAndChange', { mode: trackingModeLabel(pending), cleared })
          }
          style={{ gap: scaleUI(12) }}
        >
          <Button
            label={
              resolveSelection ? t('live.discardSetsAndUse', { next }) : t('live.clearAndUse', { cleared, next })
            }
            accessibilityLabel={t('live.changeTracking')}
            accessibilityHint={
              resolveSelection
                ? t('live.discardChangeHint', { mode: trackingModeLabel(pending) })
                : t('live.clearChangeHint', { mode: trackingModeLabel(pending), cleared })
            }
            variant="outline"
            tone="destructive"
            disabled={busy}
            onPress={() => void apply(pending, true)}
          />
          <Button
            label={t('live.keepTracking')}
            variant="secondary"
            disabled={busy}
            onPress={() => {
              setPending(null);
              setError('');
            }}
          />
        </View>
      ) : null}
      {error && !(pending && onConfirmationChange) ? (
        <ForgeText
          accessibilityRole="alert"
          style={[typeScale.supporting, { color: theme.textPrimary, marginTop: scaleUI(12) }]}
        >
          {error}
        </ForgeText>
      ) : null}
    </ForgeSheetScrollView>
  );
}
