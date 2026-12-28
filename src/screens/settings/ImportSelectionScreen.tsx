import { ForgeEntityName } from '../../components/ui';
import { centeredPressFeedback, ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import { scaleUI } from '../../theme/scale';
import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { AppScreen, ForgeCard, ForgeConfirmationDialog, ForgeFloatingCta, ForgeText as Text, Icon, pressedFeedback, selectionHaptic } from '../../components/ui';
import { useForgeFloatingCtaClearance } from '../../components/ui/ForgeFloatingCta';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { typeScale } from '../../theme/tokens';
import type { IconName, RootStackParamList } from '../../types';
import { CompletionCheck } from '../activeWorkout/CompletionCheck';
import { SettingsDetailHeader } from './SettingsScreenChrome';
import { SettingsSection, settingsLayout } from './SettingsRow';
import { localDataErrorMessage } from './SettingsDestinationScreen';
import { takePendingImport } from '../../state/pendingImport';
import { emptyImportSelection, filterTransferToSelection, transferItems, type ImportSelectionKey } from '../../data/importSelection';
import { mergeDataTransfer, type DataTransferMergeResult, type ForgeDataTransfer } from '../../data/backupRepository';
import { useSettings } from '../../state/SettingsContext';
import { usePlans } from '../../state/PlansContext';
import { useWorkouts } from '../../state/WorkoutContext';
import { useExerciseCatalog } from '../../state/ExerciseCatalogContext';
import { currentTranslate } from '../../i18n/translate';
import { useExerciseText, useT } from '../../state/LanguageContext';

type Props = NativeStackScreenProps<RootStackParamList, 'ImportSelection'>;

const CATEGORY_META = [
  { key: 'workouts', title: 'common.workouts', icon: 'history' },
  { key: 'plans', title: 'common.plans', icon: 'layers' },
  { key: 'routines', title: 'common.routines', icon: 'book' },
  { key: 'exercises', title: 'dataTransfer.categoryExercises', icon: 'fitness' },
  { key: 'workoutTypes', title: 'dataTransfer.workoutTypesTitle', icon: 'tag' },
  { key: 'measurements', title: 'dataTransfer.categoryMeasurements', icon: 'measure' },
] as const satisfies readonly { key: ImportSelectionKey; title: string; icon: IconName }[];

export function ImportSelectionScreen({ navigation }: Props) {
  const theme = useForgeTheme();
  const t = useT();
  const exerciseText = useExerciseText();
  const styles = useThemedStyles(createStyles);
  const { bottom: bottomInset } = useSafeAreaInsets();
  const clearance = useForgeFloatingCtaClearance();
  const { reload: reloadSettings, preferences } = useSettings();
  const { reload: reloadPlans, plans, standaloneRoutines } = usePlans();
  const { reload: reloadWorkouts, completedWorkouts } = useWorkouts();
  const { reload: reloadExercises, customExercises } = useExerciseCatalog();

  const [transfer] = useState<ForgeDataTransfer | null>(() => takePendingImport());
  const items = useMemo(() => {
    if (!transfer) return null;
    const next = transferItems(transfer);
    // Custom exercise names and groups follow the exercise language, which the data layer does not read.
    next.exercises = transfer.customExercises.map((exercise, index) => ({
      ...next.exercises[index],
      label: exercise.name ? exerciseText.catalogName(exercise) : next.exercises[index].label,
      sublabel: exerciseText.group(exercise.group),
    }));
    return next;
  }, [transfer, t, exerciseText]);
  const categories = useMemo(
    () => (items ? CATEGORY_META.filter((meta) => items[meta.key].length > 0) : []),
    [items],
  );
  // Records already on this device — used to flag them and default them off, so
  // an import adds only what's genuinely new.
  const onDevice = useMemo<Record<ImportSelectionKey, Set<string>>>(() => ({
    workouts: new Set(completedWorkouts.map((w) => w.id)),
    plans: new Set(plans.map((p) => p.id)),
    routines: new Set(standaloneRoutines.map((r) => r.id)),
    exercises: new Set(customExercises.map((e) => e.id)),
    workoutTypes: new Set(preferences.workoutTypes.map((t) => t.id)),
    measurements: new Set(preferences.dailyMeasurementDefinitions.map((d) => d.id)),
  }), [completedWorkouts, plans, standaloneRoutines, customExercises, preferences]);
  const [selection, setSelection] = useState(() => {
    const next = emptyImportSelection();
    if (items) for (const meta of CATEGORY_META) items[meta.key].forEach((item) => { if (!onDevice[meta.key].has(item.id)) next[meta.key].add(item.id); });
    return next;
  });
  const [expanded, setExpanded] = useState<Set<ImportSelectionKey>>(() => new Set(categories.length ? [categories[0].key] : []));
  const [headerElevated, setHeaderElevated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ title: string; message: string } | null>(null);
  const [summary, setSummary] = useState<DataTransferMergeResult | null>(null);

  // Re-entry without a pending file (e.g. after a back swipe) has nothing to show.
  useEffect(() => { if (!transfer) navigation.goBack(); }, [transfer, navigation]);
  if (!transfer || !items) return null;

  const totalSelected = CATEGORY_META.reduce((sum, meta) => sum + selection[meta.key].size, 0);

  const toggleItem = (key: ImportSelectionKey, id: string): void => {
    selectionHaptic();
    setSelection((prev) => {
      const next = { ...prev, [key]: new Set(prev[key]) };
      if (next[key].has(id)) next[key].delete(id);
      else next[key].add(id);
      return next;
    });
  };
  const toggleAll = (key: ImportSelectionKey): void => {
    selectionHaptic();
    setSelection((prev) => {
      const all = items[key];
      const allOn = all.every((item) => prev[key].has(item.id));
      return { ...prev, [key]: allOn ? new Set() : new Set(all.map((item) => item.id)) };
    });
  };
  const toggleExpanded = (key: ImportSelectionKey): void => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const runImport = (): void => {
    if (busy || !totalSelected) return;
    setBusy(true);
    void (async () => {
      let result: DataTransferMergeResult;
      try {
        result = await mergeDataTransfer(filterTransferToSelection(transfer, selection));
      } catch (error) {
        setFailure({ title: t('dataTransfer.importFailed'), message: localDataErrorMessage(error) });
        setBusy(false);
        return;
      }
      try {
        await Promise.all([reloadSettings(), reloadPlans(), reloadWorkouts(), reloadExercises()]);
        setSummary(result);
      } catch {
        // The merge already succeeded; only the refresh failed.
        setFailure({ title: t('dataTransfer.importComplete'), message: t('dataTransfer.refreshFailed') });
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <AppScreen edges={['top']} backgroundColor={theme.background}>
      <View style={styles.screen}>
        <SettingsDetailHeader title={t('dataTransfer.importTitle')} navigation={navigation} elevated={headerElevated} />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: clearance + bottomInset }]}
          showsVerticalScrollIndicator={false}
          onScroll={(event) => setHeaderElevated(event.nativeEvent.contentOffset.y > 1)}
          scrollEventThrottle={16}
        >
          <Text style={[styles.intro, { color: theme.textSecondary }]}>{t('dataTransfer.selectionIntro')}</Text>
          {categories.length === 0 ? (
            <View style={styles.empty}>
              <Icon name="database-import" size={30} color={theme.textSecondary} />
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>{t('dataTransfer.noImportable')}</Text>
            </View>
          ) : null}
          {categories.map((meta) => {
            const all = items[meta.key];
            const title = t(meta.title);
            const selected = selection[meta.key];
            const allOn = all.every((item) => selected.has(item.id));
            const someOn = !allOn && all.some((item) => selected.has(item.id));
            const isExpanded = expanded.has(meta.key);
            return (
              <SettingsSection key={meta.key}>
                <View style={styles.categoryHeader}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: allOn }}
                    accessibilityLabel={t(allOn ? 'dataTransfer.deselectAllIn' : 'dataTransfer.selectAllIn', { title })}
                    onPress={() => toggleAll(meta.key)}
                    hitSlop={10}
                    pressFeedbackStyle={centeredPressFeedback(scaleUI(30), scaleUI(15))}
                  >
                    <CompletionCheck selected={allOn} partial={someOn} tone="interactive" />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('dataTransfer.sectionSelected', { title, selected: selected.size, total: all.length })}
                    onPress={() => toggleExpanded(meta.key)}
                    style={({ pressed }) => [styles.categoryExpand, pressed && pressedFeedback]}
                  >
                    <Icon name={meta.icon} size={20} color={theme.textSecondary} />
                    <View style={styles.categoryCopy}>
                      <Text style={styles.categoryTitle}>{title}</Text>
                      <Text style={styles.categorySub}>{t('dataTransfer.selectedOf', { selected: selected.size, total: all.length })}</Text>
                    </View>
                    <Icon name={isExpanded ? 'chevron-down' : 'chevron-forward'} size={18} color={theme.textSecondary} />
                  </Pressable>
                </View>
                {isExpanded ? all.map((item, index) => {
                  const checked = selected.has(item.id);
                  return (
                    <Pressable
                      key={item.id}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked }}
                      accessibilityLabel={item.label}
                      onPress={() => toggleItem(meta.key, item.id)}
                      style={({ pressed }) => [styles.itemRow, index === 0 && styles.itemFirst, pressed && pressedFeedback]}
                    >
                      <CompletionCheck selected={checked} tone="interactive" />
                      <View style={styles.itemCopy}>
                        <ForgeEntityName style={styles.itemLabel} presentation="full">{item.label}</ForgeEntityName>
                        {item.sublabel ? <ForgeEntityName style={styles.itemSub} presentation="full">{item.sublabel}</ForgeEntityName> : null}
                      </View>
                      {onDevice[meta.key].has(item.id) ? <Text style={[styles.onDeviceTag, { color: theme.textSecondary }]}>{t('dataTransfer.onDevice')}</Text> : null}
                    </Pressable>
                  );
                }) : null}
              </SettingsSection>
            );
          })}
        </ScrollView>
        <ForgeFloatingCta
          label={busy ? t('dataTransfer.importing') : t('dataTransfer.importItems', { count: totalSelected })}
          accessibilityLabel={t('dataTransfer.importItems', { count: totalSelected })}
          disabled={!totalSelected || busy}
          tone="success"
          icon="check"
          onPress={runImport}
        />
        <ForgeConfirmationDialog
          visible={Boolean(failure)}
          title={failure?.title ?? ''}
          message={failure?.message ?? ''}
          cancelLabel={t('common.done')}
          confirmLabel={t('common.done')}
          confirmTone="neutral"
          showCancel={false}
          onCancel={() => setFailure(null)}
          onConfirm={() => setFailure(null)}
          testID="import-selection-failed"
        />
        <ForgeConfirmationDialog
          visible={Boolean(summary)}
          title={t('dataTransfer.importComplete')}
          message={summary ? importSummaryMessage(summary) : ''}
          cancelLabel={t('common.done')}
          confirmLabel={t('common.done')}
          confirmTone="success"
          showCancel={false}
          onCancel={() => { setSummary(null); navigation.goBack(); }}
          onConfirm={() => { setSummary(null); navigation.goBack(); }}
          testID="import-selection-summary"
        />
      </View>
    </AppScreen>
  );
}

function importSummaryMessage(result: DataTransferMergeResult): string {
  const t = currentTranslate();
  const labels = {
    workouts: 'workoutsPhrase', plans: 'plansAndRoutinesPhrase', exercises: 'customExercisesPhrase', workoutTypes: 'workoutTypesPhrase', measurements: 'measurementsPhrase',
  } as const;
  const added = (Object.entries(result.categories) as Array<[keyof typeof labels, number]>)
    .filter(([, n]) => n > 0)
    .map(([key, count]) => t(`dataTransfer.${labels[key]}`, { count }));
  const base = added.length ? t('dataTransfer.selectionAdded', { items: added.join(', ') }) : t('dataTransfer.allAlreadyOnDevice');
  if (result.renamed.length) {
    const names = result.renamed.map(({ from, to }) => `“${from}” → “${to}”`).join(', ');
    return `${base}\n\n${t('dataTransfer.renamed', { names })}`;
  }
  return base;
}

const createStyles = (theme: import('../../types').ForgeTheme) =>
  StyleSheet.create({
    screen: { flex: 1 },
    scroll: { flex: 1 },
    content: { padding: settingsLayout.screenPadding, paddingTop: settingsLayout.contentTop, gap: settingsLayout.sectionGap },
    intro: { ...typeScale.supporting, lineHeight: 20, paddingHorizontal: 6 },
    empty: { alignItems: 'center', gap: 10, paddingVertical: 48, paddingHorizontal: 24 },
    emptyText: { ...typeScale.supporting, textAlign: 'center' },
    categoryHeader: { minHeight: 60, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
    categoryExpand: { flex: 1, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12 },
    categoryCopy: { flex: 1, minWidth: 0 },
    categoryTitle: { ...typeScale.cardTitle, color: theme.textPrimary },
    categorySub: { ...typeScale.caption, color: theme.textSecondary, marginTop: 1 },
    itemRow: { minHeight: 56, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider },
    itemFirst: { borderTopColor: theme.border },
    itemCopy: { flex: 1, minWidth: 0 },
    itemLabel: { ...typeScale.body, color: theme.textPrimary },
    itemSub: { ...typeScale.caption, color: theme.textSecondary, marginTop: 1 },
    onDeviceTag: { ...typeScale.caption },
  });
