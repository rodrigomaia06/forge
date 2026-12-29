import { formattingLocale } from '../../../utils/dateFormatters';
import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View, BackHandler, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  AppScreen,
  Button,
  ForgeCard,
  ForgeConfirmationDialog,
  ForgeFloatingCta,
  ForgeActionSheet,
  ForgeSelectionSheet,
  ForgeText as Text,
  HeaderAction,
  Icon,
} from '../../../components/ui';
import { useForgeFloatingCtaClearance } from '../../../components/ui/ForgeFloatingCta';
import { useForgeTheme } from '../../../theme/ThemeProvider';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { typeScale } from '../../../theme/tokens';
import { scaleUI } from '../../../theme/scale';
import type { RootStackParamList } from '../../../types';
import { useExerciseCatalog } from '../../../state/ExerciseCatalogContext';
import { useWorkouts } from '../../../state/WorkoutContext';
import { usePlans } from '../../../state/PlansContext';
import { routineReviewRecord } from '../../../data/csvImport/routines';
import { SettingsDetailHeader } from '../SettingsScreenChrome';
import { pickWorkoutCsv } from '../../../data/pickWorkoutCsv';
import { pickStriveBackup } from '../../../data/pickStriveBackup';
import { parseStriveSnapshotAsync, type StriveSnapshot } from '../../../data/striveImport';
import { parseWorkoutCsvAsync } from '../../../data/csvImport/parse';
import { AddExerciseSheet } from '../../activeWorkout/WorkoutSheets';
import { csvSessionChanges } from '../../../data/csvImport/changes';
import {
  applyCsvResolutions,
  customCsvExercise,
  matchCsvSessions,
  resolveCsvExercises,
  reviewStamp,
} from '../../../data/csvImport/review';
import { commitCsvImport, loadCsvMappings } from '../../../data/csvImportRepository';
import {
  sourceLabels,
  type CsvDraft,
  type CsvOptions,
  type ExerciseResolution,
  type CsvImportResult,
  type CsvMappings,
  type SessionChoice,
  type CsvSource,
} from '../../../data/csvImport/types';
import { CsvImportRow, CsvImportSummary, type CsvReviewRow as Row } from './CsvImportRow';
import { CsvSourceHeading, sourceIcons } from './CsvSourceHeading';
import { useExerciseText, useT } from '../../../state/LanguageContext';
import { fieldLabel } from '../../../data/csvImport/fieldLabel';

type Props = NativeStackScreenProps<RootStackParamList, 'CsvImport'>;
type ImportFile = { name: string; text: string } | { name: string; snapshot: StriveSnapshot };
type Stage = 'file' | 'detected' | 'matches' | 'sessions' | 'result';
type Choice = {
  title: string;
  value: string;
  options: { value: string; label: string; description?: string }[];
  select: (value: string) => void;
};

export function CsvImportScreen({ navigation }: Props) {
  const theme = useForgeTheme(),
    styles = useThemedStyles(createStyles);
  const t = useT();
  const exerciseText = useExerciseText();
  const { bottom } = useSafeAreaInsets(),
    clearance = useForgeFloatingCtaClearance();
  const { exercises, reload: reloadExercises } = useExerciseCatalog();
  const { completedWorkouts, reload: reloadWorkouts } = useWorkouts();
  const { plans, standaloneRoutines, reload: reloadPlans } = usePlans();
  const currentRoutines = useMemo(
    () => [...standaloneRoutines, ...plans.flatMap((plan) => plan.routines)],
    [plans, standaloneRoutines],
  );
  const [stage, setStage] = useState<Stage>('file');
  const [file, setFile] = useState<ImportFile | null>(null);
  const [draft, setDraft] = useState<CsvDraft | null>(null);
  const [options, setOptions] = useState<CsvOptions>({});
  const [resolutions, setResolutions] = useState<ExerciseResolution[]>([]);
  const [savedMappings, setSavedMappings] = useState<CsvMappings>({});
  const [acknowledged, setAcknowledged] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [choices, setChoices] = useState<Record<string, SessionChoice>>({});
  const [expandedChanges, setExpandedChanges] = useState<Set<string>>(new Set());
  const [choice, setChoice] = useState<Choice | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [matchActions, setMatchActions] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRequested = useRef(false);
  const [showAllExercises, setShowAllExercises] = useState(false);
  const editingResolution = resolutions.find((item) => item.key === editing);
  const unresolved = resolutions.filter((item) => !item.exercise);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [confirm, setConfirm] = useState(false);
  const reviewed = useRef<Record<string, string>>({});
  const [result, setResult] = useState<CsvImportResult | null>(null);
  const [elevated, setElevated] = useState(false);
  const incoming = useMemo(
    () =>
      draft && resolutions.every((item) => item.exercise)
        ? applyCsvResolutions(draft, resolutions)
        : [],
    [draft, resolutions],
  );
  const sessions = useMemo(() => {
    const ids = new Set((draft?.routines ?? []).map((routine) => routine.id));
    return [
      ...matchCsvSessions(
        incoming.filter((record) => !ids.has(record.id)),
        completedWorkouts,
      ),
      ...matchCsvSessions(
        incoming.filter((record) => ids.has(record.id)),
        currentRoutines.map(routineReviewRecord),
      ),
    ];
  }, [incoming, completedWorkouts, currentRoutines, draft]);
  const routineIds = new Set((draft?.routines ?? []).map((routine) => routine.id));
  const hasRoutines = Boolean(draft?.routines?.length);
  const actionable = sessions.filter(
    (match) =>
      selected.has(match.workout.id) &&
      match.status !== 'duplicate' &&
      (match.status === 'new' ||
        choices[match.workout.id] === 'replace' ||
        choices[match.workout.id] === 'both'),
  );
  const changedMappings = resolutions.filter(
    (item) => item.confirmed && item.exercise && savedMappings[item.key] !== item.exercise.id,
  );
  const mappingsOnly = actionable.length === 0 && changedMappings.length > 0;
  const reviewLabel = mappingsOnly
    ? t('dataTransfer.reviewMatches', { count: changedMappings.length })
    : hasRoutines
      ? t('dataTransfer.reviewSelected', { count: actionable.length })
      : t('dataTransfer.reviewWorkouts', { count: actionable.length });
  const requiredCustom = new Set([
    ...actionable.flatMap((match) =>
      match.workout.exercises.map((exercise) => exercise.exerciseId),
    ),
    ...changedMappings.map((item) => item.exercise!.id),
  ]);
  const customCount = resolutions.filter(
    (resolution) => resolution.custom && requiredCustom.has(resolution.exercise?.id),
  ).length;
  const addedCount = actionable.filter(
    (match) =>
      !routineIds.has(match.workout.id) &&
      (match.status === 'new' || choices[match.workout.id] === 'both'),
  ).length;
  const replacedCount = actionable.filter(
    (match) => !routineIds.has(match.workout.id) && choices[match.workout.id] === 'replace',
  ).length;
  const routinesAdded = actionable.filter(
    (match) =>
      routineIds.has(match.workout.id) &&
      (match.status === 'new' || choices[match.workout.id] === 'both'),
  ).length;
  const routinesReplaced = actionable.filter(
    (match) => routineIds.has(match.workout.id) && choices[match.workout.id] === 'replace',
  ).length;
  const duplicateCount = sessions.filter((match) => match.status === 'duplicate').length;
  const summaryRows = (
    counts: {
      added: number;
      replaced: number;
      duplicates: number;
      excluded: number;
      custom: number;
      mappings: number;
      routinesAdded?: number;
      routinesReplaced?: number;
    },
    saved = false,
  ): Row[] =>
    [
      {
        key: 'routines-added',
        title: saved ? t('dataTransfer.routinesAdded') : t('dataTransfer.addRoutines'),
        icon: 'layers',
        value: counts.routinesAdded,
      },
      {
        key: 'routines-replaced',
        title: saved ? t('dataTransfer.routinesReplaced') : t('dataTransfer.replaceRoutines'),
        icon: 'replace',
        value: counts.routinesReplaced,
      },
      {
        key: 'added',
        title: saved ? t('dataTransfer.workoutsAdded') : t('dataTransfer.addWorkouts'),
        icon: 'calendar',
        value: counts.added,
      },
      {
        key: 'replaced',
        title: saved ? t('dataTransfer.workoutsReplaced') : t('dataTransfer.replaceWorkouts'),
        icon: 'replace',
        value: counts.replaced,
      },
      {
        key: 'duplicates',
        title: t('dataTransfer.duplicatesSkipped'),
        icon: 'duplicate',
        value: counts.duplicates,
      },
      {
        key: 'excluded',
        title: hasRoutines ? t('dataTransfer.incompleteItemsExcluded') : t('dataTransfer.incompleteWorkoutsExcluded'),
        icon: 'alert-triangle',
        value: counts.excluded,
      },
      {
        key: 'custom',
        title: saved ? t('dataTransfer.customCreated') : t('dataTransfer.createCustom'),
        icon: 'sparkles',
        value: counts.custom,
      },
      {
        key: 'mappings',
        title: saved ? t('dataTransfer.matchesSaved') : t('dataTransfer.saveExerciseMatches'),
        icon: 'layers',
        value: counts.mappings,
      },
    ].filter((item) => Number(item.value) > 0) as Row[];
  const back = () => {
    if (lock.current) return;
    setError('');
    if (pickerOpen) setPickerOpen(false);
    else if (matchActions) setMatchActions(false);
    else if (stage === 'sessions') setStage('matches');
    else if (stage === 'matches') setStage('detected');
    else if (stage === 'detected') setStage('file');
    else navigation.goBack();
  };
  React.useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => subscription.remove();
  });
  React.useEffect(
    () =>
      navigation.addListener('beforeRemove', (event) => {
        if (lock.current) event.preventDefault();
      }),
    [navigation],
  );
  React.useEffect(() => setElevated(false), [stage]);
  React.useEffect(() => {
    if (Platform.OS !== 'web' || (!confirm && !choice)) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || lock.current) return;
      event.preventDefault();
      event.stopPropagation();
      setConfirm(false);
      setChoice(null);
    };
    document.addEventListener('keydown', dismiss, true);
    return () => {
      document.removeEventListener('keydown', dismiss, true);
      previousFocus?.focus();
    };
  }, [confirm, choice]);
  async function analyze(picked: ImportFile, nextOptions: CsvOptions, expectedSource?: CsvSource) {
    const parsed =
      'snapshot' in picked
        ? await parseStriveSnapshotAsync(picked.snapshot, nextOptions)
        : await parseWorkoutCsvAsync(picked.text, nextOptions);
    if (expectedSource && parsed.source !== expectedSource)
      throw new Error(t('dataTransfer.wrongSource', { source: sourceLabels[parsed.source] }));
    const mappings = await loadCsvMappings();
    setSavedMappings(mappings);
    setDraft(parsed);
    setResolutions(resolveCsvExercises(parsed, exercises, mappings));
    setSelected(
      new Set([...parsed.workouts, ...(parsed.routines ?? [])].map((record) => record.id)),
    );
    setAcknowledged(false);
    setChoices({});
    setShowAllExercises(false);
    setOptions(nextOptions);
    setStage('detected');
  }
  async function chooseFile(source: CsvSource) {
    if (lock.current) return;
    lock.current = true;
    setError('');
    try {
      const strive = source === 'strive';
      if (strive) setBusy(true);
      const picked = strive ? await pickStriveBackup() : await pickWorkoutCsv();
      if (!picked) return;
      setBusy(true);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      await analyze(picked, {}, source);
      setFile(picked);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : t('dataTransfer.couldNotReadFile'),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function setOption(key: keyof CsvOptions, value: string) {
    if (!file || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await analyze(file, { ...options, [key]: value });
    } catch (failure) {
      setError(String(failure));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function updateResolution(key: string, exercise: ExerciseResolution['exercise'], custom = false) {
    setResolutions((previous) =>
      previous.map((item) =>
        item.key === key ? { ...item, exercise, custom, remembered: false, confirmed: true } : item,
      ),
    );
  }
  function editMatch(item: ExerciseResolution) {
    setEditing(item.key);
    setMatchActions(true);
    setError('');
  }
  function sessionChoice(id: string, ambiguous: boolean) {
    const routine = routineIds.has(id);
    setChoice({
      title: routine ? t('common.routine') : t('dataTransfer.session'),
      value: choices[id] ?? 'keep',
      options: [
        {
          value: 'keep',
          label: t('dataTransfer.keepExisting'),
          description: routine ? t('dataTransfer.preserveRoutine') : t('dataTransfer.preserveWorkout'),
        },
        ...(!ambiguous
          ? [
              {
                value: 'replace',
                label: t('dataTransfer.replace'),
                description: t(routine ? 'dataTransfer.replaceRoutineDetail' : 'dataTransfer.replaceSessionDetail', { source: draft?.source === 'strive' ? 'Strive' : 'CSV' }),
              },
            ]
          : []),
        { value: 'both', label: t('dataTransfer.keepBoth'), description: t('dataTransfer.separateCopyDetail') },
      ],
      select: (value) => setChoices((previous) => ({ ...previous, [id]: value as SessionChoice })),
    });
  }
  async function save() {
    if (!draft || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setConfirm(false);
    try {
      const saved = await commitCsvImport({
        draft,
        selected: [...selected],
        resolutions,
        choices,
        reviewed: reviewed.current,
        acknowledged,
        confirmedMappingKeys: changedMappings.map((item) => item.key),
      });
      setResult(saved);
      setStage('result');
      try {
        await Promise.all([reloadWorkouts(), reloadExercises(), reloadPlans()]);
      } catch {
        setError(t('dataTransfer.savedNotRefreshed'));
      }
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : t('dataTransfer.couldNotSave'),
      );
      try {
        await Promise.all([reloadWorkouts(), reloadExercises(), reloadPlans()]);
      } catch {
        /* Keep the draft while storage remains unavailable. */
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const rows: Row[] = [];
  if (stage === 'detected' && draft) {
    for (const requirement of draft.requirements) {
      const choicesFor =
        requirement === 'dateOrder'
          ? [
              { value: 'day-first', label: t('dataTransfer.dayFirst') },
              { value: 'month-first', label: t('dataTransfer.monthFirst') },
            ]
          : requirement === 'durationUnit'
            ? [
                { value: 'sec', label: t('dataTransfer.seconds') },
                { value: 'min', label: t('dataTransfer.minutes') },
              ]
            : requirement === 'weightUnit'
              ? [
                  { value: 'kg', label: t('dataTransfer.kilograms') },
                  { value: 'lb', label: t('dataTransfer.pounds') },
                ]
              : [
                  ...(draft.source === 'strive' ? [{ value: 'm', label: t('dataTransfer.metres') }] : []),
                  { value: 'km', label: t('dataTransfer.kilometres') },
                  { value: 'mi', label: t('dataTransfer.miles') },
                ];
      rows.push({
        key: requirement,
        icon: 'alert-triangle',
        status: t('dataTransfer.choiceRequired'),
        title:
          requirement === 'dateOrder'
            ? t('dataTransfer.chooseDateOrder')
            : requirement === 'durationUnit'
              ? t('dataTransfer.chooseDurationUnit')
              : requirement === 'weightUnit'
                ? t('dataTransfer.chooseWeightUnit')
                : t('dataTransfer.chooseDistanceUnit'),
        detail: t('dataTransfer.ambiguousSource'),
        onPress: () =>
          setChoice({
            title: requirement === 'dateOrder' ? t('dataTransfer.dateOrder') : t('dataTransfer.sourceUnit'),
            value: '',
            options: choicesFor,
            select: (value) => {
              void setOption(requirement, value);
            },
          }),
      });
    }
    if (!draft.requirements.length && draft.excluded)
      rows.push({
        key: 'ack',
        title: t(draft.source === 'strive' ? 'dataTransfer.excludeItems' : 'dataTransfer.excludeWorkouts', {
          count: draft.excluded,
        }),
        detail: draft.source === 'strive' ? t('dataTransfer.ackStrive') : t('dataTransfer.ackCsv'),
        checked: acknowledged,
        onPress: () => setAcknowledged(!acknowledged),
      });
    for (const issue of draft.issues)
      rows.push({
        key: `issue-${issue.row}-${issue.field}`,
        icon: 'alert-triangle',
        title: t(draft.source === 'strive' ? 'dataTransfer.issueRecord' : 'dataTransfer.issueRow', {
          row: issue.row,
          field: fieldLabel(issue.field, t),
        }),
        detail: issue.message,
      });
  }
  if (stage === 'matches')
    for (const item of unresolved.length && !showAllExercises
      ? unresolved
      : [...unresolved, ...resolutions.filter((entry) => entry.exercise)])
      rows.push({
        key: item.key,
        icon: !item.exercise ? 'alert-triangle' : item.custom ? 'sparkles' : 'layers',
        title: item.name,
        exerciseName: true,
        detail: item.exercise
          ? item.custom
            ? t('dataTransfer.customExercise')
            : item.exercise.name !== item.name
              ? exerciseText.catalogName(item.exercise)
              : undefined
          : t('dataTransfer.chooseExercise'),
        onPress: () => editMatch(item),
      });
  if (stage === 'sessions')
    for (const match of sessions) {
      const { workout, status } = match;
      const routine = routineIds.has(workout.id);
      rows.push({
        key: workout.id,
        icon:
          status === 'duplicate'
            ? 'duplicate'
            : status === 'new'
              ? routine
                ? 'layers'
                : 'calendar'
              : 'alert-triangle',
        status:
          status === 'duplicate'
            ? t('dataTransfer.alreadyImported')
            : status === 'new'
              ? routine
                ? t('dataTransfer.newRoutine')
                : t('dataTransfer.newSession')
              : status === 'ambiguous'
                ? t('dataTransfer.ambiguousMatch')
                : routine
                  ? t('dataTransfer.changedRoutine')
                  : t('dataTransfer.changedSession'),
        title: workout.name,
        detail: `${routine ? t('dataTransfer.standaloneRoutine') : new Date(workout.startedAt).toLocaleDateString(formattingLocale())} · ${t('common.exerciseCount', { count: workout.exercises.length })}`,
        checked: status === 'duplicate' ? undefined : selected.has(workout.id),
        onPress:
          status === 'duplicate'
            ? undefined
            : () =>
                setSelected((previous) => {
                  const next = new Set(previous);
                  if (next.has(workout.id)) next.delete(workout.id);
                  else next.add(workout.id);
                  return next;
                }),
      });
      if (status === 'changed' || status === 'ambiguous')
        rows.push({
          key: `choice-${workout.id}`,
          inset: true,
          detail:
            choices[workout.id] === 'replace'
              ? t(
                  draft?.source === 'strive'
                    ? routine
                      ? 'dataTransfer.backupReplacesRoutine'
                      : 'dataTransfer.backupReplacesWorkout'
                    : routine
                      ? 'dataTransfer.csvReplacesRoutine'
                      : 'dataTransfer.csvReplacesWorkout',
                )
              : choices[workout.id] === 'both'
                ? t('dataTransfer.bothKept')
                : t(draft?.source === 'strive' ? 'dataTransfer.backupSkipped' : 'dataTransfer.csvSkipped'),
          icon:
            choices[workout.id] === 'replace'
              ? 'replace'
              : choices[workout.id] === 'both'
                ? 'duplicate'
                : 'verified',
          title:
            choices[workout.id] === 'replace'
              ? routine
                ? t('dataTransfer.replaceExistingRoutine')
                : t('dataTransfer.replaceExistingSession')
              : choices[workout.id] === 'both'
                ? t('dataTransfer.importSeparate')
                : routine
                  ? t('dataTransfer.keepExistingRoutine')
                  : t('dataTransfer.keepExistingSession'),
          onPress: () => sessionChoice(workout.id, status === 'ambiguous'),
        });
      if (status === 'changed' && match.existing) {
        const expanded = expandedChanges.has(workout.id);
        rows.push({
          key: `changes-${workout.id}`,
          inset: true,
          icon: 'info',
          title: t(expanded ? 'dataTransfer.hideChangesShort' : 'dataTransfer.viewChangesShort'),
          accessibilityLabel: t(expanded ? 'dataTransfer.hideChanges' : 'dataTransfer.viewChanges', { name: workout.name }),
          onPress: () =>
            setExpandedChanges((previous) => {
              const next = new Set(previous);
              if (next.has(workout.id)) next.delete(workout.id);
              else next.add(workout.id);
              return next;
            }),
        });
        if (expanded)
          for (const [index, change] of csvSessionChanges(match.existing, workout, exerciseText.name).entries())
            rows.push({
              key: `${workout.id}-change-${index}`,
              inset: true,
              title: change.label,
              detail: t('dataTransfer.changeDetail', {
                before: change.before,
                source: draft?.source === 'strive' ? 'Strive' : 'CSV',
                after: change.after,
              }),
            });
      }
    }
  const dateRange = draft?.workouts.length
    ? (() => {
        const dates = draft.workouts.map((workout) => workout.startedAt);
        return `${new Date(dates.reduce((a, b) => Math.min(a, b))).toLocaleDateString(formattingLocale())} – ${new Date(dates.reduce((a, b) => Math.max(a, b))).toLocaleDateString(formattingLocale())}`;
      })()
    : '';
  const canContinue =
    stage === 'detected'
      ? Boolean(
          (draft?.workouts.length || draft?.routines?.length) &&
          !draft?.requirements.length &&
          (!draft?.excluded || acknowledged),
        )
      : stage === 'matches'
        ? resolutions.every((item) => item.exercise)
        : stage === 'sessions'
          ? actionable.length > 0 || changedMappings.length > 0
          : false;
  return (
    <AppScreen edges={['top']} backgroundColor={theme.background}>
      <View style={styles.screen} testID="csv-import-screen">
        <SettingsDetailHeader
          title={hasRoutines ? t('dataTransfer.importTitle') : t('dataTransfer.importWorkouts')}
          navigation={{ goBack: back }}
          backAccessibilityLabel={t('dataTransfer.backInImport')}
          elevated={elevated}
          rightAction={stage === 'file' ? undefined : (
            <HeaderAction
              accessibilityLabel={t('dataTransfer.cancelCsvImport')}
              icon="close"
              iconOnly
              onPress={() => {
                if (!lock.current) navigation.goBack();
              }}
              disabled={busy}
            />
          )}
        />
        <FlatList
          key={stage}
          data={rows}
          keyExtractor={(item) => item.key}
          keyboardShouldPersistTaps="handled"
          style={styles.list}
          contentContainerStyle={[styles.content, { paddingBottom: clearance + bottom }]}
          initialNumToRender={12}
          windowSize={7}
          onScroll={(event) => setElevated(event.nativeEvent.contentOffset.y > 1)}
          scrollEventThrottle={16}
          ListHeaderComponent={
            <View style={styles.stack}>
              {['detected', 'matches', 'sessions'].includes(stage) ? (
                <View style={styles.loading} accessibilityLiveRegion="polite">
                  <Icon
                    name={
                      stage === 'detected'
                        ? 'database-import'
                        : stage === 'matches'
                          ? 'layers'
                          : 'calendar'
                    }
                    size={scaleUI(18)}
                    color={theme.textSecondary}
                  />
                  <Text style={styles.copy}>
                    {stage === 'detected'
                      ? t('dataTransfer.stepCheck')
                      : stage === 'matches'
                        ? t('dataTransfer.stepExercises')
                        : hasRoutines
                          ? t('dataTransfer.stepRoutines')
                          : t('dataTransfer.stepWorkouts')}
                  </Text>
                </View>
              ) : null}
              {error ? (
                <ForgeCard style={styles.card}>
                  <View style={styles.loading}>
                    <Icon name="alert-triangle" color={theme.textPrimary} size={scaleUI(22)} />
                    <Text style={styles.title}>
                      {stage === 'result' ? t('dataTransfer.couldNotRefresh') : t('dataTransfer.couldNotImport')}
                    </Text>
                  </View>
                  <Text accessibilityRole="alert" style={styles.error}>
                    {error}
                  </Text>
                  {stage === 'sessions' ? (
                    <Text style={styles.copy}>
                      {t('dataTransfer.selectionsKept')}
                    </Text>
                  ) : null}
                </ForgeCard>
              ) : null}
              {stage === 'file' ? (
                <>
                  <Text style={styles.heading}>{t('dataTransfer.chooseApp')}</Text>
                  <ForgeCard size="compact">
                    {(
                      [
                        ['hevy', 'Hevy', 'Settings → Export & Import Data → Export workouts.'],
                        ['strong', 'Strong', 'Settings → Export Strong Data.'],
                        ['fitnotes', 'FitNotes Android', 'Settings → Spreadsheet Export.'],
                        ['fitnotes-ios', 'FitNotes iOS', t('dataTransfer.fitnotesIosHelp')],
                        ['strive', 'Strive', t('dataTransfer.striveHelp')],
                      ] as const
                    ).map(([source, title, detail], index) => (
                      <CsvImportRow
                        key={source}
                        embedded
                        last={index === 4}
                        busy={busy}
                        item={{
                          key: source,
                          title,
                          detail:
                            source === 'strive' && Platform.OS === 'web'
                              ? t('dataTransfer.striveWebOnly', { detail })
                              : detail,
                          icon: sourceIcons[source],
                          iconTestID: `csv-source-icon-${source}`,
                          disabled: source === 'strive' && Platform.OS === 'web',
                          onPress: () => {
                            void chooseFile(source);
                          },
                        }}
                      />
                    ))}
                  </ForgeCard>
                  {file ? (
                    <Button
                      label={t('dataTransfer.resumeReview')}
                      variant="secondary"
                      onPress={() => setStage('detected')}
                    />
                  ) : null}
                </>
              ) : null}
              {draft && stage === 'detected' ? (
                <>
                  <CsvSourceHeading
                    source={draft.source}
                    title={
                      draft.source === 'strive'
                        ? t('dataTransfer.striveDetected')
                        : t('dataTransfer.csvDetected', { source: sourceLabels[draft.source] })
                    }
                    detected
                  />
                  <Text style={styles.copy}>{file?.name}</Text>
                  <CsvImportSummary
                    rows={[
                      ...(!draft.requirements.length
                        ? [
                            {
                              key: 'valid',
                              title: t('dataTransfer.validWorkouts', { count: draft.workouts.length }),
                              icon: 'calendar' as const,
                              detail: dateRange || undefined,
                            },
                          ]
                        : []),
                      ...(draft.routines?.length && !draft.requirements.length
                        ? [
                            {
                              key: 'routines',
                              title: t('dataTransfer.standaloneRoutines', { count: draft.routines.length }),
                              icon: 'layers' as const,
                            },
                          ]
                        : []),
                      ...(draft.excluded && !draft.requirements.length
                        ? [
                            {
                              key: 'excluded',
                              title: t(draft.source === 'strive' ? 'dataTransfer.itemsExcluded' : 'dataTransfer.workoutsExcluded', {
                                count: draft.excluded,
                              }),
                              icon: 'alert-triangle' as const,
                            },
                          ]
                        : []),
                      {
                        key: 'validation',
                        title: draft.requirements.length
                          ? t('dataTransfer.detailsNeeded')
                          : draft.issues.length
                            ? t('dataTransfer.validationProblems', { count: draft.issues.length })
                            : t('dataTransfer.noValidationProblems'),
                        icon:
                          draft.requirements.length || draft.issues.length
                            ? 'alert-triangle'
                            : 'check',
                      },
                      ...(!draft.requirements.length
                        ? (draft.skipped ?? []).map((skipped) => ({
                            key: `skipped-${skipped.key}`,
                            title: skipped.title,
                            detail: skipped.detail,
                            icon: 'info' as const,
                          }))
                        : []),
                      ...(draft.source.startsWith('fitnotes')
                        ? [
                            {
                              key: 'grouping',
                              title: t('dataTransfer.dateGrouping'),
                              detail: t('dataTransfer.dateGroupingDetail'),
                              icon: 'info' as const,
                            },
                          ]
                        : []),
                    ]}
                  />
                  {!draft.workouts.length &&
                  !draft.routines?.length &&
                  !draft.requirements.length ? (
                    <Text style={styles.copy}>
                      {t('dataTransfer.noCompleteWorkouts')}
                    </Text>
                  ) : null}
                </>
              ) : null}
              {stage === 'matches' ? (
                <>
                  <Text style={styles.heading}>
                    {unresolved.length
                      ? t('dataTransfer.exercisesToChoose', { count: unresolved.length })
                      : t('dataTransfer.reviewExercises')}
                  </Text>
                  <Text style={styles.copy}>
                    {unresolved.length
                      ? t('dataTransfer.chooseOrCustom')
                      : t('dataTransfer.continueOrChange')}
                  </Text>
                  {unresolved.length && resolutions.length > unresolved.length ? (
                    <Button
                      variant="ghost"
                      label={
                        showAllExercises ? t('dataTransfer.showOnlyUnresolved') : t('dataTransfer.showAllExercises')
                      }
                      onPress={() => setShowAllExercises(!showAllExercises)}
                    />
                  ) : null}
                </>
              ) : null}
              {stage === 'sessions' ? (
                <>
                  <Text style={styles.heading}>
                    {hasRoutines ? t('dataTransfer.workoutsAndRoutines') : t('dataTransfer.reviewWorkoutsHeading')}
                  </Text>
                  <Text style={styles.copy}>
                    {hasRoutines
                      ? t('dataTransfer.chooseRoutinesHelp')
                      : t('dataTransfer.chooseWorkoutsHelp')}
                  </Text>
                  {sessions.some((match) => match.status !== 'duplicate') ? (
                    <Button
                      label={
                        sessions
                          .filter((match) => match.status !== 'duplicate')
                          .every((match) => selected.has(match.workout.id))
                          ? hasRoutines
                            ? t('dataTransfer.deselectAll')
                            : t('dataTransfer.deselectAllWorkouts')
                          : hasRoutines
                            ? t('dataTransfer.selectAll')
                            : t('dataTransfer.selectAllWorkouts')
                      }
                      variant="secondary"
                      onPress={() => {
                        const available = sessions.filter((match) => match.status !== 'duplicate');
                        setSelected(
                          available.every((match) => selected.has(match.workout.id))
                            ? new Set()
                            : new Set(available.map((match) => match.workout.id)),
                        );
                      }}
                    />
                  ) : null}
                </>
              ) : null}
              {stage === 'result' && result ? (
                <>
                  <Text style={styles.heading}>
                    {result.added +
                      result.replaced +
                      (result.routinesAdded ?? 0) +
                      (result.routinesReplaced ?? 0) ===
                    0
                      ? t('dataTransfer.matchesSavedHeading')
                      : t('dataTransfer.importComplete')}
                  </Text>
                  <View style={styles.loading} accessibilityLiveRegion="polite">
                    <Icon name="check" color={theme.success} size={scaleUI(22)} />
                    <Text style={styles.copy}>{t('dataTransfer.savedOnDevice')}</Text>
                  </View>
                  <CsvImportSummary
                    rows={summaryRows(
                      { ...result, custom: result.customExercises, mappings: result.mappingsSaved },
                      true,
                    )}
                  />
                  <Button label={t('common.done')} variant="outline" onPress={() => navigation.goBack()} />
                </>
              ) : null}
              {busy ? (
                <View style={styles.loading} accessibilityLiveRegion="polite">
                  <ActivityIndicator color={theme.textPrimary} />
                  <Text style={styles.copy}>{t('dataTransfer.workingData')}</Text>
                </View>
              ) : null}
            </View>
          }
          renderItem={({ item, index }) => (
            <CsvImportRow
              item={item}
              busy={busy}
              first={index === 0}
              last={index === rows.length - 1}
            />
          )}
          ListFooterComponent={
            stage === 'detected' && draft ? (
              <ForgeCard style={[styles.card, styles.notes]}>
                <View style={styles.loading}>
                  <Icon name="info" size={scaleUI(20)} color={theme.textSecondary} />
                  <Text style={styles.title}>{t('dataTransfer.importDetails')}</Text>
                </View>
                {draft.limitations.map((limitation) => (
                  <Text key={limitation} style={styles.copy}>
                    {limitation}
                  </Text>
                ))}
              </ForgeCard>
            ) : null
          }
        />
        {editingResolution ? (
          <ForgeActionSheet
            visible={matchActions}
            title={t('common.exercise')}
            description={editingResolution.name}
            accessibilityLabel={t('dataTransfer.exerciseChoices')}
            onClose={() => setMatchActions(false)}
            onClosed={() => {
              if (pickerRequested.current) {
                pickerRequested.current = false;
                setPickerOpen(true);
              }
            }}
            actions={[
              {
                label: t('dataTransfer.chooseFromLibrary'),
                icon: 'layers',
                onPress: () => {
                  pickerRequested.current = true;
                },
              },
              {
                label: t('dataTransfer.keepAsCustom', { name: editingResolution.name }),
                icon: 'sparkles',
                onPress: () =>
                  updateResolution(
                    editingResolution.key,
                    customCsvExercise(editingResolution),
                    true,
                  ),
              },
            ]}
          />
        ) : null}
        {pickerOpen ? (
          <AddExerciseSheet
            visible
            title={t('common.exercises')}
            selectionLimit={1}
            persistDerivedExercises={false}
            onClose={() => setPickerOpen(false)}
            onSubmit={(chosen) => {
              const exercise = chosen[0];
              if (editing && exercise)
                updateResolution(
                  editing,
                  exercise,
                  !exercises.some((item) => item.id === exercise.id),
                );
              setPickerOpen(false);
            }}
          />
        ) : null}
        {['detected', 'matches', 'sessions'].includes(stage) ? (
          <ForgeFloatingCta
            labelStyle={busy || !canContinue ? undefined : { color: theme.textPrimary }}
            accessibilityLabel={stage === 'sessions' ? reviewLabel : t('dataTransfer.continueImport')}
            label={stage === 'sessions' ? reviewLabel : t('dataTransfer.continue')}
            icon={stage === 'sessions' ? 'check' : 'chevron-forward'}
            tone={stage === 'sessions' ? 'success' : 'neutral'}
            disabled={busy || !canContinue}
            onPress={() => {
              setError('');
              if (stage === 'detected') setStage('matches');
              else if (stage === 'matches') setStage('sessions');
              else {
                reviewed.current = Object.fromEntries(
                  sessions.map((match) => [match.workout.id, reviewStamp(match)]),
                );
                setConfirm(true);
              }
            }}
          />
        ) : null}
        <ForgeSelectionSheet
          visible={Boolean(choice)}
          title={choice?.title ?? ''}
          accessibilityLabel={choice?.title ?? ''}
          options={choice?.options ?? []}
          selectedValue={choice?.value ?? ''}
          onClose={() => setChoice(null)}
          onSelect={(value) => {
            choice?.select(value);
            setChoice(null);
          }}
        />
        <ForgeConfirmationDialog
          visible={confirm}
          title={mappingsOnly ? t('dataTransfer.saveMatchesTitle') : t('dataTransfer.readyToImport')}
          actionTreatment="form"
          message={mappingsOnly ? t('dataTransfer.workoutsUnchanged') : undefined}
          children={
            <CsvImportSummary
              rows={summaryRows({
                added: addedCount,
                replaced: replacedCount,
                duplicates: duplicateCount,
                excluded: draft?.excluded ?? 0,
                custom: customCount,
                mappings: changedMappings.length,
                routinesAdded,
                routinesReplaced,
              })}
            />
          }
          cancelLabel={t('dataTransfer.backToReview')}
          confirmLabel={
            mappingsOnly ? t('dataTransfer.saveMatches') : hasRoutines ? t('dataTransfer.importSelected') : t('dataTransfer.importWorkoutsAction')
          }
          confirmTone="success"
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            void save();
          }}
          testID="csv-import-confirmation"
        />
      </View>
    </AppScreen>
  );
}

const createStyles = (theme: import('../../../types').ForgeTheme) =>
  StyleSheet.create({
    screen: { flex: 1 },
    list: { flex: 1 },
    content: { paddingHorizontal: scaleUI(20), paddingTop: scaleUI(8), gap: 0 },
    stack: { gap: scaleUI(14), marginBottom: scaleUI(14) },
    heading: { ...typeScale.sectionTitle, color: theme.textPrimary },
    title: { ...typeScale.cardTitle, color: theme.textPrimary },
    copy: { ...typeScale.supporting, color: theme.textSecondary },
    card: { padding: scaleUI(18), gap: scaleUI(12) },
    notes: { marginTop: scaleUI(14) },
    error: { ...typeScale.supporting, color: theme.textDestructive },
    loading: { flexDirection: 'row', alignItems: 'center', gap: scaleUI(12) },
  });
