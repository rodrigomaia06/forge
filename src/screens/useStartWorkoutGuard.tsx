import React from 'react';
import { useNavigation } from '@react-navigation/native';

import { useNotice, useScreenNotice } from '../state/NoticeContext';
import { useWorkouts } from '../state/WorkoutContext';
import type { RootNavigationProp, StartWorkoutOptions } from '../types';
import { currentTranslate } from '../i18n/translate';

/**
 * A workout becomes available only once the initial draft is stored. While one is
 * already running, starting goes straight to it and says so.
 */
export function useStartWorkoutGuard(): { guardStart: (options?: StartWorkoutOptions) => void } {
  const navigation = useNavigation<RootNavigationProp>();
  const { activeWorkoutId, startWorkout } = useWorkouts();
  const { showNotice } = useNotice();
  const failure = useScreenNotice();
  const startingRef = React.useRef(false);
  // "Try again" starts with the state at the tap, not at the failure.
  const latest = React.useRef<(options?: StartWorkoutOptions) => void>(() => {});

  const guardStart = React.useCallback((options?: StartWorkoutOptions) => {
    if (startingRef.current) return;
    failure.dismiss();
    const t = currentTranslate();
    if (activeWorkoutId) {
      navigation.navigate('ActiveWorkout');
      showNotice({ text: t('live.stillRunning'), icon: 'info', testID: 'resume-workout-notice' });
      return;
    }
    startingRef.current = true;
    const failed = () =>
      failure.show({
        text: t('live.startFailedTitle'),
        detail: t('live.startFailedMessage'),
        tone: 'failure',
        action: { label: t('common.retry'), onPress: () => latest.current(options) },
        testID: 'start-workout-error',
      });
    void startWorkout(options)
      .then((workout) => {
        if (!workout) failed();
        else navigation.navigate('ActiveWorkout');
      })
      .catch(failed)
      .finally(() => {
        startingRef.current = false;
      });
  }, [activeWorkoutId, failure, navigation, showNotice, startWorkout]);
  latest.current = guardStart;

  // A workout started elsewhere makes the old failure pointless.
  React.useEffect(() => {
    if (activeWorkoutId) failure.dismiss();
  }, [activeWorkoutId, failure]);

  return { guardStart };
}
