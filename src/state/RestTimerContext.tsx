import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { loadAppState, saveAppState } from '../data/appStateRepository';
import { subscribePersistenceReset } from '../data/persistenceLifecycle';

import { successHaptic } from '../components/ui/haptics';
import { useSettings } from './SettingsContext';
import { useWorkouts } from './WorkoutContext';
import { createRestNotificationQueue } from './restNotificationQueue';
import { syncRestTimerLiveActivity } from './restTimerLiveActivity';
import { adjustRestTimer } from '../domain/rest/restTimerAdjustment';
import { synchronizeNow } from '../domain/rest/synchronizedClock';
import { useT } from './LanguageContext';
import { currentTranslate } from '../i18n/translate';

const restTimerNotificationId = 'forge-rest-timer-complete';
// Android notification-channel sound/vibration are immutable once installed. A
// versioned ID ensures existing installs pick up changes after update — here the
// bundled Forge alarm (v2) and dropping the channel vibration (v3) so the alert's
// tactile feedback is owned solely by the restTimerHaptic-gated JS haptic, exactly
// like iOS (notification carries sound; successHaptic carries the buzz). Without
// this the channel buzzed on every alert even with haptics off, and double-buzzed
// alongside the JS haptic when on.
const restTimerAudibleChannelId = 'forge-rest-timer-audible-v3';
const restTimerAudibleLegacyChannelIds = ['forge-rest-timer-audible-v2'];
const restTimerSilentChannelId = 'forge-rest-timer-silent';
const unfinishedWorkoutReminderId = 'forge-unfinished-workout-reminder';
const restTimerStorageKey = '@forge/rest-timer-v1';
// This is the exact bundled rest alarm from the prior Forge app. Unlike the
// platform default it retains Forge's recognisable timer sound in native builds.
const restTimerSound = 'alarm.wav';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => ({
      // The active rest sheet already communicates completion. Keep foreground
      // feedback tactile/audible without layering a stock notification banner on it.
      shouldShowBanner: false,
      shouldShowList: false,
      shouldPlaySound: Boolean(notification.request.content.sound),
      shouldSetBadge: false,
    }),
  });
}

type RestAlertStatus = 'unknown' | 'allowed' | 'needs-permission' | 'denied' | 'unavailable';

export interface RestTimerContextValue {
  alertStatus: RestAlertStatus;
  alertSchedulingFailed: boolean;
  enableAlerts: () => void;
  endAt: number | null;
  duration: number;
  remaining: number;
  running: boolean;
  start: (duration: number) => void;
  adjust: (seconds: number) => void;
  stop: () => void;
  /** Mark real workout activity (e.g. a completed set) so the unfinished-workout
   * reminder is deferred even when the rest timer display is off. */
  noteActivity: () => void;
}

const RestTimerContext = createContext<RestTimerContextValue | null>(null);

function restDurationLabel(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes ? `${minutes}:${String(remainder).padStart(2, '0')}` : `${remainder}s`;
}

function restAlertPermissionStatus(permissions: Notifications.NotificationPermissionsStatus): RestAlertStatus {
  if (permissions.granted || permissions.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) {
    return 'allowed';
  }
  return permissions.status === 'undetermined' && permissions.canAskAgain ? 'needs-permission' : 'denied';
}

async function replaceRestTimerNotification(
  endAt: number | null,
  duration: number,
  soundEnabled: boolean,
  canSchedule: () => Promise<boolean>,
  isCurrent: () => boolean,
): Promise<void> {
  if (Platform.OS === 'web') return;
  await Notifications.cancelScheduledNotificationAsync(restTimerNotificationId);
  // Also clear any already-delivered "Rest complete" alert. Without this a new
  // rest schedules a fresh notification while the previous one still sits in the
  // tray, so the lock screen appears not to update after the first rest sounded.
  await Notifications.dismissNotificationAsync(restTimerNotificationId).catch(() => undefined);
  if (!endAt || endAt <= Date.now() || !isCurrent() || !(await canSchedule()) || !isCurrent() || endAt <= Date.now()) return;
  await Notifications.scheduleNotificationAsync({
    identifier: restTimerNotificationId,
    content: {
      title: currentTranslate()('notifications.restCompleteTitle'),
      body: currentTranslate()('notifications.restCompleteBody', { duration: restDurationLabel(duration) }),
      sound: soundEnabled ? restTimerSound : false,
      data: { forgeTimer: 'rest' },
      // Time Sensitive lets the end-of-rest alert break through Focus/Do Not
      // Disturb (not the ringer switch). It only takes effect with the
      // com.apple.developer.usernotifications.time-sensitive entitlement, which
      // a paid Apple signing carries; without it iOS delivers this as an
      // ordinary alert, so it is safe on the free-team sideload build.
      interruptionLevel: 'timeSensitive',
      // Android permits a semantic notification accent. iOS owns notification
      // chrome and consistently presents the Forge app icon instead.
      color: Platform.OS === 'android' ? '#C85C5C' : undefined,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(endAt),
      channelId: Platform.OS === 'android' ? (soundEnabled ? restTimerAudibleChannelId : restTimerSilentChannelId) : undefined,
    },
  });
  // The live during-rest countdown is owned by the native ForgeRestTimerLiveActivity
  // module on both platforms (ActivityKit on iOS, an ongoing chronometer
  // notification on Android) via syncRestTimerLiveActivity — not scheduled here.
}

async function replaceUnfinishedWorkoutReminder(
  startedAt: number | null,
  enabled: boolean,
  delaySeconds: number,
  canSchedule: () => Promise<boolean>,
  isCurrent: () => boolean,
): Promise<void> {
  if (Platform.OS === 'web') return;
  await Notifications.cancelScheduledNotificationAsync(unfinishedWorkoutReminderId);
  if (!enabled || startedAt == null || !isCurrent()) return;
  const reminderAt = startedAt + delaySeconds * 1000;
  if (reminderAt <= Date.now() || !(await canSchedule()) || !isCurrent() || reminderAt <= Date.now()) return;
  await Notifications.scheduleNotificationAsync({
    identifier: unfinishedWorkoutReminderId,
    content: { title: currentTranslate()('notifications.workoutOpenTitle'), body: currentTranslate()('notifications.workoutOpenBody'), sound: false, data: { forgeReminder: 'unfinished-workout' } },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(reminderAt),
      channelId: Platform.OS === 'android' ? restTimerSilentChannelId : undefined,
    },
  });
}

/**
 * One rest-timer owner for the workout screen, the Forge dock, and iOS/Android
 * local-notification handoff. The countdown remains timestamp-derived so it is
 * correct after a tab change or a foreground resume.
 */
export function RestTimerProvider({ children }: { children: React.ReactNode }) {
  const t = useT();
  const { preferences } = useSettings();
  // Only the workout's identity/start time matter here, so read those scalars
  // (stable across set-entry keystrokes) rather than the live workout object.
  const { activeWorkoutId, activeWorkoutStartedAt, activeWorkoutSetCount, ready: workoutsReady } = useWorkouts();
  const [endAt, setEndAt] = useState<number | null>(null);
  const [duration, setDuration] = useState(0);
  // The most recent set completion (rest-timer start) within this workout, used
  // to defer the unfinished-workout reminder while the session is active.
  const [activity, setActivity] = useState<{ workoutId: string; at: number } | null>(null);
  const lastActivityAt = activity?.workoutId === activeWorkoutId ? activity.at : 0;
  const [storageRevision, setStorageRevision] = useState(0);
  const [hydratedScope, setHydratedScope] = useState<{ workoutId: string | null; revision: number }>();
  const hydrated = workoutsReady && hydratedScope?.workoutId === activeWorkoutId &&
    hydratedScope.revision === storageRevision;
  const hydrationGeneration = useRef(0);
  const didNotifyCompletion = useRef(false);
  const [queueRestAlert] = useState(createRestNotificationQueue);
  const [queueReminder] = useState(createRestNotificationQueue);
  const [alertStatus, setAlertStatus] = useState<RestAlertStatus>(Platform.OS === 'web' ? 'unavailable' : 'unknown');
  const [restAlertFailed, setRestAlertFailed] = useState(false);
  const [reminderFailed, setReminderFailed] = useState(false);
  const alertSchedulingFailed = restAlertFailed || reminderFailed;
  const permissionRequest = useRef<Promise<boolean> | null>(null);
  const permissionPrompted = useRef(false);
  const channelSetup = useRef(Promise.resolve<unknown>(undefined));

  const readAlertPermission = useCallback(async () => {
    if (Platform.OS === 'web') return 'unavailable';
    const status = restAlertPermissionStatus(await Notifications.getPermissionsAsync());
    setAlertStatus(status);
    return status;
  }, []);
  const requestAlertPermission = useCallback((): Promise<boolean> => {
    if (permissionRequest.current) return permissionRequest.current;
    const request = (async () => {
      // Android 13 only prompts after the app has created a notification channel.
      await channelSetup.current;
      const status = await readAlertPermission();
      if (status === 'allowed') return true;
      if (status !== 'needs-permission' || permissionPrompted.current) return false;
      permissionPrompted.current = true;
      const result = await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: false, allowSound: true },
      });
      const next = restAlertPermissionStatus(result);
      setAlertStatus(next);
      return next === 'allowed';
    })().finally(() => { permissionRequest.current = null; });
    permissionRequest.current = request;
    return request;
  }, [readAlertPermission]);
  const enableAlerts = useCallback(() => {
    permissionPrompted.current = false;
    void requestAlertPermission().catch(() => setRestAlertFailed(true));
  }, [requestAlertPermission]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const refresh = () => { void readAlertPermission().catch(() => setAlertStatus('unknown')); };
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [readAlertPermission]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const audible = Notifications.setNotificationChannelAsync(restTimerAudibleChannelId, {
      name: t('notifications.restChannel'),
      importance: Notifications.AndroidImportance.HIGH,
      sound: restTimerSound,
      // No channel vibration: the completion haptic is fired from JS (successHaptic,
      // gated by restTimerHaptic) so Android matches iOS — sound here, buzz there.
      enableVibrate: false,
      vibrationPattern: null,
    }).catch(() => undefined);
    // Retire superseded channels so a stale, always-vibrating variant doesn't linger
    // in the system notification settings after an update.
    restTimerAudibleLegacyChannelIds.forEach((id) => {
      void Notifications.deleteNotificationChannelAsync(id).catch(() => undefined);
    });
    const silent = Notifications.setNotificationChannelAsync(restTimerSilentChannelId, {
      name: t('notifications.reminderChannel'),
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: null,
      vibrationPattern: [],
    }).catch(() => undefined);
    channelSetup.current = Promise.all([audible, silent]);
    // Setting an existing channel again renames it, so this follows the interface language.
  }, [t]);

  useEffect(() => subscribePersistenceReset(() => setStorageRevision(value => value + 1)), []);

  useEffect(() => {
    if (!workoutsReady) return;
    const generation = ++hydrationGeneration.current;
    const scope = { workoutId: activeWorkoutId, revision: storageRevision };
    if (!activeWorkoutId) {
      didNotifyCompletion.current = false;
      setEndAt(null);
      setDuration(0);
      setActivity(null);
      setHydratedScope(scope);
      return;
    }
    let mounted = true;
    const isCurrent = () => mounted && generation === hydrationGeneration.current;
    void loadAppState(restTimerStorageKey).then((raw) => {
      if (!isCurrent()) return;
      const saved = JSON.parse(raw ?? 'null') as {
        workoutId?: unknown; endAt?: unknown; duration?: unknown; lastActivityAt?: unknown;
      } | null;
      const matches = saved?.workoutId === activeWorkoutId;
      const savedEndAt = matches && typeof saved.endAt === 'number' && Number.isFinite(saved.endAt) ? saved.endAt : null;
      const savedDuration = matches && typeof saved.duration === 'number' && Number.isFinite(saved.duration) && saved.duration > 0
        ? saved.duration : 0;
      const savedActivityAt = matches && typeof saved.lastActivityAt === 'number' && Number.isFinite(saved.lastActivityAt)
        ? saved.lastActivityAt : 0;
      didNotifyCompletion.current = Boolean(savedEndAt && savedEndAt <= Date.now());
      setEndAt(savedDuration ? savedEndAt : null);
      setDuration(savedDuration);
      setActivity((current) => current?.workoutId === activeWorkoutId && current.at > savedActivityAt
        ? current : { workoutId: activeWorkoutId, at: savedActivityAt });
      setHydratedScope(scope);
    }).catch(() => {
      if (!isCurrent()) return;
      didNotifyCompletion.current = false;
      setEndAt(null);
      setDuration(0);
      setHydratedScope(scope);
    });
    return () => { mounted = false; };
  }, [activeWorkoutId, workoutsReady, storageRevision]);

  useEffect(() => {
    if (!hydrated) return;
    const snapshot = activeWorkoutId ? JSON.stringify({ workoutId: activeWorkoutId, endAt, duration, lastActivityAt }) : null;
    void saveAppState(restTimerStorageKey, snapshot).catch(() => undefined);
  }, [activeWorkoutId, duration, endAt, hydrated, lastActivityAt]);

  useEffect(() => {
    if (!hydrated || !endAt) return undefined;
    const timeout = setTimeout(() => {
      if (!didNotifyCompletion.current) {
        didNotifyCompletion.current = true;
        if (preferences.restTimerHaptic && AppState.currentState === 'active') successHaptic();
      }
      if (!preferences.keepRestTimerRunning) setEndAt(null);
    }, Math.max(0, endAt - Date.now()));
    return () => clearTimeout(timeout);
  }, [endAt, hydrated, preferences.keepRestTimerRunning, preferences.restTimerHaptic]);

  // Keep the system-owned end alert synchronized with every timer or
  // preference change. This also immediately removes it when the user hides
  // the rest timer, as the prior iPhone implementation did.
  useEffect(() => {
    // At expiry leave the already-due notification alone: cancelling it in
    // the same tick can race iOS/Android's sound and lock-screen delivery.
    if (!hydrated || (endAt && endAt <= Date.now() && didNotifyCompletion.current) || (!endAt && didNotifyCompletion.current)) return;
    queueRestAlert(async (isCurrent) => {
      const scheduledEnd = preferences.showRestTimer ? endAt : null;
      await replaceRestTimerNotification(scheduledEnd, duration, preferences.restTimerSound, requestAlertPermission, isCurrent);
      if (isCurrent()) setRestAlertFailed(false);
    }, () => setRestAlertFailed(true));
  }, [alertStatus, duration, endAt, hydrated, preferences.restTimerSound, preferences.showRestTimer, queueRestAlert, requestAlertPermission, t]);

  // General reminders are one durable local notification, not an in-app timer.
  // Its trigger only depends on the workout's identity/start time, so ordinary
  // set and value edits (which produce a new workout object every keystroke)
  // must not reschedule it. It is removed as soon as the workout is finished or
  // discarded (identity clears), and rescheduled when the start time is edited.
  useEffect(() => {
    if (!hydrated) return;
    // Count the delay from the last set completion when the user has been
    // active, so the reminder only fires after a genuine lull. Its scoped
    // activity marker follows the workout across reopen, including when rest is disabled.
    // An empty session (no sets logged yet) isn't worth a reminder — only nag
    // once the workout actually has something in it.
    const remindFrom = activeWorkoutStartedAt && activeWorkoutSetCount > 0
      ? Math.max(activeWorkoutStartedAt, lastActivityAt)
      : null;
    queueReminder(async (isCurrent) => {
      await replaceUnfinishedWorkoutReminder(
        remindFrom,
        preferences.unfinishedWorkoutReminderEnabled,
        preferences.unfinishedWorkoutReminderDelay,
        requestAlertPermission,
        isCurrent,
      );
      if (isCurrent()) setReminderFailed(false);
    }, () => setReminderFailed(true));
  }, [activeWorkoutId, activeWorkoutStartedAt, activeWorkoutSetCount, alertStatus, hydrated, lastActivityAt, preferences.unfinishedWorkoutReminderDelay, preferences.unfinishedWorkoutReminderEnabled, queueReminder, requestAlertPermission, t]);

  // The app is in front of the user, so any delivered timer/reminder alert is
  // stale. Clear them on foreground and keep at most the one still-scheduled
  // rest alert. This is the only place delivered notifications are dismissed.
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    let restDismissTimer: ReturnType<typeof setTimeout> | null = null;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void Notifications.dismissNotificationAsync(unfinishedWorkoutReminderId).catch(() => undefined);
      // If the user unlocks at the exact moment rest completes, dismissing the
      // alert in the same instant can cut its sound short. Clear it a beat later
      // so the completion sound always finishes playing.
      if (restDismissTimer) clearTimeout(restDismissTimer);
      restDismissTimer = setTimeout(() => {
        void Notifications.dismissNotificationAsync(restTimerNotificationId).catch(() => undefined);
      }, 1200);
    });
    return () => {
      if (restDismissTimer) clearTimeout(restDismissTimer);
      subscription.remove();
    };
  }, []);

  // ActivityKit is a secondary presentation of the same timestamp state. It
  // deliberately receives updates only for semantic timer changes, never from
  // the once-per-second React display components.
  useEffect(() => {
    if (!hydrated) return;
    void syncRestTimerLiveActivity({
      endAt: preferences.showRestTimer ? endAt : null,
      duration,
      keepRunning: preferences.keepRestTimerRunning,
    }).catch(() => undefined);
  }, [duration, endAt, hydrated, preferences.keepRestTimerRunning, preferences.showRestTimer, t]);

  const start = useCallback((nextDuration: number): void => {
    if (!activeWorkoutId || !Number.isFinite(nextDuration)) return;
    const safeDuration = Math.max(1, Math.round(nextDuration));
    const startedAt = synchronizeNow();
    const nextEndAt = startedAt + safeDuration * 1000;
    // A rest timer starts when a set is completed — real workout activity.
    // Push the unfinished-workout reminder out from here so it only fires after
    // an actual lull, not a fixed delay from when the workout began.
    setActivity({ workoutId: activeWorkoutId, at: startedAt });
    didNotifyCompletion.current = false;
    // A direct user/completion transition always wins over an in-flight disk
    // read for this workout.
    hydrationGeneration.current += 1;
    setHydratedScope({ workoutId: activeWorkoutId, revision: storageRevision });
    setDuration(safeDuration);
    setEndAt(nextEndAt);
  }, [activeWorkoutId, storageRevision]);

  const adjust = useCallback((seconds: number): void => {
    const adjustedAt = synchronizeNow();
    const next = adjustRestTimer({ duration, endAt, seconds, now: adjustedAt });
    if ((next.endAt ?? adjustedAt) > adjustedAt) didNotifyCompletion.current = false;
    setDuration(next.duration);
    setEndAt(next.endAt);
  }, [duration, endAt]);

  const stop = useCallback((): void => {
    didNotifyCompletion.current = false;
    setEndAt(null);
  }, []);

  // Advance the activity marker without touching the timer, so the
  // unfinished-workout reminder is pushed out on every completed set even when
  // the visible rest timer is disabled (start() otherwise owns this bump).
  const noteActivity = useCallback((): void => {
    if (activeWorkoutId) setActivity({ workoutId: activeWorkoutId, at: synchronizeNow() });
  }, [activeWorkoutId]);

  useEffect(() => {
    if (!preferences.showRestTimer && endAt) stop();
  }, [endAt, preferences.showRestTimer, stop]);

  const visibleEndAt = hydrated ? endAt : null;
  const rawRemaining = visibleEndAt ? Math.ceil((visibleEndAt - Date.now()) / 1000) : 0;
  const remaining = visibleEndAt ? (preferences.keepRestTimerRunning ? rawRemaining : Math.max(0, rawRemaining)) : 0;
  const running = Boolean(visibleEndAt && (rawRemaining > 0 || preferences.keepRestTimerRunning));
  const value = useMemo<RestTimerContextValue>(() => ({
    alertStatus,
    alertSchedulingFailed,
    enableAlerts,
    endAt: visibleEndAt,
    duration: hydrated ? duration : 0,
    remaining,
    running,
    start,
    adjust,
    stop,
    noteActivity,
  }), [adjust, alertSchedulingFailed, alertStatus, duration, enableAlerts, hydrated, noteActivity, remaining, running, start, stop, visibleEndAt]);

  return <RestTimerContext.Provider value={value}>{children}</RestTimerContext.Provider>;
}

export function useRestTimer(): RestTimerContextValue {
  const context = useContext(RestTimerContext);
  if (!context) throw new Error('useRestTimer must be used inside RestTimerProvider.');
  return context;
}
