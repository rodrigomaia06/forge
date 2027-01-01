import { formattingLocale } from '../../utils/dateFormatters';
import appConfig from '../../../app.json';
import { CompletionCheck } from '../activeWorkout/CompletionCheck';
import { subscribePersistenceReset } from '../../data/persistenceLifecycle';
import { ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React from 'react';
import { Image, Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { setPendingImport } from '../../state/pendingImport';
import { setPendingConflict } from '../../state/pendingConflict';
import * as Clipboard from 'expo-clipboard';
import { AppScreen, ForgeBackButton, ForgeBottomSheet, ForgeBottomSheetHandle, ForgeCard, ForgeConfirmationDialog, ForgeFloatingCta, ForgeSelectionSheet, ForgeSheetHeader, ForgeSwitch, ForgeText as Text, Icon, errorHaptic, pressedFeedback, successHaptic, useAfterSheetClose } from '../../components/ui';
import type { ForgeSingleSelectOption } from '../../components/ui';
import { useForgeFloatingCtaClearance } from '../../components/ui/ForgeFloatingCta';
import { ForgeHoldButton } from '../../components/ui/ForgeHoldButton';
import { dashboardTheme } from '../../theme/dashboardTheme';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { typeScale } from '../../theme/tokens';
import type { IconName, RootStackParamList } from '../../types';
import { SettingsDetailHeader } from './SettingsScreenChrome';
import { SettingsRow, SettingsSection, settingsLayout } from './SettingsRow';
import { allDataTransferSelection, databaseStatus, eraseAllForgeData, exportJson, exportText, inspectDataTransfer, mergeDataTransfer, pickJsonTransfer, type DataTransferCategory, type DataTransferInspection, type DataTransferMergeResult, type DataTransferSelection, type ForgeDataTransfer, type ShareDescriptor } from '../../data/backupRepository';
import { clearDiagnostics, exportDiagnostics, loadDiagnostics, recordDiagnostic, type DiagnosticEntry, type DiagnosticKind } from '../../data/diagnosticsRepository';
import { loadBackupHistory, recordBackupEvent, type BackupHistory } from '../../data/backupHistory';
import { freshenSharedIds } from '../../data/sharedImport';
import { readForgeTransferFromUri } from '../../data/readForgeTransferFile';
import { takePendingFileImport, subscribePendingFileImport } from '../../state/pendingFileImport';
import { relativeTime } from '../../utils/relativeTime';
import { backupFolderSupported, chooseBackupFolder, clearCloudStatus, createSnapshot, isBackupFolderReachable, isICloudAvailable, refreshCloudStatus, type BackupState, type SnapshotRunResult } from '../../data/snapshotRepository';
import { useSettings } from '../../state/SettingsContext';
import { usePlans } from '../../state/PlansContext';
import { useWorkouts } from '../../state/WorkoutContext';
import { useExerciseCatalog } from '../../state/ExerciseCatalogContext';
import { useRestTimer } from '../../state/RestTimerContext';
import { currentTranslate } from '../../i18n/translate';
import { useExerciseText, useT } from '../../state/LanguageContext';
import type { ExerciseText } from '../../domain/exercises/exerciseText';

type DestinationRoute = 'ExerciseLibrary' | 'WorkoutTypes' | 'BackupExport' | 'Logs' | 'About';
type Props = NativeStackScreenProps<RootStackParamList, DestinationRoute>;

export function SettingsDestinationScreen({ navigation, route }: Props) {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const theme = useForgeTheme();
  const [headerElevated, setHeaderElevated] = React.useState(false);
  const t = useT();
  const title = {
    ExerciseLibrary: t('dataTransfer.exerciseLibraryTitle'),
    WorkoutTypes: t('dataTransfer.workoutTypesTitle'),
    BackupExport: t('dataTransfer.backupExportTitle'),
    Logs: t('dataTransfer.logsTitle'),
    About: t('dataTransfer.aboutTitle'),
  }[route.name];
  return (
    <AppScreen edges={['top']} backgroundColor={theme.background}>
      <View style={[styles.screen, { backgroundColor: theme.background }]}>
        <SettingsDetailHeader title={title} navigation={navigation} elevated={headerElevated} />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: styles.content.paddingBottom + bottomInset }]}
          showsVerticalScrollIndicator={false}
          onScroll={(event) => setHeaderElevated(event.nativeEvent.contentOffset.y > 1)}
          scrollEventThrottle={16}
        >
          {route.name === 'BackupExport' ? (
            <BackupExport />
          ) : route.name === 'About' ? (
            <About />
          ) : route.name === 'Logs' ? (
            <Logs />
          ) : (
            <SettingsSection>
              <Text style={styles.copy}>{t('dataTransfer.libraryPlaceholder')}</Text>
            </SettingsSection>
          )}
        </ScrollView>
      </View>
    </AppScreen>
  );
}

function BackupExport() {
  const t = useT();
  const exerciseText = useExerciseText();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [busy, setBusy] = React.useState(false);
  const [transferStep, setTransferStep] = React.useState<'export-json' | 'export-text' | 'import-selection' | 'import-review' | null>(null);
  const [transfer, setTransfer] = React.useState<ForgeDataTransfer | null>(null);
  const [selection, setSelection] = React.useState<DataTransferSelection>(allDataTransferSelection);
  const [inspection, setInspection] = React.useState<DataTransferInspection | null>(null);
  const [deleteConfirmationOpen, setDeleteConfirmationOpen] = React.useState(false);
  const [deleteCompleteOpen, setDeleteCompleteOpen] = React.useState(false);
  const [notice, setNotice] = React.useState<{ title: string; message: string; tone?: 'neutral' | 'success' } | null>(null);
  const [mergeSummary, setMergeSummary] = React.useState<DataTransferMergeResult | null>(null);
  // Present the merge-summary dialog only after the transfer sheet has fully closed.
  const { runAfterClose: runAfterTransferClose, onClosed: onTransferSheetClosed } = useAfterSheetClose();
  const [history, setHistory] = React.useState<BackupHistory>({});
  const reloadHistory = React.useCallback(() => { void loadBackupHistory().then(setHistory); }, []);
  React.useEffect(() => { reloadHistory(); return subscribePersistenceReset(reloadHistory); }, [reloadHistory]);
  const theme = useForgeTheme();
  const { reload: reloadSettings, preferences, updatePreferences } = useSettings();
  const [backupState, setBackupState] = React.useState<BackupState>({});
  const [folderReachable, setFolderReachable] = React.useState(true);
  const reloadBackupState = React.useCallback(() => {
    void refreshCloudStatus().then(async (state) => {
      setBackupState(state);
      setFolderReachable(!state.folder || (await isBackupFolderReachable(state)));
    });
  }, []);
  React.useEffect(() => {
    reloadBackupState();
    // Coming back from Manage backups or the reminder may have changed the status.
    return navigation.addListener('focus', reloadBackupState);
  }, [navigation, reloadBackupState]);
  const { reload: reloadPlans } = usePlans();
  const { reload: reloadWorkouts } = useWorkouts();
  const { reload: reloadExercises } = useExerciseCatalog();
  const { stop: stopRestTimer } = useRestTimer();
  const refresh = React.useCallback(async () => {
    await Promise.all([reloadSettings(), reloadPlans(), reloadWorkouts(), reloadExercises()]);
  }, [reloadExercises, reloadPlans, reloadSettings, reloadWorkouts]);
  // A synchronous re-entry lock. Driving the guard off a ref (not the `busy`
  // state) means a completed operation always frees the button on the next tap,
  // immune to a batched state update or a stale `run` closure. `busy` state is
  // only the "Working…" hint.
  const busyRef = React.useRef(false);
  const reportFailure = React.useCallback(async (error: unknown) => {
    await recordDiagnostic('operation-failed', error instanceof Error && /compatible|valid|SQLite/.test(error.message) ? 'invalid-file' : 'unknown');
    setNotice({
      // Read at call time: the warm file-open listener keeps the first render's callbacks.
      title: currentTranslate()('dataTransfer.actionFailedTitle'),
      message: localDataErrorMessage(error),
    });
  }, []);
  const run = React.useCallback(async (work: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try { await work(); }
    catch (error) { await reportFailure(error); }
    finally { busyRef.current = false; setBusy(false); }
  }, [reportFailure]);
  const openTransfer = async (picked: ForgeDataTransfer): Promise<void> => {
    // A shared item always imports as a copy — freshen its ids so the review
    // shows it as new and the merge reconciles it (skip identical, copy the rest).
    const incoming = freshenSharedIds(picked);
    setTransfer(incoming);
    // A shared single item declares exactly which sections it carries; default
    // the picker to those rather than everything.
    const nextSelection = incoming.selection ?? allDataTransferSelection();
    setSelection(nextSelection);
    if (incoming.share) {
      const nextInspection = await inspectDataTransfer(incoming, nextSelection);
      if (nextInspection.conflict) {
        // A shared item that updates one already on device (same name, different
        // content) is the only "problem" case: resolve it on a dedicated full
        // screen rather than the in-sheet review.
        setPendingConflict({ transfer: incoming, conflict: nextInspection.conflict, selection: nextSelection });
        setTransfer(null);
        setInspection(null);
        navigation.navigate('ImportConflict');
        return;
      }
      // A problem-free single shared item skips the generic category grid —
      // straight to an in-sheet review of exactly what it carries.
      setInspection(nextInspection);
      setTransferStep('import-review');
    } else {
      // A full data dump opens the dedicated per-item selection screen.
      setPendingImport(incoming);
      setTransfer(null);
      setInspection(null);
      navigation.navigate('ImportSelection');
    }
  };
  const importData = (): void => {
    // The document picker is user interaction of unbounded duration, and on
    // native its cancel/dismiss can fail to resolve. Never hold the busy lock
    // across it — a picker that never returns would otherwise strand `busy` and
    // disable Import until the screen is re-mounted. Guard re-entry without
    // taking the lock, then acquire it only once a file is in hand.
    if (busyRef.current) return;
    void (async () => {
      let picked: ForgeDataTransfer | null;
      try {
        picked = await pickJsonTransfer();
      } catch (error) {
        await reportFailure(error);
        return;
      }
      if (!picked) return;
      await run(async () => { await openTransfer(picked as ForgeDataTransfer); });
    })();
  };
  // A .forge file opened from outside the app (AirDrop, Files, Mail, a VIEW
  // intent) is routed to this screen by useForgeFileOpen, which stores its URI.
  // Consume it on mount (cold start) and subscribe for opens that arrive while
  // this screen is already showing (warm start), then open it like Import data.
  React.useEffect(() => {
    const open = (uri: string): void => {
      void run(async () => { await openTransfer(await readForgeTransferFromUri(uri)); });
    };
    const pending = takePendingFileImport();
    if (pending) open(pending);
    return subscribePendingFileImport((uri) => { takePendingFileImport(); open(uri); });
    // Runs once per mount; run/openTransfer close over this render deliberately.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const reviewImport = (): void => {
    if (!transfer) return;
    void run(async () => {
      setInspection(await inspectDataTransfer(transfer, selection));
      setTransferStep('import-review');
    });
  };
  const mergeSelected = (): void => {
    if (!transfer) return;
    void run(async () => {
      const result = await mergeDataTransfer(transfer, selection);
      await refresh();
      await recordDiagnostic('data-imported');
      // Present the "Data merged" summary only after the transfer sheet has fully
      // closed; presenting it in the same batch drops it on iOS.
      runAfterTransferClose(() => setMergeSummary(result));
      setTransferStep(null);
      setTransfer(null);
      setInspection(null);
    });
  };
  const erase = (): void => {
    setDeleteConfirmationOpen(true);
  };
  // Back up now shows its own decision card: working, then saved or failed, with haptics.
  const [backupDialog, setBackupDialog] = React.useState<{ phase: 'working' | 'saved' | 'failed'; message: string } | null>(null);
  const backUpNow = (): void => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setBackupDialog({ phase: 'working', message: t('dataTransfer.savingCopy') });
    void createSnapshot('manual')
      .then((result) => {
        successHaptic();
        setBackupDialog({ phase: 'saved', message: backupSavedMessage(result.cloud) });
      })
      .catch((error: unknown) => {
        errorHaptic();
        setBackupDialog({ phase: 'failed', message: localDataErrorMessage(error) });
      })
      .finally(() => {
        busyRef.current = false;
        setBusy(false);
        reloadBackupState();
      });
  };
  const [erasing, setErasing] = React.useState(false);
  const confirmErase = (): void => {
    setDeleteConfirmationOpen(false);
    void run(async () => {
      setErasing(true);
      stopRestTimer();
      await eraseAllForgeData();
      await Promise.all([reloadSettings(), reloadPlans(), reloadWorkouts(), reloadExercises()]);
      setDeleteCompleteOpen(true);
    }).finally(() => setErasing(false));
  };
  return (
    <View style={styles.stack}>
      {Platform.OS === 'web' ? null : <SettingsSection
        title={t('dataTransfer.backups')}
        icon="cloud"
        info={backupInfo()}
      >
        <Action
          title={t('dataTransfer.backUpNow')}
          subtitle={backUpSubtitle(backupState)}
          icon="save"
          divider
          disclosure={false}
          disabled={busy}
          onPress={backUpNow}
        />
        {backupFolderSupported() ? <Action
          title={t('dataTransfer.backupFolder')}
          // Short enough for one line on narrow phones; the details live in the section info and footer.
          subtitle={backupState.folder ? (folderReachable ? backupState.folder.name : t('dataTransfer.folderUnreachableShort')) : defaultFolderName()}
          icon="folder"
          divider
          disabled={busy}
          onPress={() => void run(async () => {
            const folder = await chooseBackupFolder();
            if (!folder) return;
            reloadBackupState();
            setNotice({
              title: t('dataTransfer.folderChosenTitle'),
              message: t('dataTransfer.folderChosenMessage', { folder: folder.name }),
              tone: 'success',
            });
          })}
        /> : null}
        <SettingsRow
          title={t('dataTransfer.weeklyBackup')}
          icon="calendar"
          accessibilityRole="switch"
          accessibilityState={{ checked: preferences.autoBackupEnabled }}
          haptic="none"
          onPress={() => void updatePreferences({ autoBackupEnabled: !preferences.autoBackupEnabled })}
          trailing={<ForgeSwitch value={preferences.autoBackupEnabled} testID="auto-backup-switch" />}
          showDivider
        />
        {Platform.OS === 'ios' ? <SettingsRow
          title={t('dataTransfer.iCloudCopy')}
          icon="cloud"
          accessibilityRole="switch"
          accessibilityState={{ checked: preferences.iCloudBackupEnabled }}
          haptic="none"
          disabled={busy}
          onPress={() => void run(async () => {
            if (preferences.iCloudBackupEnabled) {
              await updatePreferences({ iCloudBackupEnabled: false });
              await clearCloudStatus();
              reloadBackupState();
              return;
            }
            if (!(await isICloudAvailable())) {
              setNotice({
                title: t('dataTransfer.iCloudUnavailableTitle'),
                message: t('dataTransfer.iCloudUnavailableMessage'),
              });
              return;
            }
            await updatePreferences({ iCloudBackupEnabled: true });
            setNotice({
              title: t('dataTransfer.iCloudOnTitle'),
              message: t('dataTransfer.iCloudOnMessage'),
              tone: 'success',
            });
          })}
          subtitle={preferences.iCloudBackupEnabled ? cloudSubtitle(backupState) : undefined}
          trailing={<ForgeSwitch value={preferences.iCloudBackupEnabled} testID="icloud-backup-switch" />}
          showDivider
        /> : null}
        <Action title={t('dataTransfer.manageBackups')} icon="history" onPress={() => navigation.navigate('ManageBackups')} />
      </SettingsSection>}
      <SettingsSection
        title={t('dataTransfer.dataTransfer')}
        icon="database-export"
        info={dataTransferInfo()}
        footer={history.lastExportAt ? t('dataTransfer.lastExport', { time: relativeTime(history.lastExportAt) }) : undefined}
      >
        <Action title={t('dataTransfer.exportData')} divider onPress={() => { setSelection(allDataTransferSelection()); setTransferStep('export-json'); }} />
        <Action title={t('dataTransfer.exportSummary')} divider onPress={() => { setSelection(allDataTransferSelection()); setTransferStep('export-text'); }} />
        <Action title={t('dataTransfer.importData')} divider onPress={importData} />
        <Action title={t('dataTransfer.importOtherApp')} divider onPress={() => navigation.navigate('CsvImport')} />
        <View style={styles.erase}>
          <ForgeHoldButton
            label={t('dataTransfer.deleteAllData')}
            holdingLabel={t('dataTransfer.keepHoldingDelete')}
            tapHint={t('dataTransfer.holdToDelete')}
            onHold={confirmErase}
            onActivate={erase}
            busy={erasing}
            disabled={busy}
            testID="delete-all-data-hold"
          />
        </View>
      </SettingsSection>
      {busy ? <Text style={styles.unavailable}>{t('dataTransfer.working')}</Text> : null}
      <DataTransferSheet
        step={transferStep}
        selection={selection}
        inspection={inspection}
        share={transferStep?.startsWith('import') ? transfer?.share : undefined}
        onChangeSelection={setSelection}
        onClose={() => { setTransferStep(null); setInspection(null); setTransfer(null); }}
        onClosed={onTransferSheetClosed}
        onBack={() => { setInspection(null); setTransferStep('import-selection'); }}
        onExportJson={() => void run(async () => { await exportJson(selection); await recordBackupEvent('data-export'); await recordDiagnostic('data-exported'); setTransferStep(null); reloadHistory(); })}
        onExportText={() => void run(async () => { await exportText(selection); await recordBackupEvent('data-export'); setTransferStep(null); reloadHistory(); })}
        onReviewImport={reviewImport}
        onImport={mergeSelected}
        busy={busy}
      />
      <ForgeConfirmationDialog
        visible={deleteConfirmationOpen}
        title={t('dataTransfer.deleteAllTitle')}
        message={t('dataTransfer.deleteAllMessage')}
        cancelLabel={t('dataTransfer.keepData')}
        confirmLabel={t('dataTransfer.deleteAllData')}
        onCancel={() => setDeleteConfirmationOpen(false)}
        onConfirm={confirmErase}
        testID="delete-all-data-confirmation"
      />
      <ForgeConfirmationDialog
        visible={Boolean(backupDialog)}
        busy={backupDialog?.phase === 'working'}
        title={backupDialog?.phase === 'working' ? t('dataTransfer.backingUp') : backupDialog?.phase === 'failed' ? t('dataTransfer.backupFailed') : t('dataTransfer.backupSaved')}
        message={backupDialog?.message ?? ''}
        cancelLabel={t(backupDialog?.phase === 'failed' ? 'common.ok' : 'common.done')}
        confirmLabel={t(backupDialog?.phase === 'failed' ? 'common.ok' : 'common.done')}
        confirmTone={backupDialog?.phase === 'failed' ? 'neutral' : 'success'}
        showCancel={false}
        onCancel={() => setBackupDialog(null)}
        onConfirm={() => setBackupDialog(null)}
        testID="backup-now-dialog"
      />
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
        testID="backup-export-notice"
      />
      <ForgeConfirmationDialog
        visible={Boolean(mergeSummary)}
        title={t('dataTransfer.importComplete')}
        message={mergeSummary ? mergeSummaryMessage(mergeSummary) : ''}
        cancelLabel={t('common.done')}
        confirmLabel={t('common.done')}
        confirmTone="success"
        showCancel={false}
        onCancel={() => { setMergeSummary(null); setInspection(null); setTransfer(null); setTransferStep(null); }}
        onConfirm={() => { setMergeSummary(null); setInspection(null); setTransfer(null); setTransferStep(null); }}
        testID="data-merged-summary"
      />
      <ForgeConfirmationDialog
        visible={deleteCompleteOpen}
        title={t('dataTransfer.deletedTitle')}
        message={t('dataTransfer.deletedMessage')}
        cancelLabel={t('common.done')}
        confirmLabel={t('common.done')}
        confirmTone="success"
        showCancel={false}
        onCancel={() => setDeleteCompleteOpen(false)}
        onConfirm={() => setDeleteCompleteOpen(false)}
        testID="delete-all-data-complete"
      />
    </View>
  );
}

/** On iPhone, backups without a chosen folder sit in Forge's own folder in Files (On My iPhone › Forge). */
function defaultFolderName(): string {
  return Platform.OS === 'ios' ? 'Forge' : currentTranslate()('dataTransfer.folderNotChosen');
}

function backupInfo(): string[] {
  const t = currentTranslate();
  const outside = [t('dataTransfer.infoOutside')];
  return Platform.OS === 'ios'
    ? [
        t('dataTransfer.infoIosFiles'),
        t('dataTransfer.infoIosFolderDeleted'),
        ...outside,
        t('dataTransfer.infoICloud'),
        t('dataTransfer.infoKept'),
      ]
    : [t('dataTransfer.infoInsideForge'), ...outside, t('dataTransfer.infoKept')];
}

function dataTransferInfo(): string[] {
  const t = currentTranslate();
  return [
    t('dataTransfer.infoExportData'),
    t('dataTransfer.infoExportSummary'),
    t('dataTransfer.infoImportData'),
    t('dataTransfer.infoImportOther'),
    t('dataTransfer.infoDelete'),
  ];
}

/** One short line under Back up now: when the last backup ran, or what went wrong. */
function backUpSubtitle(state: BackupState): string {
  const t = currentTranslate();
  if (state.lastError) return t('dataTransfer.lastBackupFailed');
  if (state.folderUnavailable) return t('dataTransfer.folderUnreachable');
  return state.lastSuccessAt
    ? t('dataTransfer.lastBackup', { time: relativeTime(Date.parse(state.lastSuccessAt)) })
    : t('dataTransfer.noBackupYet');
}

/** One short line under iCloud copy while it is on. */
function cloudSubtitle(state: BackupState): string {
  const t = currentTranslate();
  if (state.cloud === 'synced') return t('dataTransfer.cloudUpToDate');
  if (state.cloud === 'pending') return t('dataTransfer.cloudUploading');
  if (state.cloud === 'no-space') return t('dataTransfer.cloudFull');
  if (state.cloud === 'error') return t('dataTransfer.cloudLastFailed');
  if (state.cloud === 'unavailable') return t('dataTransfer.cloudUnavailable');
  return t('dataTransfer.cloudNext');
}

function backupSavedMessage(cloud: SnapshotRunResult['cloud']): string {
  const t = currentTranslate();
  if (cloud === 'pending') return t('dataTransfer.savedPending');
  if (cloud === 'no-space') return t('dataTransfer.savedNoSpace');
  if (cloud === 'error' || cloud === 'unavailable') return t('dataTransfer.savedCloudFailed');
  return t('dataTransfer.savedPhone');
}

export function localDataErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (/\.forge/i.test(message)) return message;
  // Matched against the data layer's messages, which stay English; only what is returned is translated.
  const t = currentTranslate();
  if (/unable to open database|prepareAsync|SQLiteError/i.test(message))
    return t('dataTransfer.errorSqliteOpen');
  if (/compatible|integrity|header/i.test(message))
    return t('dataTransfer.errorSqliteInvalid');
  return t('dataTransfer.errorUnchanged');
}

export function mergeSummaryMessage(result: DataTransferMergeResult): string {
  const t = currentTranslate();
  // A resolved single-item conflict leads with the applied decision — an update
  // and a skip both net zero new records, so the generic tally would misread.
  if (result.resolution?.action === 'updated') {
    return t('dataTransfer.updatedInPlace', { name: result.resolution.name });
  }
  if (result.resolution?.action === 'skipped') {
    return t('dataTransfer.skippedShared', { name: result.resolution.name });
  }
  const labels = {
    workouts: 'workoutsPhrase', plans: 'plansAndRoutinesPhrase', exercises: 'customExercisesPhrase', workoutTypes: 'workoutTypesPhrase', measurements: 'measurementsPhrase',
  } as const satisfies Record<DataTransferCategory, string>;
  const added = (Object.entries(result.categories) as Array<[DataTransferCategory, number]>)
    .filter(([, count]) => count > 0)
    .map(([key, count]) => t(`dataTransfer.${labels[key]}`, { count }));
  if (result.activeWorkoutAdded) added.push(t('dataTransfer.currentWorkoutPhrase'));
  const parts = [
    added.length ? t('dataTransfer.added', { items: added.join(', ') }) : t('dataTransfer.nothingNewToAdd'),
  ];
  if (result.skipped.length) {
    parts.push(t('dataTransfer.itemsSkipped', { count: result.skipped.length }));
  }
  if (result.renamed.length) {
    const renames = result.renamed.map(({ from, to }) => `“${from}” → “${to}”`).join(', ');
    parts.push(t('dataTransfer.keptSeparate', { names: renames }));
  }
  return parts.join('\n\n');
}

function shareKindLabel(kind: ShareDescriptor['kind']): string {
  const t = currentTranslate();
  return {
    routine: t('dataTransfer.sharedRoutine'),
    plan: t('dataTransfer.sharedPlan'),
    workout: t('dataTransfer.sharedWorkout'),
    exercise: t('dataTransfer.sharedExercise'),
  }[kind];
}

/** The file's summary is written in English; show its counts in the interface language. */
function shareSummaryText(share: ShareDescriptor, exerciseText: ExerciseText): string | undefined {
  if (!share.summary) return undefined;
  const t = currentTranslate();
  if (share.kind === 'exercise' && !/^\d+ exercises?$/.test(share.summary)) return exerciseText.group(share.summary);
  return share.summary.replace(/(\d+) (exercise|routine)s?$/, (_match, count: string, noun: string) =>
    t(noun === 'exercise' ? 'common.exerciseCount' : 'common.routineCount', { count: Number(count) }),
  );
}

function transferCategories(): Array<{ key: DataTransferCategory; title: string; detail: string; icon: IconName }> {
  const t = currentTranslate();
  return [
    { key: 'workouts', title: t('common.workouts'), detail: t('dataTransfer.categoryWorkoutsDetail'), icon: 'history' },
    { key: 'plans', title: t('dataTransfer.categoryPlans'), detail: t('dataTransfer.categoryPlansDetail'), icon: 'layers' },
    { key: 'exercises', title: t('dataTransfer.categoryExercises'), detail: t('dataTransfer.categoryExercisesDetail'), icon: 'fitness' },
    { key: 'workoutTypes', title: t('dataTransfer.workoutTypesTitle'), detail: t('dataTransfer.categoryTypesDetail'), icon: 'tag' },
    { key: 'measurements', title: t('dataTransfer.categoryMeasurements'), detail: t('dataTransfer.categoryMeasurementsDetail'), icon: 'measure' },
  ];
}

function DataTransferSheet({
  step, selection, inspection, share, onChangeSelection, onClose, onClosed, onBack, onExportJson, onExportText, onReviewImport, onImport, busy,
}: {
  step: 'export-json' | 'export-text' | 'import-selection' | 'import-review' | null;
  selection: DataTransferSelection;
  inspection: DataTransferInspection | null;
  share?: ShareDescriptor;
  onChangeSelection: (selection: DataTransferSelection) => void;
  onClose: () => void;
  onClosed?: () => void;
  onBack: () => void;
  onExportJson: () => void;
  onExportText: () => void;
  onReviewImport: () => void;
  onImport: () => void;
  busy: boolean;
}) {
  const theme = useForgeTheme();
  const t = useT();
  const exerciseText = useExerciseText();
  const categories = transferCategories();
  const clearance = useForgeFloatingCtaClearance();
  const selectedCount = categories.filter(({ key }) => selection[key]).length;
  const exporting = step === 'export-json' || step === 'export-text';
  const reviewing = step === 'import-review';
  const importing = step === 'import-selection' || reviewing;
  const title = step === 'export-text' ? t('dataTransfer.exportSummary') : exporting ? t('dataTransfer.exportData') : reviewing ? t('dataTransfer.reviewImport') : t('dataTransfer.chooseImportData');
  const toggle = (key: DataTransferCategory): void => onChangeSelection({ ...selection, [key]: !selection[key] });
  // Nothing new to add means the file is already on this device — surface that
  // instead of an enabled Import that quietly does nothing.
  const newTotal = reviewing && inspection
    ? categories.reduce((sum, { key }) => sum + (selection[key] ? inspection.categories[key].newRecords : 0), 0)
      + (inspection.activeWorkout ? 1 : 0)
    : 0;
  const nothingNew = reviewing && inspection !== null && newTotal === 0;
  // Only scroll when the body overflows (ADR 0005) — a short sheet should not rubber-band.
  const [viewportHeight, setViewportHeight] = React.useState(0);
  const [contentHeight, setContentHeight] = React.useState(0);
  const scrollable = contentHeight > viewportHeight + 1;
  const ctaLabel = reviewing ? t('dataTransfer.importSelectedData') : importing ? t('dataTransfer.reviewSelectedData') : t('dataTransfer.exportSelectedData');
  return (
    <ForgeBottomSheet
      visible={step !== null}
      onClose={onClose}
      onClosed={onClosed}
      accessibilityLabel={title}
      closeDistance={680}
      dragEnabled={false}
      style={styles.transferSheet}
    >
      <ForgeBottomSheetHandle />
      <ForgeSheetHeader
        title={title}
        closePosition="right"
        onClose={onClose}
        leading={reviewing && !share ? <ForgeBackButton accessibilityLabel={t('common.back')} onPress={onBack} /> : undefined}
      />
      <ScrollView
        style={styles.transferScroll}
        contentContainerStyle={[styles.transferContent, { paddingBottom: clearance }]}
        showsVerticalScrollIndicator={false}
        scrollEnabled={scrollable}
        onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}
        onContentSizeChange={(_width, height) => setContentHeight(height)}
      >
        {share ? (
          <ForgeCard variant="nested" size="compact" style={styles.shareBanner}>
            <Icon name="share" size={20} color={theme.textSecondary} />
            <View style={styles.transferOptionText}>
              <Text style={[styles.transferOptionTitle, { color: theme.textPrimary }]}>{share.title}</Text>
              <Text style={[styles.transferOptionDetail, { color: theme.textSecondary }]}>
                {shareKindLabel(share.kind)}{share.summary ? ` · ${shareSummaryText(share, exerciseText)}` : ''}
              </Text>
            </View>
          </ForgeCard>
        ) : null}
        {reviewing ? (
          <ImportReview inspection={inspection} selection={selection} nothingNew={nothingNew} />
        ) : (
          <>
            <Text style={[styles.transferIntro, { color: theme.textSecondary }]}>
              {step === 'export-text'
                ? t('dataTransfer.exportSummaryIntro')
                : exporting
                ? t('dataTransfer.exportIntro')
                : t('dataTransfer.importIntro')}
            </Text>
            <ForgeCard variant="nested" size="compact">
              {categories.map(({ key, title: categoryTitle, detail, icon }, index) => (
                <Pressable
                  key={key}
                  accessibilityRole="checkbox"
                  accessibilityLabel={t(selection[key] ? 'dataTransfer.removeCategory' : 'dataTransfer.includeCategory', { category: categoryTitle })}
                  accessibilityState={{ checked: selection[key] }}
                  aria-checked={selection[key]}
                  onPress={() => toggle(key)}
                  style={({ pressed }) => [styles.transferOption, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }, pressed && pressedFeedback]}
                >
                  <View style={styles.transferOptionCopy}>
                    <Icon name={icon} size={20} color={theme.textSecondary} />
                    <View style={styles.transferOptionText}>
                      <Text style={[styles.transferOptionTitle, { color: theme.textPrimary }]}>{categoryTitle}</Text>
                      <Text style={[styles.transferOptionDetail, { color: theme.textSecondary }]}>{detail}</Text>
                    </View>
                  </View>
                  <CompletionCheck selected={selection[key]} tone="interactive" />
                </Pressable>
              ))}
            </ForgeCard>
          </>
        )}
      </ScrollView>
      <ForgeFloatingCta
        label={ctaLabel}
        accessibilityLabel={ctaLabel}
        disabled={!selectedCount || busy || nothingNew}
        tone={reviewing ? 'success' : 'neutral'}
        icon={reviewing ? 'check' : undefined}
        onPress={reviewing ? onImport : importing ? onReviewImport : step === 'export-json' ? onExportJson : onExportText}
      />
    </ForgeBottomSheet>
  );
}

function ImportReview({ inspection, selection, nothingNew }: { inspection: DataTransferInspection | null; selection: DataTransferSelection; nothingNew: boolean }) {
  const theme = useForgeTheme();
  const t = useT();
  if (!inspection) return null;
  const reviewCategories = transferCategories().filter(({ key }) => (
    selection[key] && inspection.categories[key].available > 0
  ));
  return (
    <View style={styles.reviewStack}>
      {nothingNew ? (
        <ForgeCard variant="nested" size="compact" style={styles.reviewNoticeCard}>
          <Icon name="verified" size={20} color={theme.textSecondary} />
          <Text style={[styles.reviewNotice, { color: theme.textSecondary }]}>{t('dataTransfer.everythingOnDevice')}</Text>
        </ForgeCard>
      ) : null}
      {reviewCategories.length ? <ForgeCard variant="nested" size="compact">
        {reviewCategories.map(({ key, title: categoryTitle }, index) => {
          const summary = inspection.categories[key];
          return (
          <View key={key} style={[styles.reviewRow, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }]}>
              <View style={styles.reviewCopy}><Text style={[styles.transferOptionTitle, { color: theme.textPrimary }]}>{categoryTitle}</Text><Text style={[styles.transferOptionDetail, { color: theme.textSecondary }]}>{[
                ...(key === 'plans'
                  ? [t('dataTransfer.plansPhrase', { count: summary.planCount ?? 0 }), t('dataTransfer.routinesPhrase', { count: summary.routineCount ?? 0 })]
                  : [t('dataTransfer.inFile', { count: summary.available })]),
                t('dataTransfer.onDeviceCount', { count: summary.existingRecords }),
              ].join(' · ')}</Text></View>
              <Text style={[styles.reviewNew, { color: summary.newRecords ? theme.success : theme.textSecondary }]}>{t('dataTransfer.newCount', { count: summary.newRecords })}</Text>
            </View>
          );
        })}
      </ForgeCard> : <Text style={[styles.transferNote, { color: theme.textSecondary }]}>{t('dataTransfer.noCompatibleSelected')}</Text>}
      {inspection.activeWorkout ? <Text style={[styles.transferNote, { color: theme.textSecondary }]}>{t('dataTransfer.includesCurrentWorkout')}</Text> : null}
    </View>
  );
}


function logFilterOptions(): ForgeSingleSelectOption<DiagnosticKind | 'all'>[] {
  const t = currentTranslate();
  return [
    { value: 'all', label: t('dataTransfer.allEvents') },
    { value: 'operation-failed', label: t('dataTransfer.failures') },
    { value: 'app-opened', label: t('dataTransfer.appOpened') },
    { value: 'data-exported', label: t('dataTransfer.dataExported') },
    { value: 'data-imported', label: t('dataTransfer.dataImported') },
    { value: 'backup-created', label: t('dataTransfer.backupCreated') },
    { value: 'backup-restored', label: t('dataTransfer.backupRestored') },
  ];
}

/** Whole sentences for an empty filter; "All events" is never empty while there are entries. */
const emptyFilterKeys = {
  'operation-failed': 'noFailures',
  'app-opened': 'noAppOpened',
  'data-exported': 'noDataExported',
  'data-imported': 'noDataImported',
  'backup-created': 'noBackupCreated',
  'backup-restored': 'noBackupRestored',
} as const;

function Logs() {
  const theme = useForgeTheme();
  const [entries, setEntries] = React.useState<DiagnosticEntry[]>([]);
  const t = useT();
  const [status, setStatus] = React.useState<{ database: string; tables: number } | 'checking' | 'unavailable'>('checking');
  const [filter, setFilter] = React.useState<DiagnosticKind | 'all'>('all');
  const [copied, setCopied] = React.useState<string | null>(null);
  const [filterSheetOpen, setFilterSheetOpen] = React.useState(false);
  const [exportFailed, setExportFailed] = React.useState(false);
  const [clearOpen, setClearOpen] = React.useState(false);
  const copiedTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const refresh = React.useCallback(() => {
    void Promise.all([loadDiagnostics(), databaseStatus()]).then(([next, database]) => {
      setEntries(next); setStatus(database);
    }).catch(() => setStatus('unavailable'));
  }, []);
  React.useEffect(() => { refresh(); }, [refresh]);
  React.useEffect(() => () => { if (copiedTimer.current) clearTimeout(copiedTimer.current); }, []);
  const flagCopied = (id: string): void => {
    setCopied(id);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(null), 1600);
  };
  const copyEntry = (entry: DiagnosticEntry): void => {
    void Clipboard.setStringAsync(logEntryLine(entry)).then(() => flagCopied(entry.id));
  };
  const copyAll = (): void => {
    const payload = JSON.stringify({ format: 'forge-diagnostics', entries: entries.map(({ at, kind, detail }) => ({ at, kind, ...(detail ? { detail } : {}) })) }, null, 2);
    void Clipboard.setStringAsync(payload).then(() => flagCopied('all'));
  };
  const exportLogs = (): void => {
    void exportDiagnostics().catch(async () => {
      await recordDiagnostic('operation-failed', 'unavailable');
      setExportFailed(true);
      refresh();
    });
  };
  const visible = filter === 'all' ? entries : entries.filter((entry) => entry.kind === filter);
  const filterOptions = logFilterOptions();
  const filterLabel = filterOptions.find((option) => option.value === filter)?.label ?? t('dataTransfer.allEvents');
  const statusText = status === 'checking'
    ? t('dataTransfer.checkingStorage')
    : status === 'unavailable'
      ? t('dataTransfer.storageUnavailable')
      : t('dataTransfer.storageStatus', { database: status.database, count: status.tables });
  return <View style={styles.stack}>
    <SettingsSection title={t('dataTransfer.localDiagnostics')} info={t('dataTransfer.diagnosticsInfo')}>
      <Text style={styles.copy}>{statusText}</Text>
    </SettingsSection>
    <SettingsSection title={t('dataTransfer.recentEvents')}>
      {entries.length ? (
        <>
          <SettingsRow
            title={t('dataTransfer.show')}
            trailing={<Text style={[styles.value, { color: theme.textSecondary }]}>{filterLabel}</Text>}
            disclosure
            onPress={() => setFilterSheetOpen(true)}
            showDivider
          />
          {visible.length ? visible.map((entry, index) => (
            <SettingsRow
              key={entry.id}
              icon={kindIcon(entry.kind)}
              iconColor={entry.kind === 'operation-failed' ? theme.textPrimary : theme.textSecondary}
              title={diagnosticLabel(entry)}
              subtitle={relativeTime(entry.at)}
              accessibilityLabel={t('dataTransfer.tapToCopy', { event: diagnosticLabel(entry), date: new Date(entry.at).toLocaleString(formattingLocale()) })}
              trailing={<Icon name={copied === entry.id ? 'check' : 'copy'} size={18} color={copied === entry.id ? theme.success : theme.textSecondary} />}
              onPress={() => copyEntry(entry)}
              showDivider={index < visible.length - 1}
            />
          )) : filter === 'all' ? null : <Text style={styles.copy}>{t(`dataTransfer.${emptyFilterKeys[filter]}`)}</Text>}
        </>
      ) : (
        <View style={styles.logsEmpty}>
          <Icon name="clipboard" size={30} color={theme.textSecondary} />
          <Text style={[styles.logsEmptyText, { color: theme.textSecondary }]}>{t('dataTransfer.noEvents')}</Text>
        </View>
      )}
    </SettingsSection>
    <SettingsSection>
      <Action title={copied === 'all' ? t('dataTransfer.copied') : t('dataTransfer.copyAllLogs')} icon={copied === 'all' ? 'check' : 'copy'} iconColor={copied === 'all' ? theme.success : undefined} disabled={!entries.length} disclosure={false} divider onPress={copyAll} />
      <Action title={t('dataTransfer.exportLogs')} icon="database-export" disclosure={false} divider onPress={exportLogs} />
      <Action title={t('dataTransfer.clearLogs')} icon="trash" disclosure={false} destructive onPress={() => setClearOpen(true)} />
    </SettingsSection>
    <ForgeSelectionSheet
      visible={filterSheetOpen}
      onClose={() => setFilterSheetOpen(false)}
      accessibilityLabel={t('dataTransfer.closeLogFilter')}
      title={t('dataTransfer.show')}
      options={filterOptions}
      // All of them: a list cut after six looks complete.
      maxVisibleRows={filterOptions.length}
      selectedValue={filter}
      onSelect={(value) => setFilter(value)}
      testID="logs-filter-sheet"
    />
    <ForgeConfirmationDialog
      visible={clearOpen}
      title={t('dataTransfer.clearLogsTitle')}
      message={t('dataTransfer.clearLogsMessage')}
      cancelLabel={t('common.cancel')}
      confirmLabel={t('dataTransfer.clear')}
      onCancel={() => setClearOpen(false)}
      onConfirm={() => { setClearOpen(false); void clearDiagnostics().then(refresh); }}
      testID="clear-logs-confirmation"
    />
    <ForgeConfirmationDialog
      visible={exportFailed}
      title={t('dataTransfer.exportLogsFailedTitle')}
      message={t('dataTransfer.exportLogsFailedMessage')}
      cancelLabel={t('common.ok')}
      confirmLabel={t('common.ok')}
      confirmTone="neutral"
      showCancel={false}
      onCancel={() => setExportFailed(false)}
      onConfirm={() => setExportFailed(false)}
      testID="logs-export-notice"
    />
  </View>;
}
function kindIcon(kind: DiagnosticKind): IconName {
  return ({
    'app-opened': 'play',
    'data-exported': 'database-export',
    'data-imported': 'database-import',
    'backup-created': 'save',
    'backup-restored': 'restore',
    'operation-failed': 'alert-triangle',
  } as Record<DiagnosticKind, IconName>)[kind];
}
function diagnosticLabel(entry: DiagnosticEntry): string {
  const t = currentTranslate();
  const keys = { 'app-opened': 'appOpened', 'data-exported': 'dataExported', 'data-imported': 'dataImported', 'backup-created': 'backupCreated', 'backup-restored': 'backupRestored', 'operation-failed': 'operationFailed' } as const;
  const label = t(`dataTransfer.${keys[entry.kind]}`);
  return entry.detail === 'icloud-no-space' ? t('dataTransfer.withCloudFull', { label }) : label;
}
function logEntryLine(entry: DiagnosticEntry): string {
  return `${new Date(entry.at).toISOString()} ${entry.kind}${entry.detail ? ` (${entry.detail})` : ''}`;
}
const buildCommit = process.env.EXPO_PUBLIC_BUILD_COMMIT?.slice(0, 7);
const FORGE_LINKS = {
  source: 'https://github.com/rodrigomaia06/Forge',
  issues: 'https://github.com/rodrigomaia06/Forge/issues',
  license: 'https://github.com/rodrigomaia06/Forge/blob/main/LICENSE',
  privacy: 'https://rodrigomaia06.github.io/forge/privacy.html',
  tabler: 'https://tabler.io/icons',
  manrope: 'https://fonts.google.com/specimen/Manrope',
  exercises3d: 'https://github.com/cihataykas/talktofit-3d-exercises/blob/main/LICENSE',
  gym3d: 'https://github.com/devteamdrew/gym3d/blob/main/LICENSE',
  kinetic: 'https://github.com/kinetic-place/exercises-db',
} as const;

function About() {
  const theme = useForgeTheme();
  const t = useT();
  const { preferences, updatePreferences } = useSettings();
  const logoPresses = React.useRef(0);
  const togglingLogs = React.useRef(false);
  const [notice, setNotice] = React.useState<{ title: string; message: string } | null>(null);
  const toggleLogs = async (): Promise<void> => {
    if (togglingLogs.current || notice) return;
    logoPresses.current += 1;
    if (logoPresses.current < 3) return;
    logoPresses.current = 0;
    togglingLogs.current = true;
    try {
      const enabled = !preferences.logsEnabled;
      const saved = await updatePreferences({ logsEnabled: enabled });
      setNotice(saved ? {
        title: enabled ? t('dataTransfer.logsEnabled') : t('dataTransfer.logsDisabled'),
        message: enabled ? t('dataTransfer.logsShown') : t('dataTransfer.logsHidden'),
      } : {
        title: t('dataTransfer.logsUpdateFailed'),
        message: t('dataTransfer.logsUpdateFailedMessage'),
      });
    } finally {
      togglingLogs.current = false;
    }
  };
  const openExternal = (url: string): void => {
    void Linking.openURL(url);
  };
  return (
    <View style={styles.stack}>
      <View style={styles.brand}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('dataTransfer.forgeLogo')} onPress={() => void toggleLogs()} style={styles.logo}>
        <Image
          source={require('../../../assets/forge-app-icon.png')}
          style={styles.logo}
          accessibilityLabel={t('dataTransfer.forgeIcon')}
        />
        </Pressable>
        <View style={styles.brandCopy}>
          <Text testID="about-build-version" style={[styles.brandTitle, { color: theme.textPrimary }]}>
            Forge {appConfig.expo.version}{buildCommit ? ` (${buildCommit})` : ''}
          </Text>
          <Text style={[styles.brandSubtitle, { color: theme.textSecondary }]}>
            {t('dataTransfer.tagline')}
          </Text>
        </View>
      </View>
      <SettingsSection>
        <Action
          title={t('dataTransfer.sourceCode')}
          icon="git"
          iconSize={26}
          divider
          onPress={() => openExternal(FORGE_LINKS.source)}
        />
        <Action
          title={t('dataTransfer.issues')}
          subtitle={t('dataTransfer.issuesDetail')}
          icon="bug"
          iconSize={26}
          divider
          onPress={() => openExternal(FORGE_LINKS.issues)}
        />
        <Action
          title={t('dataTransfer.license')}
          icon="license"
          iconSize={26}
          divider
          onPress={() => openExternal(FORGE_LINKS.license)}
        />
        <Action
          title={t('dataTransfer.privacyPolicy')}
          icon="privacy"
          iconSize={26}
          onPress={() => openExternal(FORGE_LINKS.privacy)}
        />
      </SettingsSection>
      <SettingsSection title={t('dataTransfer.libraries')}>
        <Action
          title="Tabler Icons"
          subtitle="MIT License"
          icon="icons"
          divider
          onPress={() => openExternal(FORGE_LINKS.tabler)}
        />
        <Action
          title={t('dataTransfer.manrope')}
          subtitle="SIL Open Font License 1.1"
          icon="typography"
          divider
          onPress={() => openExternal(FORGE_LINKS.manrope)}
        />
        <Action
          title="TalktoFit 3D Exercises"
          subtitle="MIT License"
          icon="fitness-outline"
          divider
          onPress={() => openExternal(FORGE_LINKS.exercises3d)}
        />
        <Action
          title="gym3d"
          subtitle="MIT License"
          icon="weight"
          divider
          onPress={() => openExternal(FORGE_LINKS.gym3d)}
        />
        <Action
          title="Kinetic Exercises Database"
          subtitle="MIT License"
          icon="book"
          onPress={() => openExternal(FORGE_LINKS.kinetic)}
        />
      </SettingsSection>
      <ForgeConfirmationDialog
        visible={!!notice}
        title={notice?.title ?? ''}
        message={notice?.message ?? ''}
        cancelLabel={t('common.ok')}
        confirmLabel={t('common.ok')}
        showCancel={false}
        onCancel={() => setNotice(null)}
        onConfirm={() => setNotice(null)}
        testID="logs-toggle-notice"
        confirmTone="neutral"
      />
    </View>
  );
}
function Action({
  title,
  subtitle,
  icon,
  iconColor,
  iconSize,
  onPress,
  divider = false,
  destructive = false,
  disabled = false,
  disclosure = !destructive,
  style,
}: {
  title: string;
  subtitle?: string;
  icon?: IconName;
  iconColor?: string;
  iconSize?: number;
  onPress?: () => void;
  divider?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  disclosure?: boolean;
  style?: import('react-native').StyleProp<import('react-native').ViewStyle>;
}) {
  return (
    <SettingsRow
      title={title}
      subtitle={subtitle}
      icon={icon}
      iconColor={iconColor}
      iconSize={iconSize}
      destructive={destructive}
      disabled={!onPress || disabled}
      onPress={onPress ?? (() => undefined)}
      disclosure={disclosure}
      showDivider={divider}
      style={style}
    />
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flex: 1 },
  content: {
    padding: settingsLayout.screenPadding,
    paddingTop: settingsLayout.contentTop,
    paddingBottom: settingsLayout.contentBottom,
  },
  stack: { gap: settingsLayout.sectionGap },
  erase: { padding: 14 },
  transferSheet: { maxHeight: '82%' },
  // Hug-then-scroll (ADR 0005): the body sizes to content and scrolls within the
  // sheet's maxHeight cap rather than parking high with dead space beneath.
  transferScroll: { flexShrink: 1 },
  transferContent: { paddingHorizontal: 20, paddingTop: 10, gap: 16 },
  transferIntro: { ...typeScale.supporting, lineHeight: 20 },
  transferOption: { minHeight: 68, paddingVertical: 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  transferOptionCopy: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  transferOptionText: { flex: 1, gap: 2 },
  shareBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  transferOptionTitle: { ...typeScale.controlLabel },
  transferOptionDetail: { ...typeScale.caption },
  reviewStack: { gap: 16 },
  reviewRow: { minHeight: 64, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  reviewCopy: { flex: 1, minWidth: 0 },
  reviewNew: { ...typeScale.controlLabel, textAlign: 'right', flexShrink: 0 },
  transferNote: { ...typeScale.caption, lineHeight: 19, paddingHorizontal: 2 },
  reviewNoticeCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  reviewNotice: { flex: 1, ...typeScale.supporting, lineHeight: 20 },
  unavailable: { textAlign: 'center', color: dashboardTheme.slate, ...typeScale.supporting },
  brand: {
    paddingHorizontal: 8,
    paddingVertical: 8,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 14,
  },
  logo: {
    width: 72,
    height: 72,
    borderRadius: 20,
    overflow: 'hidden',
  },
  brandCopy: { flex: 1, minWidth: 0 },
  brandTitle: { color: dashboardTheme.ink, ...typeScale.sectionTitle },
  brandSubtitle: { marginTop: 3, color: dashboardTheme.slate, ...typeScale.supporting },
  copy: { padding: 20, color: dashboardTheme.slate, ...typeScale.body },
  value: { ...typeScale.supporting },
  logsEmpty: { paddingVertical: 32, paddingHorizontal: 20, alignItems: 'center', gap: 10 },
  logsEmptyText: { ...typeScale.supporting, textAlign: 'center' },
});
