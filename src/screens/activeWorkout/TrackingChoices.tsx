import { scaleUI } from '../../theme/scale';
import React, { useEffect, useRef, useState } from 'react';
import {
  ForgeSingleSelectList,
  ForgeCard,
  ForgeSheetScrollView,
  ForgeText,
} from '../../components/ui';
import type { TrackingType, WorkoutExercise } from '../../types';
import { effectiveTracking, trackingChoices, trackingModeLabel } from '../../domain/exercises/tracking';
import type { TrackingChangeResult } from '../../domain/exercises/trackingChanges';
import { spacing, typeScale } from '../../theme/tokens';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useT } from '../../state/LanguageContext';

/** A mode applies at once; `onSelect`'s owner offers Undo when that cleared sets. */
export function TrackingChoices({
  exercise,
  onSelect,
  onApplied,
}: {
  exercise: WorkoutExercise;
  onSelect: (mode: TrackingType) => Promise<TrackingChangeResult>;
  onApplied: () => void;
}) {
  const theme = useForgeTheme();
  const t = useT();
  const [error, setError] = useState('');
  const applying = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const apply = async (mode: TrackingType): Promise<void> => {
    if (applying.current) return;
    applying.current = true;
    setError('');
    try {
      const result = await onSelect(mode);
      if (!mounted.current) return;
      if (result.status === 'missing') setError(t('live.trackingMissing'));
      else if (result.status === 'incompatible') setError(t('live.trackingIncompatible'));
      else if (
        !('mode' in result) ||
        result.mode !== mode ||
        result.blockId !== exercise.id
      )
        setError(t('live.trackingFailed'));
      else if (result.status === 'applied') onApplied();
    } catch {
      if (mounted.current) setError(t('live.trackingFailed'));
    } finally {
      applying.current = false;
    }
  };
  return (
    <ForgeSheetScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingHorizontal: spacing.screen,
        paddingTop: scaleUI(4),
        paddingBottom: scaleUI(32),
      }}
    >
      <ForgeCard variant="nested" size="compact">
        <ForgeSingleSelectList
          embedded
          showSeparators={false}
          options={trackingChoices(exercise).map((value) => ({
            value,
            label: trackingModeLabel(value),
          }))}
          selectedValue={effectiveTracking(exercise)}
          onSelect={(mode) => void apply(mode)}
        />
      </ForgeCard>
      {error ? (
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
