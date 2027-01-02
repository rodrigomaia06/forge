import { restTimerColors } from '../../theme/tokens';
import React, { useEffect } from 'react';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { View } from 'react-native';
import { Button, ForgeBottomSheet, ForgeRollingNumber, ForgeBottomSheetHandle, ForgeDurationWheel, ForgeSheetHeader, ForgeText as Text, Icon } from '../../components/ui';
import { useForgeReducedMotion } from '../../theme/motion';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { createActiveWorkoutStyles } from './activeWorkoutStyles';
import { formatRest } from './activeWorkoutFormatters';
import type { RestTimerSheetProps } from './activeWorkoutTypes';
import { restTimerPhase, restTimerProgress } from '../../domain/rest/restTimerProgress';
import { useSynchronizedNow } from '../../domain/rest/synchronizedClock';
import { useT } from '../../state/LanguageContext';

export function RestTimerIndicator({
  remaining,
  duration,
  running,
  endAt,
  onRemainingChange,
}: {
  remaining: number;
  duration: number;
  running: boolean;
  endAt?: number | null;
  onRemainingChange?: (remaining: number) => void;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createActiveWorkoutStyles);
  const liveRemaining = useLiveRemaining(endAt, remaining);
  useEffect(() => { onRemainingChange?.(liveRemaining); }, [liveRemaining, onRemainingChange]);
  const phase = restTimerPhase(liveRemaining, duration);
  const contentColor = !running ? theme.ink : phase === 'overdue'
    ? restTimerColors.overdue : phase === 'warning' ? restTimerColors.warning : theme.ink;

  return (
    <View style={styles.timerIndicator}>
      <Icon name="stopwatch-outline" size={22} color={contentColor} />
      {running && (
        <ForgeRollingNumber style={[styles.restValue, { color: contentColor }]} value={formatRest(liveRemaining)} />
      )}
    </View>
  );
}

export function RestTimerSheet({
  visible,
  selectedDuration,
  endAt,
  remaining,
  duration,
  running,
  onClose,
  onSelect,
  onStart,
  onAdjust,
  onStop,
}: RestTimerSheetProps) {
  const t = useT();
  const styles = useThemedStyles(createActiveWorkoutStyles);
  return (
    <ForgeBottomSheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={t('live.closeRestTimer')}
      initialOffset={420}
      closeDistance={520}
      dismissThreshold={260}
      backdropTestID="rest-timer-backdrop"
      surfaceTestID="rest-timer-sheet-surface"
      style={[styles.restTimerSheet, running ? styles.restTimerSheetActive : styles.restTimerSheetPicker]}
    >{(closeSheet) => <>
          <ForgeBottomSheetHandle />
          <ForgeSheetHeader
            title={t('live.restTimer')}
            onClose={closeSheet}
            closeAccessibilityLabel={t('live.closeRestTimer')}
            closePosition="left"
            trailing={running ? undefined : (
              <Button
                accessibilityLabel={t('live.startRestTimer')}
                label={t('live.start')}
                variant="primary"
                haptic="none"
                onPress={onStart}
                style={styles.restStartAction}
              />
            )}
          />
          {running ? (
            <ActiveRestTimer
              remaining={remaining}
              duration={duration}
              endAt={endAt}
              onAdjust={onAdjust}
              onStop={() => {
                onStop();
                closeSheet();
              }}
            />
          ) : (
            <ForgeDurationWheel selectedDuration={selectedDuration} onSelect={onSelect} />
          )}
    </>}</ForgeBottomSheet>
  );
}

function ActiveRestTimer({
  remaining,
  duration,
  endAt,
  onAdjust,
  onStop,
}: {
  remaining: number;
  duration: number;
  endAt: number | null;
  onAdjust: (amount: number) => void;
  onStop: () => void;
}) {
  const theme = useForgeTheme();
  const t = useT();
  const styles = useThemedStyles(createActiveWorkoutStyles);
  const liveRemaining = useLiveRemaining(endAt, remaining);
  const isOverdue = liveRemaining < 0;
  const phase = restTimerPhase(liveRemaining, duration);
  const stateColor = phase === 'overdue' ? restTimerColors.overdue : phase === 'warning' ? restTimerColors.warning : theme.selectionIndicator;

  return (
    <View style={styles.activeRestTimer}>
      <View style={styles.restTimeDisplay}>
        <ForgeRollingNumber
          testID="rest-timer-value"
          style={[styles.restTimeValue, { color: stateColor }]}
          value={isOverdue ? `+${formatRest(liveRemaining)}` : formatRest(liveRemaining)}
        />
        <Text style={[styles.restTimeCaption, isOverdue && { color: stateColor }]}>
          {t(isOverdue ? 'live.restExceeded' : 'live.remaining')}
        </Text>
      </View>
      <View
        testID="rest-timer-progress-track"
        accessibilityRole="progressbar"
        accessibilityLabel={t('live.restProgress')}
        accessibilityValue={{ min: 0, max: Math.max(duration, 1), now: Math.max(0, liveRemaining) }}
        style={[styles.restProgressTrack, { backgroundColor: theme.surfaceMuted }]}
      >
        <RestProgressFill endAt={endAt} remaining={liveRemaining} duration={duration} color={stateColor} />
      </View>
      <View style={styles.restQuickActions}>
        {isOverdue ? (
          <>
            <Button
              accessibilityLabel={t('live.extendRest', { count: 10 })}
              label={`+${t('live.secondsShort', { count: 10 })}`}
              variant="outline"
              haptic="none"
              onPress={() => onAdjust(10)}
              style={styles.restQuickButton}
            />
            <Button
              accessibilityLabel={t('live.extendRest', { count: 30 })}
              label={`+${t('live.secondsShort', { count: 30 })}`}
              variant="outline"
              haptic="none"
              onPress={() => onAdjust(30)}
              style={styles.restQuickButton}
            />
          </>
        ) : (
          <>
            <Button
              accessibilityLabel={t('live.decreaseRest', { count: 10 })}
              label={`−${t('live.secondsShort', { count: 10 })}`}
              variant="outline"
              haptic="none"
              onPress={() => onAdjust(-10)}
              style={styles.restQuickButton}
            />
            <Button
              accessibilityLabel={t('live.increaseRest', { count: 10 })}
              label={`+${t('live.secondsShort', { count: 10 })}`}
              variant="outline"
              haptic="none"
              onPress={() => onAdjust(10)}
              style={styles.restQuickButton}
            />
          </>
        )}
      </View>
      <Button
        accessibilityLabel={t('live.stopRestTimer')}
        label={t('live.stopTimer')}
        variant="outline"
        tone="destructive"
        haptic="none"
        onPress={onStop}
        style={styles.restStopButton}
      />
    </View>
  );
}

/**
 * The bar empties evenly on the UI thread. Each second's tick places it again from the clock, so it
 * is right after the background or an adjustment. Reduce Motion keeps the per-second steps.
 */
function RestProgressFill({
  endAt,
  remaining,
  duration,
  color,
}: {
  endAt: number | null;
  remaining: number;
  duration: number;
  color: string;
}) {
  const styles = useThemedStyles(createActiveWorkoutStyles);
  const reducedMotion = useForgeReducedMotion();
  const progress = useSharedValue(restTimerProgress(remaining, duration));
  useEffect(() => {
    const left = endAt ? endAt - Date.now() : 0;
    const smooth = !reducedMotion && left > 0;
    cancelAnimation(progress);
    progress.set(restTimerProgress(smooth ? left / 1000 : remaining, duration));
    if (smooth) progress.set(withTiming(0, { duration: left, easing: Easing.linear }));
  }, [duration, endAt, progress, reducedMotion, remaining]);
  const width = useAnimatedStyle(() => ({ width: `${progress.get() * 100}%` }));
  return (
    <Animated.View
      testID="rest-timer-progress-fill"
      style={[styles.restProgressFill, { backgroundColor: color }, width]}
    />
  );
}

/** The per-second heartbeat belongs only to timer visuals, never the workout screen. */
function useLiveRemaining(endAt: number | null | undefined, fallback: number): number {
  const now = useSynchronizedNow();
  return endAt ? Math.ceil((endAt - now) / 1000) : fallback;
}

