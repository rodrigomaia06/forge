import { calendarDateKey, startOfDay, workoutDayTime } from './calendarDate';
import type { Workout, WorkoutPlan, WorkoutRoutine } from '../../types';

/** The one signal that best explains a suggestion. Every kind states a fact about the user's own history. */
export type SuggestionReason =
  /** The user usually does it after the session they did last. */
  | { kind: 'sequence'; previous: string }
  /** The user does it on this weekday more than on others. */
  | { kind: 'weekday' }
  /** The user usually starts it around this time, unlike their other routines. */
  | { kind: 'time' }
  /** Calendar days since it was last done. */
  | { kind: 'due'; days: number }
  /** It has never been done. */
  | { kind: 'new' };

export interface WorkoutSuggestion {
  routine: WorkoutRoutine;
  plan?: WorkoutPlan;
  reason: SuggestionReason;
}

export interface SuggestNextWorkoutInput {
  completedWorkouts: readonly Workout[];
  plans: readonly WorkoutPlan[];
  standaloneRoutines: readonly WorkoutRoutine[];
  now?: Date;
}

const DAY = 86_400_000;
const HOUR = 3_600_000;

const MODEL = {
  /** A session counts half as much after this many days of further training. */
  halfLifeDays: 28,
  /** Sessions' worth of trust in the prior until the user's own order is known. */
  priorSessions: 2,
  /** Chance that the user leaves their usual order, such as after a missed session. */
  skipped: 0.15,
  /** Pseudo-sessions that pull a routine's weekday and hour towards the user's overall habit. */
  habitSmoothing: 1,
  /** Weeks before the last session that tell which weekdays the user trains, and whether twice a day. */
  recentWeeks: 4,
  /** Width of "around this time", in hours. */
  hourSpread: 2,
  /** Least weight of an unusual hour, so one odd session never decides alone. */
  hourFloor: 0.05,
  /** Chance that a routine or plan just created is what the user wants next; halves each time it is passed over. */
  newRoutine: 0.6,
  /** Prior weight of the routine just done and of one that was created long ago and never used. */
  unlikely: 0.05,
  /** How much likelier than usual a weekday or hour must make a routine to be given as the reason. */
  clearLift: 1.25,
  /** How strongly recovering muscles hold a routine back; a clear habit still wins. */
  recovery: 2,
} as const;

interface Candidate {
  routine: WorkoutRoutine;
  plan?: WorkoutPlan;
  order: number;
}

interface Session {
  candidate: Candidate;
  /** When it began: a workout belongs to the day and hour it started. */
  start: number;
  /** How much it counts, by age. */
  weight: number;
  /** 1 when it was on today's weekday. */
  onWeekday: number;
  /** Up to 1 the closer it started to the current time of day; undefined when imported without a time. */
  aroundNow?: number;
}

function completedAt(workout: Workout): number {
  return workout.completedAt ?? workout.startedAt;
}

function normalizedName(value: string): string {
  return value.trim().toLocaleLowerCase();
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function hourOf(time: number): number {
  const date = new Date(time);
  return date.getHours() + date.getMinutes() / 60;
}

function calendarDaysBetween(from: number, to: number): number {
  return Math.round((startOfDay(new Date(to)).getTime() - startOfDay(new Date(from)).getTime()) / DAY);
}

type SnapshotExercise = { exerciseSnapshot?: { primaryMuscle?: string; secondaryMuscles?: readonly string[] } };

/** Raises each muscle an exercise works: primary fully, secondary by half. */
function addMuscles(weights: Map<string, number>, exercise: SnapshotExercise, scale = 1): void {
  const add = (muscle: string | undefined, weight: number) => {
    if (!muscle) return;
    const key = normalizedName(muscle);
    weights.set(key, Math.max(weights.get(key) ?? 0, weight * scale));
  };
  add(exercise.exerciseSnapshot?.primaryMuscle, 1);
  for (const muscle of exercise.exerciseSnapshot?.secondaryMuscles ?? []) add(muscle, 0.5);
}

/** Every routine once, standalone first, then plan routines in order. */
function candidatesFrom(plans: readonly WorkoutPlan[], standaloneRoutines: readonly WorkoutRoutine[]): Candidate[] {
  const byId = new Map<string, Candidate>();
  const add = (routine: WorkoutRoutine, plan?: WorkoutPlan) => {
    if (!byId.has(routine.id)) byId.set(routine.id, { routine, plan, order: byId.size });
  };
  standaloneRoutines.forEach((routine) => add(routine));
  plans.forEach((plan) => plan.routines.forEach((routine) => add(routine, plan)));
  return [...byId.values()];
}

/** What followed one routine in a run of sessions: recency-weighted, and as a plain count. */
interface Followers {
  weights: Map<Candidate, number>;
  counts: Map<Candidate, number>;
}

/** A plan, or all standalone routines together. */
interface Group {
  size: number;
  sessions: Session[];
  followers: Followers;
}

function groupOf(candidate: Candidate): string {
  return candidate.plan?.id ?? '';
}

function followersOf(sessions: readonly Session[], routine: Candidate | undefined): Followers {
  const followers: Followers = { weights: new Map(), counts: new Map() };
  sessions.forEach((session, index) => {
    if (!index || sessions[index - 1].candidate !== routine) return;
    followers.weights.set(session.candidate, (followers.weights.get(session.candidate) ?? 0) + session.weight);
    followers.counts.set(session.candidate, (followers.counts.get(session.candidate) ?? 0) + 1);
  });
  return followers;
}

/** How due something is after a number of sessions without it, against its usual gap. */
function dueWeight(since: number, usualGap: number): number {
  return Math.max(MODEL.unlikely, Math.min(1.5, since / usualGap) ** 2);
}

/** Whether a routine came next at least twice, and more often than everything else together. */
function isUsual({ weights, counts }: Followers, candidate: Candidate): boolean {
  return (counts.get(candidate) ?? 0) >= 2 && (weights.get(candidate) ?? 0) > sum([...weights.values()]) / 2;
}

/** Scales the weights of some options to add up to 1; equal shares when none has any. */
function shares<Key>(keys: readonly Key[], weigh: (key: Key) => number): Map<Key, number> {
  const weights = keys.map(weigh);
  const total = sum(weights);
  return new Map(keys.map((key, index) => [key, total ? weights[index] / total : 1 / keys.length]));
}

/** What was seen, blended with a prior worth `MODEL.priorSessions` sessions. */
function learned<Key>(keys: readonly Key[], seen: ReadonlyMap<Key, number>, prior: ReadonlyMap<Key, number>): Map<Key, number> {
  return shares(keys, (key) => (seen.get(key) ?? 0) + MODEL.priorSessions * (prior.get(key) ?? 0));
}

/**
 * Suggests the routine to start next with a small model learned from the user's
 * own sessions, on the device, each time it runs. It estimates how likely each
 * routine is to be the next one by combining:
 *
 * - **Order:** which plan the user turned to after earlier sessions like the
 *   last one, then which routine followed that plan's own last one (standalone
 *   routines count as one plan). Until that is known, the user stays in the plan
 *   they are in, and does what they do often and is due against its usual gap.
 * - **Weekday and start time:** how much more than usual the routine is done on
 *   this weekday and around this time. Skipped once the user has trained today,
 *   unless they often train twice, because the next session is another day's.
 * - **New routines:** a new routine or plan is likely wanted next, and less so
 *   each time the user trains something else instead.
 * - **Recovery:** muscles worked in the last two days hold a routine back.
 * - **Skips:** the order is never certain, so on the day and hour of another
 *   routine, that one can win over the one that was skipped.
 *
 * Recent sessions count more, measured in training time, so a routine the user
 * drops fades by itself while a holiday changes nothing.
 *
 * Sessions link to routines by `routineId`, or by matching name for imported
 * history; other sessions only count for recovery. A routine already completed
 * today is excluded. Ties, and an empty history, fall back to definition order.
 * Returns null only when nothing is left to suggest today.
 */
export function suggestNextWorkout({
  completedWorkouts,
  plans,
  standaloneRoutines,
  now = new Date(),
}: SuggestNextWorkoutInput): WorkoutSuggestion | null {
  const candidates = candidatesFrom(plans, standaloneRoutines);
  const nowMs = now.getTime();
  const today = startOfDay(now).getTime();

  // Imported history keeps the routine name, or `Plan - Routine`, but no id.
  const byId = new Map(candidates.map((candidate) => [candidate.routine.id, candidate]));
  const byName = new Map<string, Candidate>();
  for (const candidate of candidates) {
    const names = [candidate.routine.name, candidate.plan ? `${candidate.plan.name} - ${candidate.routine.name}` : ''];
    for (const name of names) if (name && !byName.has(normalizedName(name))) byName.set(normalizedName(name), candidate);
  }

  const completed = completedWorkouts
    .filter((workout) => workout.completedAt !== null && completedAt(workout) <= nowMs)
    .sort((a, b) => workoutDayTime(a) - workoutDayTime(b));
  const aroundNow = (time: number) => {
    const apart = Math.abs(hourOf(time) - hourOf(nowMs));
    const distance = Math.min(apart, 24 - apart) / MODEL.hourSpread;
    return MODEL.hourFloor + (1 - MODEL.hourFloor) * Math.exp(-(distance ** 2) / 2);
  };
  const sessions: Session[] = [];
  for (const workout of completed) {
    const candidate = workout.routineId ? byId.get(workout.routineId) : byName.get(normalizedName(workout.name));
    if (!candidate) continue;
    const start = workoutDayTime(workout);
    const onWeekday = new Date(start).getDay() === now.getDay() ? 1 : 0;
    sessions.push({ candidate, start, weight: 0, onWeekday, aroundNow: workout.importSource?.dateOnly ? undefined : aroundNow(start) });
  }
  const last = sessions[sessions.length - 1];
  for (const session of sessions) session.weight = 0.5 ** ((last.start - session.start) / DAY / MODEL.halfLifeDays);

  const doneToday = new Set(sessions.filter((session) => session.start >= today).map((session) => session.candidate));
  const open = candidates.filter((candidate) => !doneToday.has(candidate));
  if (!open.length) return null;

  // --- Order: which plan comes next, then which of its routines ---
  // A plan's own order is read from its own sessions, so another plan's session in between does not break it.
  const groups = new Map<string, Group>();
  for (const candidate of candidates) {
    const key = groupOf(candidate);
    const own = sessions.filter((session) => groupOf(session.candidate) === key);
    groups.set(key, groups.get(key) ?? { size: 0, sessions: own, followers: followersOf(own, own[own.length - 1]?.candidate) });
    groups.get(key)!.size += 1;
  }
  const lastGroup = last && groupOf(last.candidate);
  const afterRoutine = new Map<string, number>();
  const afterGroup = new Map<string, number>();
  sessions.forEach((session, index) => {
    const previous = sessions[index - 1];
    if (!previous || groupOf(previous.candidate) !== lastGroup) return;
    const key = groupOf(session.candidate);
    afterGroup.set(key, (afterGroup.get(key) ?? 0) + session.weight);
    if (previous.candidate === last.candidate) afterRoutine.set(key, (afterRoutine.get(key) ?? 0) + session.weight);
  });
  const openGroups = [...new Set(open.map(groupOf))];
  // Before there is evidence: a plan done often and not just now, or the current one while it has another routine to do.
  const groupDue = shares(openGroups, (key) => {
    const { sessions: own } = groups.get(key)!;
    if (!own.length) return MODEL.unlikely;
    const since = sessions.length - 1 - sessions.lastIndexOf(own[own.length - 1]);
    return dueWeight(since, groups.size) * sum(own.map((session) => session.weight));
  });
  const stay = shares(openGroups, (key) =>
    (key === lastGroup && open.some((candidate) => groupOf(candidate) === key && candidate !== last.candidate) ? 2 : 0) + groupDue.get(key)!);
  const nextGroup = learned(openGroups, afterRoutine, learned(openGroups, afterGroup, stay));

  const nextRoutine = new Map<Candidate, number>();
  for (const key of openGroups) {
    const group = groups.get(key)!;
    const members = open.filter((candidate) => groupOf(candidate) === key);
    // Before the order is known: what is done often and is due against its usual gap.
    const due = shares(members, (candidate) => {
      const at = group.sessions.flatMap((session, index) => (session.candidate === candidate ? [index] : []));
      if (!at.length) return MODEL.unlikely;
      const gaps = at.slice(1).map((index, i) => index - at[i]).slice(-6);
      const usualGap = gaps.length >= 2 ? median(gaps) : group.size;
      return dueWeight(group.sessions.length - 1 - at[at.length - 1], usualGap) * sum(at.map((index) => group.sessions[index].weight));
    });
    const inGroup = learned(members, group.followers.weights, due);
    for (const candidate of members) nextRoutine.set(candidate, (inGroup.get(candidate) ?? 0) * (nextGroup.get(key) ?? 0));
  }

  // --- New routines: how likely the user wants to start one now ---
  // A plan being worked through keeps its untouched routines fresh, in order after the last one done.
  const done = new Set(sessions.map((session) => session.candidate));
  const fresh = open.filter((candidate) => !done.has(candidate)).map((candidate) => {
    const created = Math.max(candidate.routine.createdAt, candidate.plan?.createdAt ?? 0);
    const group = candidate.plan ? groups.get(groupOf(candidate))!.sessions : [];
    const before = group[group.length - 1];
    const passedOver = sessions.filter((session) => session.start > Math.max(created, before?.start ?? 0)).length;
    const position = candidate.order - (before?.candidate.order ?? -1);
    return { candidate, share: MODEL.newRoutine * 0.5 ** passedOver, position: position > 0 ? position : position + candidates.length };
  });
  const [newest] = fresh.sort((a, b) => b.share - a.share || a.position - b.position);
  // The user skips a session now and then, so the order is never certain: anything they do often stays possible.
  const often = shares(open, (candidate) => sum(sessions.map((session) => (session.candidate === candidate ? session.weight : 0))));
  const next = (candidate: Candidate) => {
    const inOrder = (1 - MODEL.skipped) * nextRoutine.get(candidate)! + MODEL.skipped * often.get(candidate)!;
    return (1 - (newest?.share ?? 0)) * inOrder + (newest?.candidate === candidate ? newest.share : 0);
  };

  // --- Weekday and hour, relative to the user's overall habit ---
  const recentDays = new Map<string, Session[]>();
  for (const session of sessions) {
    if (last.start - session.start >= MODEL.recentWeeks * 7 * DAY) continue;
    const key = calendarDateKey(session.start);
    recentDays.set(key, [...(recentDays.get(key) ?? []), session]);
  }
  const days = [...recentDays.values()];
  const trainsTwice = days.filter((sameDay) => sameDay.length > 1).length / days.length >= 0.25;
  // Once the user has trained today, the next session is usually tomorrow's.
  const useToday = !doneToday.size || trainsTwice;
  // On a weekday the user rarely trains lately, its old habits say little about the next session.
  const weeks = last ? Math.min(MODEL.recentWeeks, Math.floor((last.start - sessions[0].start) / DAY / 7) + 1) : 1;
  const trainsToday = Math.min(1, days.filter(([session]) => session.onWeekday).length / weeks);
  /** How many times likelier than usual this routine is on a day or hour like now (1 = no difference). */
  const lift = (candidate: Candidate, signal: 'onWeekday' | 'aroundNow', neutral: number) => {
    if (!useToday || !sessions.length) return 1;
    const share = (of: Session[], base: number) => {
      const known = of.filter((session) => session[signal] !== undefined);
      return (sum(known.map((session) => session.weight * session[signal]!)) + MODEL.habitSmoothing * base)
        / (sum(known.map((session) => session.weight)) + MODEL.habitSmoothing);
    };
    const overall = share(sessions, neutral);
    return share(sessions.filter((session) => session.candidate === candidate), overall) / overall;
  };

  // --- Recovery: muscles still worked from the two days before the next session ---
  const nextAt = useToday ? nowMs : nowMs + DAY;
  const fatigue = new Map<string, number>();
  for (const workout of completed) {
    const age = nextAt - completedAt(workout);
    if (age > 48 * HOUR) continue;
    for (const exercise of workout.exercises) {
      if (exercise.sets.some((set) => set.completed)) addMuscles(fatigue, exercise, age <= 24 * HOUR ? 1 : 0.5);
    }
  }
  const recovered = (candidate: Candidate) => {
    const muscles = new Map<string, number>();
    for (const exercise of candidate.routine.exercises) addMuscles(muscles, exercise);
    if (!muscles.size) return 1;
    const load = sum([...muscles].map(([muscle, weight]) => weight * (fatigue.get(muscle) ?? 0)));
    return Math.exp((-MODEL.recovery * load) / sum([...muscles.values()]));
  };

  const scored = open.map((candidate) => {
    const weekday = lift(candidate, 'onWeekday', 1 / 7) ** trainsToday;
    const time = lift(candidate, 'aroundNow', MODEL.hourFloor);
    return { candidate, weekday, time, score: next(candidate) * weekday * time * recovered(candidate) };
  });
  // Scores within a hair are a tie; definition order then decides.
  scored.sort((a, b) => (Math.abs(b.score - a.score) > 1e-9 ? b.score - a.score : a.candidate.order - b.candidate.order));
  const { candidate, weekday, time } = scored[0];
  const { routine, plan } = candidate;

  // --- The strongest reason that is plainly true of the user's history ---
  const own = sessions.filter((session) => session.candidate === candidate);
  if (!own.length) return { routine, plan, reason: { kind: 'new' } };
  const reasons: { strength: number; reason: SuggestionReason }[] = [];
  // After the last session itself, or else after the plan's last one when another session came in between.
  const ownPlan = groups.get(groupOf(candidate))!;
  const inPlan = ownPlan.sessions[ownPlan.sessions.length - 1].candidate;
  const previous = [
    { candidate: last.candidate, followers: followersOf(sessions, last.candidate) },
    { candidate: inPlan, followers: ownPlan.followers },
  ].find((entry) => entry.candidate !== candidate && isUsual(entry.followers, candidate));
  if (previous) {
    reasons.push({ strength: next(candidate) * open.length, reason: { kind: 'sequence', previous: previous.candidate.routine.name } });
  }
  if (own.filter((session) => session.onWeekday).length >= 2 && weekday > MODEL.clearLift) {
    reasons.push({ strength: weekday, reason: { kind: 'weekday' } });
  }
  const nearNow = own.filter((session) => (session.aroundNow ?? 0) >= 0.6);
  if (nearNow.length >= 2 && nearNow.length / own.length >= 0.6 && time > MODEL.clearLift) reasons.push({ strength: time, reason: { kind: 'time' } });
  reasons.sort((a, b) => b.strength - a.strength);
  return {
    routine,
    plan,
    reason: reasons[0]?.reason ?? { kind: 'due', days: calendarDaysBetween(own[own.length - 1].start, nowMs) },
  };
}
