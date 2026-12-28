import type { PlansState, Workout, WorkoutPlan, WorkoutRoutine } from '../types';
import type { WorkoutExerciseInput } from '../types';
import type { ExerciseCatalogItem } from './exerciseCatalog';
import type { ForgeDataTransfer, ShareKind } from './transferFormat';
import { contentSignature } from './importMatch';
import { normalizeName } from './dataTransferPlans';
import { calendarDateKey } from '../domain/workouts/calendarDate';
import { currentTranslate } from '../i18n/translate';
import type { ExerciseReference } from '../domain/exercises/exerciseText';

export type ShareChangeType = 'added' | 'removed' | 'changed';
/** Which section a change unit belongs to: a scalar field or a child record. */
export type ShareChangeGroup = 'field' | 'child';

/**
 * One individually-toggleable "change unit". `type` drives the +/−/~ marker and
 * colour; `detail` carries the before→after (scalar) or count change (child).
 * Each unit carries a stable `id` and everything `applyShareUpdate` needs to
 * apply it on its own, so the review can include/exclude changes one by one.
 */
export type ShareChange = {
  /** Stable, deterministic id used by the review's checkboxes and by apply. */
  id: string;
  label: string;
  type: ShareChangeType;
  detail?: string;
  group: ShareChangeGroup;
  /** Field unit: the target property key and the incoming value to assign (empty/undefined clears). */
  field?: { key: string; value: unknown };
  /** Child unit: the on-device match name and the incoming child to add/replace (absent for a removal). */
  child?: { name: string; /** 0-based position among same-named children. */ occurrence: number; incoming?: unknown };
  /** A child's own workout type (routines), for the per-kind leading icon. */
  childType?: string;
  /** An exercise child, so the review can name it in the exercise language. */
  childExercise?: ExerciseReference;
  /** A field unit's stored values, so the review can translate taxonomy and equipment. */
  values?: { before: string; after: string };
};

/**
 * A shared single item whose name already exists on device but whose content
 * differs — i.e. an *update* of an item the recipient already has, not an
 * identical re-import (skipped) and not a brand-new item. Drives the
 * per-change selective merge (Update) plus Keep both / Skip in the import review.
 */
export type ShareConflict = {
  kind: ShareKind;
  /** The incoming item's display name. */
  name: string;
  /** Id of the matched on-device item, so an Update can replace it in place. */
  existingId: string;
  /** The incoming item's workout type (routine/workout), for the lead icon. */
  type?: string;
  /** One-line rollup, e.g. "2 exercises changed · 1 added". */
  summary: string;
  changes: ShareChange[];
};

export type ShareCurrentState = {
  plans: PlansState;
  workouts: readonly Workout[];
  exercises: readonly ExerciseCatalogItem[];
};

/**
 * The user's decision for a shared single-item conflict. `'update'` replaces the
 * whole item (every change applied); the object form applies only the checked
 * change units. `'keepBoth'` imports the incoming as a numbered copy, `'skip'`
 * imports nothing.
 */
export type ShareResolution =
  | 'update'
  | 'keepBoth'
  | 'skip'
  | { kind: 'update'; selectedIds: readonly string[] };
/** The applied decision, for the post-import summary. */
export type ShareResolutionResult = { action: 'updated' | 'keptBoth' | 'skipped'; name: string };

/** True when a resolution replaces the on-device item in place (whole or selective). */
export function isUpdateResolution(
  resolution: ShareResolution | undefined,
): resolution is 'update' | { kind: 'update'; selectedIds: readonly string[] } {
  return resolution === 'update' || (typeof resolution === 'object' && resolution?.kind === 'update');
}

/** Translate a resolved conflict into the reportable action, or undefined when none applied. */
export function shareResolutionResult(
  conflict: ShareConflict | null,
  resolution: ShareResolution | undefined,
): ShareResolutionResult | undefined {
  if (!conflict || !resolution) return undefined;
  const action = isUpdateResolution(resolution)
    ? 'updated'
    : resolution === 'skip'
      ? 'skipped'
      : 'keptBoth';
  return { action, name: conflict.name };
}

/** Empty the one category a single-item share carries, so a 'skip' imports nothing. */
export function dropSharedItem(incoming: ForgeDataTransfer, kind: ShareKind): ForgeDataTransfer {
  switch (kind) {
    case 'routine':
    case 'plan':
      return { ...incoming, plans: { plans: [], standaloneRoutines: [] } };
    case 'workout':
      return { ...incoming, workouts: { ...incoming.workouts, completedWorkouts: [] } };
    case 'exercise':
      return { ...incoming, customExercises: [] };
    default:
      return incoming;
  }
}

const text = (value: unknown): string =>
  value === undefined || value === null ? '' : String(value).trim();

type FieldSpec = { label: string; key: string; before: unknown; after: unknown; value?: unknown };

/** before→after for a scalar field, or an added/removed marker when one side is empty. */
function fieldUnit(spec: FieldSpec): ShareChange | null {
  const b = text(spec.before);
  const a = text(spec.after);
  if (b === a) return null;
  const type: ShareChangeType = !b ? 'added' : !a ? 'removed' : 'changed';
  const detail = type === 'added' ? a : type === 'removed' ? b : `${b} → ${a}`;
  const value = 'value' in spec ? spec.value : spec.after;
  return {
    id: `field:${spec.key}`,
    label: spec.label,
    type,
    detail,
    group: 'field',
    field: { key: spec.key, value },
    values: { before: b, after: a },
  };
}

function scalarChanges(specs: FieldSpec[]): ShareChange[] {
  return specs.map(fieldUnit).filter((change): change is ShareChange => change !== null);
}

type Child = {
  name: string;
  signature: string;
  count: number;
  raw: unknown;
  type?: string;
  exercise?: ExerciseReference;
};

/**
 * Compare two child collections by name: entries only in the incoming set are
 * added, entries only on device are removed, and matched entries whose content
 * signature differs are changed (with a set/exercise count before→after when the
 * counts differ). Each unit carries the incoming child object so an "Update" can
 * apply that single change. Deliberately not a word-level text diff.
 */
function childChanges(incoming: readonly Child[], existing: readonly Child[], unit: 'set' | 'exercise'): ShareChange[] {
  // Same-named children match by occurrence (2nd "Squat" with 2nd "Squat"), so repeats stay distinct.
  const keyed = (items: readonly Child[]) => {
    const seen = new Map<string, number>();
    return items.map((item) => {
      const name = normalizeName(item.name);
      const occurrence = seen.get(name) ?? 0;
      seen.set(name, occurrence + 1);
      return { item, occurrence, key: `${name}#${occurrence}` };
    });
  };
  const incomingKeyed = keyed(incoming);
  const existingKeyed = keyed(existing);
  const existingByKey = new Map(existingKeyed.map((entry) => [entry.key, entry.item]));
  const incomingKeys = new Set(incomingKeyed.map((entry) => entry.key));
  const changes: ShareChange[] = [];
  for (const { item, occurrence, key } of incomingKeyed) {
    const match = existingByKey.get(key);
    if (!match) {
      changes.push({
        id: `child:added:${key}`,
        label: item.name,
        type: 'added',
        group: 'child',
        child: { name: item.name, occurrence, incoming: item.raw },
        childType: item.type,
        childExercise: item.exercise,
      });
      continue;
    }
    if (match.signature !== item.signature) {
      const detail =
        match.count !== item.count
          ? currentTranslate()(`dataTransfer.${unit}CountChange`, { before: match.count, count: item.count })
          : currentTranslate()('dataTransfer.edited');
      changes.push({
        id: `child:changed:${key}`,
        label: item.name,
        type: 'changed',
        detail,
        group: 'child',
        child: { name: item.name, occurrence, incoming: item.raw },
        childType: item.type,
        childExercise: item.exercise,
      });
    }
  }
  for (const { item, occurrence, key } of existingKeyed) {
    if (!incomingKeys.has(key))
      changes.push({
        id: `child:removed:${key}`,
        label: item.name,
        type: 'removed',
        group: 'child',
        child: { name: item.name, occurrence },
        childType: item.type,
        childExercise: item.exercise,
      });
  }
  return changes;
}

const exerciseChild = (exercise: WorkoutExerciseInput | Workout['exercises'][number]): Child => ({
  name: exercise.name,
  signature: contentSignature(exercise),
  count: exercise.sets?.length ?? 0,
  raw: exercise,
  exercise,
});
const routineChild = (routine: WorkoutRoutine): Child => ({
  name: routine.name,
  signature: contentSignature(routine),
  count: routine.exercises?.length ?? 0,
  raw: routine,
  type: routine.type,
});

/** One-line rollup, child changes first (the common case), scalar-only otherwise. */
function rollup(childNoun: 'exercise' | 'routine' | null, fieldChanges: ShareChange[], children: ShareChange[]): string {
  const t = currentTranslate();
  const segments: string[] = [];
  if (childNoun && children.length) {
    const count = (type: ShareChangeType) => children.filter((change) => change.type === type).length;
    let leading = true;
    const routines = childNoun === 'routine';
    const push = (type: ShareChangeType): void => {
      const n = count(type);
      if (!n) return;
      // The first segment names the noun; the ones after it only the verb, agreeing with it.
      const key = leading
        ? ({
            changed: routines ? 'routinesChanged' : 'exercisesChanged',
            added: routines ? 'routinesAddedSummary' : 'exercisesAdded',
            removed: routines ? 'routinesRemoved' : 'exercisesRemoved',
          } as const)[type]
        : ({
            changed: routines ? 'routinesChanged' : 'exercisesChanged',
            added: routines ? 'moreRoutinesAdded' : 'moreExercisesAdded',
            removed: routines ? 'moreRoutinesRemoved' : 'moreExercisesRemoved',
          } as const)[type];
      segments.push(t(`dataTransfer.${key}`, { count: n }));
      leading = false;
    };
    push('changed');
    push('added');
    push('removed');
  }
  if (!segments.length && fieldChanges.length) {
    segments.push(t('dataTransfer.detailsChanged', { count: fieldChanges.length }));
  }
  return segments.join(' · ') || t('dataTransfer.updated');
}

function firstRoutine(plans: PlansState): WorkoutRoutine | undefined {
  return [...plans.standaloneRoutines, ...plans.plans.flatMap((plan) => plan.routines)][0];
}
function allRoutines(plans: PlansState): WorkoutRoutine[] {
  return [...plans.standaloneRoutines, ...plans.plans.flatMap((plan) => plan.routines)];
}

const sameName = (a: { name: string }, b: { name: string }) => normalizeName(a.name) === normalizeName(b.name);
// A workout is a dated session: only the same-named one on the same local day is "the same".
const sameWorkoutDay = (a: Workout, b: Workout) =>
  sameName(a, b) && calendarDateKey(a.startedAt) === calendarDateKey(b.startedAt);

/** null when the shared item is identical (would be skipped) or new; a conflict when same name (and, for workouts, same start day) + different content. */
function conflictFor(kind: ShareKind, incoming: ForgeDataTransfer, current: ShareCurrentState): ShareConflict | null {
  const build = <T extends { id: string; name: string }>(
    item: T | undefined,
    candidates: readonly T[],
    sameItem: (incomingItem: T, candidate: T) => boolean,
    diff: (incomingItem: T, existingItem: T) => {
      fields: ShareChange[];
      children: ShareChange[];
      childNoun: 'exercise' | 'routine' | null;
      type?: string;
    },
  ): ShareConflict | null => {
    if (!item) return null;
    const match = candidates.find((candidate) => sameItem(item, candidate));
    if (!match) return null; // new item, not a conflict
    if (contentSignature(item) === contentSignature(match)) return null; // identical, skipped upstream
    const { fields, children, childNoun, type } = diff(item, match);
    return {
      kind,
      name: item.name,
      existingId: match.id,
      type,
      summary: rollup(childNoun, fields, children),
      changes: [...fields, ...children],
    };
  };

  switch (kind) {
    case 'routine':
      return build(firstRoutine(incoming.plans), allRoutines(current.plans), sameName, (incomingItem, existingItem) => ({
        fields: scalarChanges([
          { label: currentTranslate()('common.name'), key: 'name', before: existingItem.name, after: incomingItem.name },
          { label: currentTranslate()('dataTransfer.fieldType'), key: 'type', before: existingItem.type, after: incomingItem.type },
          { label: currentTranslate()('dataTransfer.fieldNote'), key: 'note', before: existingItem.note, after: incomingItem.note },
        ]),
        children: childChanges(
          (incomingItem.exercises ?? []).map(exerciseChild),
          (existingItem.exercises ?? []).map(exerciseChild),
          'set',
        ),
        childNoun: 'exercise',
        type: incomingItem.type,
      }));
    case 'plan':
      return build(incoming.plans.plans[0], current.plans.plans, sameName, (incomingItem, existingItem) => ({
        fields: scalarChanges([
          { label: currentTranslate()('common.name'), key: 'name', before: existingItem.name, after: incomingItem.name },
          { label: currentTranslate()('dataTransfer.fieldDescription'), key: 'description', before: existingItem.description, after: incomingItem.description },
        ]),
        children: childChanges(
          (incomingItem.routines ?? []).map(routineChild),
          (existingItem.routines ?? []).map(routineChild),
          'exercise',
        ),
        childNoun: 'routine',
      }));
    case 'workout':
      return build(incoming.workouts.completedWorkouts[0], current.workouts, sameWorkoutDay, (incomingItem, existingItem) => ({
        fields: scalarChanges([
          { label: currentTranslate()('common.name'), key: 'name', before: existingItem.name, after: incomingItem.name },
          { label: currentTranslate()('dataTransfer.fieldType'), key: 'type', before: existingItem.type, after: incomingItem.type },
          { label: currentTranslate()('dataTransfer.fieldNote'), key: 'note', before: existingItem.note, after: incomingItem.note },
        ]),
        children: childChanges(
          (incomingItem.exercises ?? []).map(exerciseChild),
          (existingItem.exercises ?? []).map(exerciseChild),
          'set',
        ),
        childNoun: 'exercise',
        type: incomingItem.type,
      }));
    case 'exercise':
      return build(incoming.customExercises[0], current.exercises, sameName, (incomingItem, existingItem) => ({
        fields: scalarChanges([
          { label: currentTranslate()('common.name'), key: 'name', before: existingItem.name, after: incomingItem.name },
          { label: currentTranslate()('dataTransfer.fieldMuscle'), key: 'primaryMuscle', before: existingItem.primaryMuscle, after: incomingItem.primaryMuscle },
          { label: currentTranslate()('dataTransfer.fieldEquipment'), key: 'equipment', before: existingItem.equipment, after: incomingItem.equipment },
          { label: currentTranslate()('dataTransfer.fieldCategory'), key: 'category', before: existingItem.category, after: incomingItem.category },
          {
            label: currentTranslate()('dataTransfer.fieldRest'),
            key: 'restSeconds',
            before: restLabel(existingItem.restSeconds),
            after: restLabel(incomingItem.restSeconds),
            value: incomingItem.restSeconds,
          },
        ]),
        children: [],
        childNoun: null,
      }));
    default:
      return null;
  }
}

function restLabel(seconds: number | undefined): string {
  return seconds === undefined ? '' : `${seconds}s`;
}

/**
 * Detect whether the incoming single-item share updates an item the device
 * already has (same name, different content). Returns null for a new item, an
 * identical re-import, or a multi-item / whole-data transfer.
 */
export function detectShareConflict(
  incoming: ForgeDataTransfer,
  current: ShareCurrentState,
): ShareConflict | null {
  const kind = incoming.share?.kind;
  if (!kind) return null;
  return conflictFor(kind, incoming, current);
}

const CHILD_KEY: Record<ShareKind, 'routines' | 'exercises' | null> = {
  plan: 'routines',
  routine: 'exercises',
  workout: 'exercises',
  exercise: null,
};

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Merge a conflict onto the existing on-device item by applying only the checked
 * change units. Starts from a deep clone of `existing` (so its id / planId /
 * position / timestamps are preserved by the caller writing it back in place),
 * then, for each selected unit: sets a scalar field, appends an added child,
 * replaces a changed child (matched by normalized name + occurrence index), or drops a removed one.
 * Nothing new is introduced beyond checked "added" children. Pure.
 */
export function applyShareUpdate<T>(
  existing: T,
  conflict: ShareConflict,
  selectedIds: ReadonlySet<string> | readonly string[],
): T {
  const selected = selectedIds instanceof Set ? selectedIds : new Set(selectedIds as readonly string[]);
  const clone = deepClone(existing) as Record<string, unknown>;
  const childKey = CHILD_KEY[conflict.kind];
  const originals = (childKey && Array.isArray(clone[childKey]) ? [...(clone[childKey] as { name: string }[])] : []);
  for (const unit of conflict.changes) {
    if (!selected.has(unit.id)) continue;
    if (unit.group === 'field' && unit.field) {
      clone[unit.field.key] = unit.field.value;
      continue;
    }
    if (unit.group === 'child' && childKey && unit.child) {
      const list = (Array.isArray(clone[childKey]) ? clone[childKey] : []) as { name: string }[];
      // Resolve the nth same-named child in the untouched original so earlier edits cannot shift it.
      const target = normalizeName(unit.child.name);
      const match = originals.filter((child) => normalizeName(child.name) === target)[unit.child.occurrence];
      if (unit.type === 'added') clone[childKey] = [...list, deepClone(unit.child.incoming)];
      else if (unit.type === 'removed') clone[childKey] = list.filter((child) => child !== match);
      else clone[childKey] = list.map((child) => (child === match ? deepClone(unit.child!.incoming) : child));
    }
  }
  return clone as T;
}

/** Locate the matched on-device item a conflict refers to, so it can be cloned and merged. */
export function findShareUpdateTarget(
  conflict: ShareConflict,
  current: ShareCurrentState,
): WorkoutRoutine | WorkoutPlan | Workout | ExerciseCatalogItem | undefined {
  switch (conflict.kind) {
    case 'routine':
      return allRoutines(current.plans).find((routine) => routine.id === conflict.existingId);
    case 'plan':
      return current.plans.plans.find((plan) => plan.id === conflict.existingId);
    case 'workout':
      return current.workouts.find((workout) => workout.id === conflict.existingId);
    case 'exercise':
      return current.exercises.find((exercise) => exercise.id === conflict.existingId);
    default:
      return undefined;
  }
}

/** Replace the one shared item inside a transfer with a merged version, keeping its slot. */
export function withSharedItemReplaced(
  incoming: ForgeDataTransfer,
  kind: ShareKind,
  merged: unknown,
): ForgeDataTransfer {
  switch (kind) {
    case 'routine': {
      if (incoming.plans.standaloneRoutines.length > 0) {
        const [, ...rest] = incoming.plans.standaloneRoutines;
        return { ...incoming, plans: { ...incoming.plans, standaloneRoutines: [merged as WorkoutRoutine, ...rest] } };
      }
      let replaced = false;
      const plans = incoming.plans.plans.map((plan) => {
        if (replaced || plan.routines.length === 0) return plan;
        replaced = true;
        const [, ...rest] = plan.routines;
        return { ...plan, routines: [merged as WorkoutRoutine, ...rest] };
      });
      return { ...incoming, plans: { ...incoming.plans, plans } };
    }
    case 'plan': {
      const [, ...rest] = incoming.plans.plans;
      return { ...incoming, plans: { ...incoming.plans, plans: [merged as WorkoutPlan, ...rest] } };
    }
    case 'workout': {
      const [, ...rest] = incoming.workouts.completedWorkouts;
      return {
        ...incoming,
        workouts: { ...incoming.workouts, completedWorkouts: [merged as Workout, ...rest] },
      };
    }
    case 'exercise': {
      const [, ...rest] = incoming.customExercises;
      return { ...incoming, customExercises: [merged as ExerciseCatalogItem, ...rest] };
    }
    default:
      return incoming;
  }
}

/**
 * Thread a selective "Update" through a transfer: clone the matched on-device
 * item, apply the checked change units, and swap the merged result into the
 * transfer's shared-item slot. The whole-item update path then replaces the
 * on-device record in place with this merged content, keeping its id.
 */
export function applySelectiveShareUpdate(
  incoming: ForgeDataTransfer,
  conflict: ShareConflict,
  selectedIds: readonly string[],
  current: ShareCurrentState,
): ForgeDataTransfer {
  const target = findShareUpdateTarget(conflict, current);
  if (!target) return incoming;
  const merged = applyShareUpdate(target, conflict, selectedIds);
  return withSharedItemReplaced(incoming, conflict.kind, merged);
}
