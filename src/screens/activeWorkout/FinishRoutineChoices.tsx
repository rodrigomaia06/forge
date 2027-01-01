/** What finishing does with the routine: equal tiles, a line explaining the chosen one and a new routine's name. */
import React from 'react';
import { View } from 'react-native';

import {
  ForgeCard,
  ForgeText as Text,
  ForgeTextInput,
  Icon,
} from '../../components/ui';
import { ForgePressable } from '../../components/ui/ForgePressable';
import { useT } from '../../state/LanguageContext';
import { scaleUI } from '../../theme/scale';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { radii, typeScale } from '../../theme/tokens';
import type { IconName } from '../../types';
import { selectionHaptic } from './activeWorkoutFeedback';

export function FinishRoutineChoices({
  changed,
  hasSource,
  choice,
  onChoose,
  name,
  onNameChange,
  destination,
}: {
  changed: boolean;
  hasSource: boolean;
  choice: string;
  onChoose: (choice: string) => void;
  name: string;
  onNameChange: (name: string) => void;
  /** Plan that receives a new routine; standalone routines when absent. */
  destination?: string;
}) {
  const theme = useForgeTheme();
  const t = useT();
  const title = { ...typeScale.cardTitle, color: theme.textPrimary };
  const original = changed && hasSource;
  const choices: { value: string; label: string; icon: IconName; description: string }[] = [
    {
      value: 'keep',
      label: original ? t('live.keepOriginalRoutine') : t(changed ? 'live.saveWorkoutOnly' : 'live.historyOnly'),
      icon: original ? 'bookmark' : 'history',
      description: t(original ? 'live.leaveTemplate' : 'live.saveToHistory'),
    },
    ...(original
      ? [{
          value: 'update',
          label: t('live.updateRoutine'),
          icon: 'refresh' as const,
          description: t('live.updateRoutineDescription'),
        }]
      : []),
    {
      value: 'new',
      label: t(changed ? 'live.saveAsNewRoutine' : 'live.saveAsRoutine'),
      icon: 'copy-plus',
      description: t(changed ? 'live.newRoutineCopy' : 'live.newRoutineFresh'),
    },
  ];
  return (
    <View testID="finish-routine-choices" style={{ gap: scaleUI(8) }}>
      <Text style={title}>{changed ? t('live.routineChanges') : t('live.saveWorkout')}</Text>
      {changed && !hasSource ? (
        <Text style={{ ...typeScale.supporting, color: theme.textSecondary }}>
          {t('live.routineDeleted')}
        </Text>
      ) : null}
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: scaleUI(10) }}>
        {choices.map((option) => {
          const checked = option.value === choice;
          const color = checked ? theme.onActionPrimary : theme.textPrimary;
          return (
            <ForgePressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              aria-checked={checked}
              accessibilityLabel={option.label}
              accessibilityHint={option.description}
              onPress={() => {
                selectionHaptic();
                onChoose(option.value);
              }}
              style={{
                flex: 1,
                minWidth: 0,
                minHeight: scaleUI(88),
                padding: scaleUI(12),
                gap: scaleUI(12),
                justifyContent: 'space-between',
                borderRadius: radii.control,
                backgroundColor: checked ? theme.actionPrimary : theme.surfaceElevated,
              }}
            >
              <Icon name={option.icon} size={20} color={color} />
              <Text style={{ ...typeScale.label, color }}>{option.label}</Text>
            </ForgePressable>
          );
        })}
      </View>
      {/* Keeps its line before anything is chosen, so choosing does not move the sheet. */}
      <Text style={{ ...typeScale.supporting, color: theme.textSecondary, minHeight: typeScale.supporting.lineHeight }}>
        {choices.find((option) => option.value === choice)?.description ?? ''}
      </Text>
      {choice === 'new' ? (
        <ForgeCard
          variant="nested"
          size="compact"
          testID="new-routine-details"
          style={{ padding: scaleUI(14), gap: scaleUI(8) }}
        >
          <Text style={{ ...typeScale.supporting, color: theme.textSecondary }}>
            {t('live.routineName')}
          </Text>
          <ForgeTextInput
            accessibilityLabel={t('live.newRoutineNameLabel')}
            value={name}
            onChangeText={onNameChange}
            style={{
              ...typeScale.body,
              color: theme.textPrimary,
              minHeight: scaleUI(48),
              paddingHorizontal: scaleUI(14),
              paddingVertical: scaleUI(10),
              borderRadius: radii.control,
              borderWidth: 1,
              borderColor: theme.border,
              backgroundColor: theme.colorScheme === 'light' ? theme.surfaceElevated : theme.input,
            }}
          />
          <Text style={{ ...typeScale.supporting, color: theme.textSecondary }}>
            {t('live.destination', { name: destination ?? t('live.standaloneRoutines') })}
          </Text>
        </ForgeCard>
      ) : null}
    </View>
  );
}
