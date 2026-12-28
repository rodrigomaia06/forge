import { formattingLocale } from '../../utils/dateFormatters';
import { ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Button,
  ForgeBottomSheet,
  ForgeBottomSheetHandle,
  ForgeCard,
  ForgeConfirmationDialog,
  ForgeDateTimePicker,
  ForgeBackButton,
  ForgeSheetHeader,
  ForgeSwitch,
  ForgeText as Text,
  lightHaptic,
  pressedFeedback,
} from '../../components/ui';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { typeScale } from '../../theme/tokens';
import type { WeekStartsOn } from '../../types';
import { useT } from '../../state/LanguageContext';

type DurationSheetView = 'settings' | 'date-picker' | 'time-picker';

export function WorkoutDurationSheet({
  visible,
  startedAt,
  automaticTracking,
  weekStartsOn,
  onClose,
  onAutomaticTrackingChange,
  onStartedAtChange,
  onResetStartTime,
}: {
  visible: boolean;
  startedAt: number;
  automaticTracking: boolean;
  weekStartsOn: WeekStartsOn;
  onClose: () => void;
  onAutomaticTrackingChange: (enabled: boolean) => void;
  onStartedAtChange: (startedAt: number) => void;
  onResetStartTime: () => void;
}) {
  const theme = useForgeTheme();
  const t = useT();
  const [view, setView] = useState<DurationSheetView>('settings');
  const [draftStartedAt, setDraftStartedAt] = useState(startedAt);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const started = new Date(startedAt);
  const date = formatDate(started);
  const time = formatTime(started);

  useEffect(() => {
    if (visible && view === 'settings') setDraftStartedAt(startedAt);
  }, [startedAt, view, visible]);

  const closeSheet = () => {
    setView('settings');
    setConfirmingReset(false);
    setDraftStartedAt(startedAt);
    onClose();
  };
  const openPicker = (nextView: Extract<DurationSheetView, 'date-picker' | 'time-picker'>) => {
    lightHaptic();
    setDraftStartedAt(startedAt);
    setView(nextView);
  };
  const discardPicker = () => {
    setDraftStartedAt(startedAt);
    setView('settings');
  };
  const savePicker = () => {
    onStartedAtChange(draftStartedAt);
    setView('settings');
  };

  return (
    <ForgeBottomSheet
      visible={visible}
      onClose={closeSheet}
      accessibilityLabel={t('live.closeDuration')}
      initialOffset={320}
      closeDistance={420}
      surfaceTestID="workout-duration-sheet-surface"
      style={styles.sheet}
    >
      {(close) => view === 'settings' ? (
        <>
          <ForgeBottomSheetHandle />
          <ForgeSheetHeader title={t('live.duration')} onClose={close} closeAccessibilityLabel={t('live.closeDuration')} />
          <ForgeCard variant="nested" size="compact" style={styles.settingsCard}>
            <View accessibilityLabel={t('live.startedAt', { date, time })} style={styles.startRow}>
              <Text style={[styles.rowLabel, { color: theme.textPrimary }]}>{t('live.startRow')}</Text>
              <View style={styles.startValues}>
                <Pressable accessibilityRole="button" accessibilityLabel={t('live.chooseStartDate')} onPress={() => openPicker('date-picker')} style={({ pressed }) => [styles.valueChip, { backgroundColor: theme.surfaceMuted }, pressed && pressedFeedback]}>
                  <Text style={[styles.valueText, { color: theme.textPrimary }]}>{date}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={t('live.chooseStartTime')} onPress={() => openPicker('time-picker')} style={({ pressed }) => [styles.valueChip, styles.timeChip, { backgroundColor: theme.surfaceMuted }, pressed && pressedFeedback]}>
                  <Text style={[styles.valueText, { color: theme.textPrimary }]}>{time}</Text>
                </Pressable>
              </View>
            </View>
            <View style={[styles.divider, { backgroundColor: theme.divider }]} />
            <Pressable
              accessibilityRole="switch"
              accessibilityLabel={t('live.automaticTracking')}
              accessibilityState={{ checked: automaticTracking }}
              aria-checked={automaticTracking}
              onPress={() => onAutomaticTrackingChange(!automaticTracking)}
              style={({ pressed }) => [styles.trackingRow, pressed && pressedFeedback]}
            >
              <Text style={[styles.rowLabel, { color: theme.textPrimary }]}>{t('live.automaticTracking')}</Text>
              <ForgeSwitch value={automaticTracking} testID="workout-duration-automatic-switch" />
            </Pressable>
          </ForgeCard>
          <Button accessibilityLabel={t('live.resetStartTime')} label={t('live.resetStartTime')} variant="outline" tone="destructive" onPress={() => setConfirmingReset(true)} style={styles.resetButton} />
          <ForgeConfirmationDialog
            visible={confirmingReset}
            title={t('live.resetStartTitle')}
            message={t('live.resetStartMessage')}
            cancelLabel={t('live.keepCurrentTime')}
            confirmLabel={t('live.resetStartTime')}
            onCancel={() => setConfirmingReset(false)}
            onConfirm={() => {
              setConfirmingReset(false);
              onResetStartTime();
            }}
            testID="reset-start-time-confirmation"
          />
        </>
      ) : (
        <>
          <ForgeBottomSheetHandle />
          <ForgeSheetHeader
            title={t(view === 'date-picker' ? 'live.startDate' : 'live.startTime')}
            onClose={close}
            closeAccessibilityLabel={t('live.closeDuration')}
            leading={<BackButton onPress={discardPicker} />}
          />
          <ForgeDateTimePicker
            mode={view === 'date-picker' ? 'date' : 'time'}
            value={new Date(draftStartedAt)}
            onChange={(next) => setDraftStartedAt(next.getTime())}
            weekStartsOn={weekStartsOn}
            testID={view === 'date-picker' ? 'workout-duration-date-picker' : 'workout-duration-time-picker'}
          />
          <Button accessibilityLabel={t('live.saveStartTime')} label={t('common.done')} onPress={savePicker} style={styles.doneButton} />
        </>
      )}
    </ForgeBottomSheet>
  );
}

function BackButton({ onPress }: { onPress: () => void }) {
  const t = useT();
  return <ForgeBackButton accessibilityLabel={t('live.backToDuration')} onPress={onPress} />;
}

function formatDate(value: Date): string {
  return value.toLocaleDateString(formattingLocale(), { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatTime(value: Date): string {
  return value.toLocaleTimeString(formattingLocale(), { hour: '2-digit', minute: '2-digit', hour12: false });
}

const styles = StyleSheet.create({
  sheet: { paddingBottom: 52, gap: 12 },
  settingsCard: { overflow: 'hidden', marginHorizontal: 20 },
  startRow: { minHeight: 62, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowLabel: { flex: 1, minWidth: 0, ...typeScale.body },
  startValues: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  valueChip: { minHeight: 44, paddingHorizontal: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  timeChip: { minWidth: 72 },
  valueText: { ...typeScale.supporting },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: 16 },
  trackingRow: { minHeight: 62, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  resetButton: { minHeight: 52, marginHorizontal: 20 },
  // Keep Done at the shared Button height rather than giving picker actions a local size.
  doneButton: { marginTop: 4, marginHorizontal: 20 },
});
