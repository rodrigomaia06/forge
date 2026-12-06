import React from 'react';
import { useNavigation } from '@react-navigation/native';

import { ForgeConfirmationDialog } from '../components/ui';
import { useWorkouts } from '../state/WorkoutContext';
import type { RootNavigationProp, StartWorkoutOptions } from '../types';

type StartNotice = { kind: 'resume' } | { kind: 'failure'; options?: StartWorkoutOptions };

/** A workout becomes available only once the initial draft is stored. */
export function useStartWorkoutGuard(): {
  guardStart: (options?: StartWorkoutOptions) => void;
  notice: React.ReactNode;
} {
  const navigation = useNavigation<RootNavigationProp>();
  const { activeWorkoutId, startWorkout } = useWorkouts();
  const [dialog, setDialog] = React.useState<StartNotice | null>(null);
  const [starting, setStarting] = React.useState(false);
  const startingRef = React.useRef(false);

  const guardStart = React.useCallback((options?: StartWorkoutOptions) => {
    if (startingRef.current) return;
    if (activeWorkoutId) {
      setDialog({ kind: 'resume' });
      return;
    }
    startingRef.current = true;
    setStarting(true);
    void startWorkout(options).then((workout) => {
      if (!workout) {
        setDialog({ kind: 'failure', options });
        return;
      }
      setDialog(null);
      navigation.navigate('ActiveWorkout');
    }).catch(() => {
      setDialog({ kind: 'failure', options });
    }).finally(() => {
      startingRef.current = false;
      setStarting(false);
    });
  }, [activeWorkoutId, navigation, startWorkout]);

  const failure = dialog?.kind === 'failure';
  const notice = (
    <ForgeConfirmationDialog
      visible={dialog !== null}
      title={failure ? 'Couldn’t start workout' : 'Workout in progress'}
      message={failure
        ? 'Forge couldn’t save the new workout. Try starting it again.'
        : 'You already have a workout running — resuming it. Finish or discard it to start a new one.'}
      cancelLabel="Cancel"
      confirmLabel={failure ? 'Try again' : 'Resume'}
      confirmTone="neutral"
      showCancel={failure}
      busy={starting}
      onCancel={() => setDialog(null)}
      onConfirm={() => {
        if (failure) guardStart(dialog.options);
        else {
          setDialog(null);
          navigation.navigate('ActiveWorkout');
        }
      }}
      testID={failure ? 'start-workout-error' : 'resume-workout-notice'}
    />
  );

  return { guardStart, notice };
}
