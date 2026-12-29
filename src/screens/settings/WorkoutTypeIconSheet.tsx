import { ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import React from 'react';
import { View, StyleSheet } from 'react-native';
import {
  ForgeBottomSheet,
  ForgeBottomSheetHandle,
  ForgePickerDefaultAction,
  ForgeSheetHeader,
  ForgeSheetScrollView,
  Icon,
  pressedFeedback,
  selectionHaptic,
} from '../../components/ui';
import { useT } from '../../state/LanguageContext';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { spacing } from '../../theme/tokens';
import { scaleUI } from '../../theme/scale';
import type { WorkoutTypePreference } from '../../types';
import {
  defaultWorkoutTypeIcon,
  workoutTypeIconChoices,
  workoutTypeIconName,
} from '../../domain/workouts/workoutTypeMetadata';

export function WorkoutTypeIconSheet({
  type,
  onChange,
  onClose,
}: {
  type: WorkoutTypePreference;
  onChange: (changes: Partial<WorkoutTypePreference>) => void;
  onClose: () => void;
}) {
  const theme = useForgeTheme();
  const t = useT();
  return (
    <ForgeBottomSheet
      visible
      onClose={onClose}
      testID="workout-type-icon-picker"
      accessibilityLabel={t('workoutTypeEditor.closeIcon')}
    >
      {(close) => (
        <>
          <ForgeBottomSheetHandle />
          <ForgeSheetHeader
            title={t('common.icon')}
            onClose={close}
            closePosition="left"
            closeAccessibilityLabel={t('workoutTypeEditor.closeIcon')}
            trailing={
              <ForgePickerDefaultAction
                accessibilityLabel={t('workoutTypeEditor.useDefaultIcon')}
                icon={defaultWorkoutTypeIcon(type.id)}
                onPress={() => {
                  if (type.icon !== undefined) onChange({ icon: undefined });
                  close();
                }}
              />
            }
          />
          <ForgeSheetScrollView
            testID="workout-type-icon-scroll"
            contentContainerStyle={styles.body}
            showsVerticalScrollIndicator={false}
          >
            <View
              testID="workout-type-icon-grid"
              accessibilityRole="radiogroup"
              style={styles.grid}
            >
              {workoutTypeIconChoices.map(({ value }) => {
                const selected = type.icon === value;
                return (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    accessibilityLabel={workoutTypeIconName(t, value)}
                    accessibilityState={{ checked: selected }}
                    aria-checked={selected}
                    onPress={() => {
                      if (!selected) {
                        selectionHaptic();
                        onChange({ icon: value });
                      }
                      close();
                    }}
                    style={({ pressed }) => [
                      styles.choice,
                      { backgroundColor: theme.surfaceElevated },
                      selected && { borderWidth: 2, borderColor: theme.selectionIndicator },
                      pressed && pressedFeedback,
                    ]}
                  >
                    <Icon name={value} size={24} color={theme.textPrimary} />
                  </Pressable>
                );
              })}
              {/* Keep a short last row left-aligned while full rows spread across the sheet. */}
              {Array.from({ length: 12 }, (_, index) => <View key={`filler-${index}`} style={styles.filler} />)}
            </View>
          </ForgeSheetScrollView>
        </>
      )}
    </ForgeBottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.screen, paddingBottom: scaleUI(32), gap: scaleUI(16) },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: scaleUI(12) },
  filler: { width: 44 },
  choice: {
    marginBottom: scaleUI(12),
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
