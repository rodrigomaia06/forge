import type { GestureResponderEvent } from 'react-native';
import type { ReactNode } from 'react';
import type {
  WorkoutExercise,
  WorkoutExerciseChanges,
  WorkoutSet,
  WorkoutSetChanges,
  WorkoutSide,
} from '../../types';

export type SetInputFrame = { y: number; height: number };
export type MeasureSetInput = (callback: (frame: SetInputFrame) => void) => void;

export interface ExerciseSectionProps {
  exercise: WorkoutExercise;
  index: number;
  addSet: (exerciseId: string) => void;
  duplicateSet?: (exerciseId: string, setId: string) => void;
  removeSet: (exerciseId: string, setId: string) => void;
  removeExercise: (exerciseId: string) => void;
  onTrackingChange?: (
    exerciseId: string,
    mode: import('../../types').TrackingType,
  ) => Promise<import('../../domain/exercises/trackingChanges').TrackingChangeResult>;
  /** Live sheets belong to the list owner so row recycling cannot dismiss them. */
  onOpenExerciseOptions?: (exercise: WorkoutExercise) => void;
  updateExercise?: (exerciseId: string, changes: WorkoutExerciseChanges) => void;
  /** Active Workout alone can turn a calculated ramp into editable warm-up sets. */
  addWarmupSets?: (exerciseId: string, sets: readonly { weight: string; reps: string }[]) => void;
  updateSet: (exerciseId: string, setId: string, changes: WorkoutSetChanges) => void;
  toggleSet: (exerciseId: string, setId: string) => void;
  onSetCompleted: (exercise: WorkoutExercise) => void;
  /** Live Workout: the first side of a unilateral set landed — start the between-sides rest. */
  onSetSideCompleted?: (exercise: WorkoutExercise) => void;
  deleteRevealed: boolean;
  onDeleteRevealChange: (exerciseId: string, revealed: boolean) => void;
  size?: 'standard' | 'large';
  dragHandle?: ReactNode;
  testID?: string;
  /** Routine editor uses the same set editor under a compact expandable header. */
  collapsible?: boolean;
  /** A parent reorder gesture collapses compact exercise cards before movement begins. */
  forceCollapsed?: boolean;
  /** The parent drag owns pointer movement while an exercise is reordered. */
  swipeEnabled?: boolean;
  showMoreOptions?: boolean;
  /** Opens the owning editor's single-selection catalogue picker. */
  onReplaceExercise?: (exerciseId: string) => void;
  /** Live Workout presents saved catalogue variation and primary equipment beneath the canonical name. */
  showCatalogMetadata?: boolean;
  /** Routine drafts do not record completed sets. */
  showSetCompletion?: boolean;
  /** Routines edit non-propagating intervals; live/history sets own next-session targets. */
  setTargetMode?: 'next-session' | 'routine';
  showWarmupSets?: boolean;
  /** Lets an owning editor keep a focused set input clear of its keyboard. */
  onSetInputFocus?: (measure: MeasureSetInput) => void;
  /** The list around this card glides its rows (`useRowReflow`); a draggable list cannot. */
  glide?: boolean;
}

export interface SwipeableSetRowProps {
  /** Shared by the table's header and rows. */
  layout: import('./useSetRowLayout').SetRowLayout;
  set: WorkoutSet;
  index: number;
  onChange: (changes: WorkoutSetChanges) => void;
  onToggle: () => void;
  /** Unilateral sets complete per side; when set this replaces the single check. */
  unilateral?: boolean;
  /** Which side a unilateral set completes first; defaults to the left. */
  leadSide?: WorkoutSide;
  onSetSides?: (next: { left: boolean; right: boolean }) => void;
  onDuplicate?: () => void;
  onDelete: () => void;
  deleteRevealed: boolean;
  onDeleteRevealChange: (revealed: boolean) => void;
  showCompletion?: boolean;
  /** Hide the Previous column completely when no matching history exists. */
  showPrevious?: boolean;
  onInputFocus?: (measure: MeasureSetInput) => void;
  trackingType?: import('../../types').TrackingType;
  /** Enter and show distance in metres (yards for imperial) instead of km (mi). */
  shortDistance?: boolean;
  setTargetMode?: 'next-session' | 'routine';
}

export interface SetRowProps extends Omit<
  SwipeableSetRowProps,
  'deleteRevealed' | 'onDeleteRevealChange' | 'onDelete'
> {
  /** Without it the set number is not a button. */
  onOpenDetails?: () => void;
  onDelete?: () => void;
  onInputTouchStart?: (event: GestureResponderEvent) => void;
  onInputTouchMove?: (event: GestureResponderEvent) => void;
  onInputTouchEnd?: () => void;
  /** Fields whose value looks like a typing mistake, shown in amber. */
  warn?: readonly import('../../types').SetMeasurementKind[];
  onInputFocus?: (measure: MeasureSetInput) => void;
}

export interface RestTimerSheetProps {
  visible: boolean;
  selectedDuration: number;
  endAt: number | null;
  remaining: number;
  duration: number;
  running: boolean;
  onClose: () => void;
  onSelect: (duration: number) => void;
  onStart: () => void;
  onAdjust: (amount: number) => void;
  onStop: () => void;
}
