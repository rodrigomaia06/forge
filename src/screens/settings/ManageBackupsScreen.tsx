import { formattingLocale } from '../../utils/dateFormatters';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppScreen, ForgeBottomSheet, ForgeBottomSheetDragArea, ForgeBottomSheetHandle, ForgeConfirmationDialog, ForgeSheetHeader, ForgeSheetScrollView, ForgeText as Text, Icon, lightHaptic, pressedFeedback, useAfterSheetClose } from '../../components/ui';
import { ForgeHoldButton } from '../../components/ui/ForgeHoldButton';
import { pickedBackupDate } from '../../data/snapshots/snapshotCore';
import { formatNumber, withUnit } from '../../utils/numberFormat';
import { ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import { useThemedStyles } from '../../theme/useThemedStyles';
import type { ForgeTheme } from '../../types';
import { downloadBackup, listBackups, restoreBackup, restoreBackupFile, type BackupEntry as Backup } from '../../data/snapshotRepository';
import { notifyPersistenceReset } from '../../data/persistenceLifecycle';
import { pickSqliteBackup, type BackupInspection } from '../../data/backupRepository';
import { localDataErrorMessage } from './SettingsDestinationScreen';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { typeScale } from '../../theme/tokens';
import type { RootStackParamList } from '../../types';
import { useSettings } from '../../state/SettingsContext';
import { usePlans } from '../../state/PlansContext';
import { useWorkouts } from '../../state/WorkoutContext';
import { useExerciseCatalog } from '../../state/ExerciseCatalogContext';
import { useRestTimer } from '../../state/RestTimerContext';
import { SettingsDetailHeader } from './SettingsScreenChrome';
import { SettingsRow, SettingsSection, settingsLayout } from './SettingsRow';
import { currentTranslate } from '../../i18n/translate';
import { useT } from '../../state/LanguageContext';

type Props = NativeStackScreenProps<RootStackParamList, 'ManageBackups'>;

const TRIGGER_KEY = {
  auto: 'triggerWeekly',
  manual: 'triggerManual',
  'pre-restore': 'triggerBeforeRestore',
} as const satisfies Record<Backup['trigger'], string>;

function snapshotTitle(listing: Backup): string {
  return new Date(listing.createdAt).toLocaleString(formattingLocale(), { dateStyle: 'medium', timeStyle: 'short' });
}

function snapshotDate(listing: Backup): string {
  return new Date(listing.createdAt).toLocaleString(formattingLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function snapshotWhere(listing: Backup): string {
  const t = currentTranslate();
  return listing.file && listing.cloudId ? t('dataTransfer.wherePhoneAndCloud') : listing.cloudId ? 'iCloud' : t('dataTransfer.wherePhone');
}

/** Counts are known for iCloud backups; phone files are checked when restored. */
function snapshotCounts(listing: Backup): string {
  if (!listing.counts) return '';
  const t = currentTranslate();
  return ` (${t('dataTransfer.workoutsPhrase', { count: listing.counts.workouts })}, ${t('dataTransfer.plansPhrase', { count: listing.counts.plans })})`;
}

/** One backup, like a file list entry: where it lives, type, date and size of the data, then its actions. */
function BackupEntry({
  listing,
  last,
  disabled,
  onDownload,
  onRestore,
  index,
}: {
  listing: Backup;
  last: boolean;
  disabled: boolean;
  onDownload: () => void;
  onRestore: () => void;
  index: number;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createEntryStyles);
  const t = useT();
  const trigger = t(`dataTransfer.${TRIGGER_KEY[listing.trigger]}`);
  const label = `${trigger}, ${snapshotTitle(listing)}`;
  return (
    <View style={styles.entry} testID={`backup-snapshot-${index}`} accessibilityLabel={`${label}, ${snapshotWhere(listing)}`}>
      <View style={styles.tile}>
        <Icon name={listing.file ? 'device-mobile' : 'cloud'} size={20} color={theme.textPrimary} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.title} numberOfLines={1}>{trigger}</Text>
        <Text style={styles.meta} numberOfLines={1}>{snapshotDate(listing)}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('dataTransfer.downloadBackup', { backup: label })}
        disabled={disabled}
        hitSlop={4}
        onPress={() => { lightHaptic(); onDownload(); }}
        style={({ pressed }) => [styles.action, pressed && pressedFeedback]}
        testID={`backup-snapshot-download-${index}`}
      >
        <Icon name="download" size={20} color={theme.textPrimary} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('dataTransfer.restoreBackup', { backup: label })}
        disabled={disabled}
        hitSlop={4}
        onPress={() => { lightHaptic(); onRestore(); }}
        style={({ pressed }) => [styles.action, pressed && pressedFeedback]}
        testID={`backup-snapshot-restore-${index}`}
      >
        <Icon name="restore" size={20} color={theme.textPrimary} />
      </Pressable>
      {last ? null : <View style={[styles.divider, { backgroundColor: theme.divider }]} />}
    </View>
  );
}

function createEntryStyles(theme: ForgeTheme) {
  return StyleSheet.create({
    entry: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingHorizontal: 14, paddingVertical: 10 },
    tile: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.surfaceInset },
    copy: { flex: 1, minWidth: 0, gap: 2 },
    title: { ...typeScale.body, fontFamily: typeScale.cardTitle.fontFamily, color: theme.textPrimary },
    meta: { ...typeScale.supporting, color: theme.textSecondary },
    action: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.surfaceInset },
    divider: { position: 'absolute', left: 64, right: 14, bottom: 0, height: StyleSheet.hairlineWidth },
  });
}

function formatSize(bytes: number): string {
  return bytes < 1e6 ? withUnit(formatNumber(Math.max(1, Math.round(bytes / 1e3)), 0), 'kB') : withUnit(formatNumber(bytes / 1e6, 1), 'MB');
}

/** What is known about the backup about to be restored, one fact a line. */
function backupDetails(listing: Backup | null, file: BackupInspection | null): string[] {
  const t = currentTranslate();
  const date = (iso: string) => new Date(iso).toLocaleString(formattingLocale(), { dateStyle: 'medium', timeStyle: 'short' });
  if (listing) {
    return [
      date(listing.createdAt),
      `${t(`dataTransfer.${TRIGGER_KEY[listing.trigger]}`)}, ${snapshotWhere(listing)}`,
      ...(listing.counts ? [
        t('dataTransfer.workoutsPhrase', { count: listing.counts.workouts }),
        t('dataTransfer.plansPhrase', { count: listing.counts.plans }),
      ] : []),
    ];
  }
  if (!file) return [];
  const made = pickedBackupDate(file.fileName, file.modifiedAt);
  return [
    ...(made ? [date(made)] : []),
    formatSize(file.bytes.byteLength),
    t('dataTransfer.completedWorkoutsPhrase', { count: file.workoutCount }),
    t('dataTransfer.plansPhrase', { count: file.planCount }),
    t('dataTransfer.customExercisesPhrase', { count: file.customExerciseCount }),
  ];
}

export function ManageBackupsScreen({ navigation }: Props) {
  const theme = useForgeTheme();
  const t = useT();
  const { bottom: bottomInset } = useSafeAreaInsets();
  const [headerElevated, setHeaderElevated] = React.useState(false);
  const [listings, setListings] = React.useState<Backup[] | null>(null);
  const [confirmRestore, setConfirmRestore] = React.useState<Backup | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [fileRestore, setFileRestore] = React.useState<BackupInspection | null>(null);
  const [notice, setNotice] = React.useState<{ title: string; message: string; tone?: 'neutral' | 'success' } | null>(null);
  const { reload: reloadSettings } = useSettings();
  const { reload: reloadPlans } = usePlans();
  const { reload: reloadWorkouts } = useWorkouts();
  const { reload: reloadExercises } = useExerciseCatalog();
  const { stop: stopRestTimer } = useRestTimer();

  /** The accessible stand-in for holding: the sheet's button was activated, so it asks instead. */
  const [asking, setAsking] = React.useState(false);
  const [restoreError, setRestoreError] = React.useState<string | null>(null);
  const [sheetBody, setSheetBody] = React.useState({ height: 0, content: 0 });
  // The result is presented only after the restore sheet has fully closed.
  const { runAfterClose, onClosed: onSheetClosed } = useAfterSheetClose();

  const load = React.useCallback(() => {
    void listBackups()
      .then(setListings)
      .catch(() => setListings([]));
  }, []);
  React.useEffect(load, [load]);

  const run = async (work: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      setNotice({ title: t('dataTransfer.actionFailedTitle'), message: localDataErrorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const closeSheet = (): void => {
    setConfirmRestore(null);
    setFileRestore(null);
    setAsking(false);
    setRestoreError(null);
  };

  /** Restores with the sheet still open, so progress and a failure show where the button was held. */
  const runRestore = (work: () => Promise<void>, done: () => void): void => {
    if (busy) return;
    setAsking(false);
    setRestoreError(null);
    setBusy(true);
    void (async () => {
      try {
        stopRestTimer();
        await work();
        await reloadAll();
        load();
        runAfterClose(done);
        closeSheet();
      } catch (error) {
        setRestoreError(localDataErrorMessage(error));
      } finally {
        setBusy(false);
      }
    })();
  };

  const restore = (listing: Backup): void => {
    runRestore(() => restoreBackup(listing), () => {
      setNotice({
        title: t('dataTransfer.backupRestoredTitle'),
        message: t('dataTransfer.restoredMessage', { date: snapshotTitle(listing) }),
        tone: 'success',
      });
    });
  };

  const reloadAll = async (): Promise<void> => {
    await Promise.all([reloadSettings(), reloadPlans(), reloadWorkouts(), reloadExercises()]);
    notifyPersistenceReset();
  };

  // The document picker can take any amount of time (and may never resolve when
  // dismissed on some platforms), so it never holds the busy lock.
  const pickFile = (): void => {
    if (busy) return;
    void pickSqliteBackup()
      .then((inspection) => { if (inspection) setFileRestore(inspection); })
      .catch((error: unknown) => setNotice({ title: t('dataTransfer.couldNotOpenFile'), message: localDataErrorMessage(error) }));
  };

  const restoreFile = (inspection: BackupInspection): void => {
    runRestore(() => restoreBackupFile(inspection), () => {
      setNotice({
        title: t('dataTransfer.backupRestoredTitle'),
        message: t('dataTransfer.restoredFileMessage', {
          workouts: t('dataTransfer.workoutsPhrase', { count: inspection.workoutCount }),
          plans: t('dataTransfer.plansPhrase', { count: inspection.planCount }),
          exercises: t('dataTransfer.customExercisesPhrase', { count: inspection.customExerciseCount }),
        }),
        tone: 'success',
      });
    });
  };

  return (
    <AppScreen edges={['top']} backgroundColor={theme.background}>
      <View style={[styles.screen, { backgroundColor: theme.background }]}>
        <SettingsDetailHeader title={t('dataTransfer.manageBackups')} navigation={navigation} elevated={headerElevated} />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: settingsLayout.contentBottom + bottomInset }]}
          showsVerticalScrollIndicator={false}
          onScroll={(event) => setHeaderElevated(event.nativeEvent.contentOffset.y > 1)}
          scrollEventThrottle={16}
        >
          <SettingsSection>
            <SettingsRow
              title={t('dataTransfer.restoreFromFile')}
              subtitle={t('dataTransfer.restoreFromFileDetail')}
              icon="database-import"
              disabled={busy}
              onPress={pickFile}
              testID="restore-backup-file"
            />
          </SettingsSection>
          {listings === null ? (
            <Text style={[styles.note, { color: theme.textSecondary }]}>{t('dataTransfer.loadingBackups')}</Text>
          ) : listings.length === 0 ? (
            <Text style={[styles.note, { color: theme.textSecondary }]}>{t('dataTransfer.noBackups')}</Text>
          ) : (
            <SettingsSection
              title={t('dataTransfer.keptBackups')}
              icon="history"
              info={[t('dataTransfer.keptAll'), t('dataTransfer.keptWeekly'), t('dataTransfer.keptMonthly'), t('dataTransfer.keptDownload')]}
            >
              {listings.map((listing, index) => (
                <BackupEntry
                  key={listing.id}
                  listing={listing}
                  index={index}
                  last={index === listings.length - 1}
                  disabled={busy}
                  onDownload={() => void run(() => downloadBackup(listing))}
                  onRestore={() => setConfirmRestore(listing)}
                />
              ))}
            </SettingsSection>
          )}
          {busy ? <Text style={[styles.note, { color: theme.textSecondary }]}>{t('dataTransfer.working')}</Text> : null}
        </ScrollView>
      </View>
      <ForgeBottomSheet
        visible={Boolean(confirmRestore || fileRestore)}
        accessibilityLabel={t('common.closeNamed', { name: t('dataTransfer.restoreBackupAction') })}
        onClose={closeSheet}
        onBeforeClose={() => !busy}
        onClosed={onSheetClosed}
        testID="restore-backup-sheet"
        overlay={asking && confirmRestore ? (
          <ForgeConfirmationDialog
            visible
            presentation="embedded"
            title={t('dataTransfer.replaceAllTitle')}
            message={t('dataTransfer.restoreConfirmMessage', { date: snapshotTitle(confirmRestore), counts: snapshotCounts(confirmRestore) })}
            cancelLabel={t('dataTransfer.keepCurrentData')}
            confirmLabel={t('dataTransfer.restore')}
            confirmTone="destructive"
            onCancel={() => setAsking(false)}
            onConfirm={() => restore(confirmRestore)}
            testID="restore-snapshot-confirmation"
          />
        ) : asking && fileRestore ? (
          <ForgeConfirmationDialog
            visible
            presentation="embedded"
            title={t('dataTransfer.replaceAllTitle')}
            message={t('dataTransfer.fileConfirmMessage', {
              workouts: t('dataTransfer.completedWorkoutsPhrase', { count: fileRestore.workoutCount }),
              plans: t('dataTransfer.plansPhrase', { count: fileRestore.planCount }),
              exercises: t('dataTransfer.customExercisesPhrase', { count: fileRestore.customExerciseCount }),
            })}
            cancelLabel={t('dataTransfer.keepCurrentData')}
            confirmLabel={t('dataTransfer.restore')}
            confirmTone="destructive"
            onCancel={() => setAsking(false)}
            onConfirm={() => restoreFile(fileRestore)}
            testID="restore-sqlite-confirmation"
          />
        ) : undefined}
      >
        {(close) => (
          <>
            <ForgeBottomSheetHandle />
            <ForgeSheetHeader title={t('dataTransfer.restoreBackupAction')} onClose={close} />
            {/* Scrolls only with very large text. The button stays outside every drag area, which would take over a
                finger that drifts while holding. */}
            <ForgeSheetScrollView
              dragToDismiss={false}
              onLayout={(event) => { const height = event.nativeEvent.layout.height; setSheetBody((body) => ({ ...body, height })); }}
              onContentSizeChange={(_, content) => setSheetBody((body) => ({ ...body, content }))}
              contentContainerStyle={[styles.sheetBody, { paddingBottom: 16 + bottomInset }]}
            >
              <ForgeBottomSheetDragArea enabled={sheetBody.content <= sheetBody.height + 1}>
                <View style={styles.details} testID="restore-backup-details">
                  {backupDetails(confirmRestore, fileRestore).map((line, index) => (
                    <Text key={line + index} style={[styles.detail, { color: index === 0 ? theme.textPrimary : theme.textSecondary }]}>{line}</Text>
                  ))}
                </View>
                <Text style={[styles.note, { color: theme.textSecondary }]}>{t('dataTransfer.restoreReplaces')}</Text>
              </ForgeBottomSheetDragArea>
              {restoreError ? (
                <Text accessibilityRole="alert" style={[styles.note, { color: theme.textDestructive }]}>{restoreError}</Text>
              ) : null}
              <ForgeHoldButton
                label={t('dataTransfer.restoreBackupAction')}
                holdingLabel={t('dataTransfer.keepHoldingRestore')}
                tapHint={t('dataTransfer.holdToRestore')}
                onHold={() => (confirmRestore ? restore(confirmRestore) : fileRestore ? restoreFile(fileRestore) : undefined)}
                onActivate={() => setAsking(true)}
                busy={busy}
                testID="restore-backup-hold"
              />
            </ForgeSheetScrollView>
          </>
        )}
      </ForgeBottomSheet>
      <ForgeConfirmationDialog
        visible={Boolean(notice)}
        title={notice?.title ?? ''}
        message={notice?.message ?? ''}
        cancelLabel={t('common.ok')}
        confirmLabel={t('common.ok')}
        confirmTone={notice?.tone ?? 'neutral'}
        showCancel={false}
        onCancel={() => setNotice(null)}
        onConfirm={() => setNotice(null)}
        testID="manage-backups-notice"
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: settingsLayout.screenPadding, paddingTop: settingsLayout.contentTop, gap: settingsLayout.sectionGap },
  note: { ...typeScale.supporting, textAlign: 'center' },
  details: { alignItems: 'center', gap: 4, paddingBottom: 12 },
  detail: { ...typeScale.body, textAlign: 'center' },
  sheetBody: { gap: 12, paddingHorizontal: 20, paddingTop: 8 },
});
