import React, { useState } from 'react';
import { ForgeActionSheet } from '../components/ui';
import { workoutDayTime } from '../domain/workouts/calendarDate';
import { useT } from '../state/LanguageContext';
import type { Workout } from '../types';
import { dateFormatter } from '../utils/dateFormatters';

/**
 * Opens a calendar day's workouts: one opens its Details directly, several open a
 * chooser sheet (time and name). `backLabel` names the screen Details returns to.
 */
export function useDayWorkoutOpener(
  openDetails: (workoutId: string, backAccessibilityLabel: string) => void,
  backLabel: string,
): { openDayWorkouts: (dayWorkouts: readonly Workout[]) => void; daySheet: React.ReactElement } {
  const t = useT();
  const [pickDay, setPickDay] = useState<readonly Workout[] | null>(null);
  const open = (workoutId: string) => openDetails(workoutId, backLabel);
  const openDayWorkouts = (dayWorkouts: readonly Workout[]) => {
    if (dayWorkouts.length === 1) open(dayWorkouts[0].id);
    else if (dayWorkouts.length) setPickDay(dayWorkouts);
  };
  const timeFormat = dateFormatter({ hour: '2-digit', minute: '2-digit' });
  const daySheet = (
    <ForgeActionSheet
      visible={pickDay !== null}
      onClose={() => setPickDay(null)}
      accessibilityLabel={t('history.closeDayWorkouts')}
      title={t('history.dayWorkouts')}
      actions={[...(pickDay ?? [])].sort((a, b) => workoutDayTime(a) - workoutDayTime(b)).map((w) => ({
        label: `${timeFormat.format(new Date(workoutDayTime(w)))} · ${w.name}`,
        icon: 'calendar',
        onPress: () => open(w.id),
      }))}
    />
  );
  return { openDayWorkouts, daySheet };
}
