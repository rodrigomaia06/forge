import { ForgeEntityName } from '../../components/ui';
import { ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import React, { useEffect, useMemo, useState, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { AppScreen, ForgeCard, ForgeFloatingCta, ForgeText as Text, Icon, pressedFeedback, selectionHaptic } from '../../components/ui';
import { useForgeFloatingCtaClearance } from '../../components/ui/ForgeFloatingCta';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { typeScale } from '../../theme/tokens';
import type { IconName, RootStackParamList } from '../../types';
import { CompletionCheck, completionCheckFeedback } from '../activeWorkout/CompletionCheck';
import { SettingsDetailHeader } from './SettingsScreenChrome';
import { SettingsSection, settingsLayout } from './SettingsRow';
import { useNotice, useScreenNotice, type NoticeInput } from '../../state/NoticeContext';
import { canRetry, localDataErrorMessage } from '../../state/noticeCopy';
import { takePendingImport } from '../../state/pendingImport';
import { emptyImportSelection, filterTransferToSelection, transferItems, type ImportSelectionKey } from '../../data/importSelection';
import { mergeDataTransfer, type DataTransferMergeResult } from '../../data/backupRepository';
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
  const { reload: reloadSettings } = useSettings();
  const { reload: reloadPlans } = usePlans();
  const { reload: reloadWorkouts } = useWorkouts();
  const { reload: reloadExercises } = useExerciseCatalog();

  const [pending] = useState(() => takePendingImport());
  const transfer = pending?.transfer ?? null;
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
  // An item that adds nothing is already on this device: flagged and off by default, so an import adds only what's
  // genuinely new.
  const added = (key: ImportSelectionKey, id: string): number => pending?.newByItem[key].get(id) ?? 0;
  const [selection, setSelection] = useState(() => {
    const next = emptyImportSelection();
    if (items) for (const meta of CATEGORY_META) items[meta.key].forEach((item) => { if (added(meta.key, item.id)) next[meta.key].add(item.id); });
    return next;
  });
  const [expanded, setExpanded] = useState<Set<ImportSelectionKey>>(() => new Set(categories.length ? [categories[0].key] : []));
  const [headerElevated, setHeaderElevated] = useState(false);
  const [busy, setBusy] = useState(false);
  const { showNotice } = useNotice();
  const failure = useScreenNotice();
  const importingRef = useRef(false);
  // "Try again" runs the import of the latest render.
  const retryRef = useRef(() => {});

  // What is ticked is what "Try again" would import; a change makes that stale.
  useEffect(() => failure.dismiss, [selection, failure]);

  // Re-entry without a pending file (e.g. after a back swipe) has nothing to show.
  useEffect(() => { if (!transfer) navigation.goBack(); }, [transfer, navigation]);
  if (!transfer || !items) return null;

  // Counts like the result after the import: a plan with its routines, a measure with its measurements.
  const totalAdded = CATEGORY_META.reduce(
    (sum, { key }) => [...selection[key]].reduce((count, id) => count + added(key, id), sum), 0);
  const nothingNew = categories.length > 0
    && categories.every(({ key }) => items[key].every(({ id }) => !added(key, id)));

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
    if (importingRef.current || !totalAdded) return;
    importingRef.current = true;
    failure.dismiss();
    setBusy(true);
    void (async () => {
      let result: DataTransferMergeResult;
      try {
        result = await mergeDataTransfer(filterTransferToSelection(transfer, selection));
      } catch (error) {
        failure.show({
          text: t('dataTransfer.importFailed'),
          detail: localDataErrorMessage(error),
          tone: 'failure',
          action: canRetry(error) ? { label: t('common.retry'), onPress: () => retryRef.current() } : undefined,
          testID: 'import-selection-failed',
        });
        importingRef.current = false;
        setBusy(false);
        return;
      }
      try {
        await Promise.all([reloadSettings(), reloadPlans(), reloadWorkouts(), reloadExercises()]);
        showNotice({ ...importSummaryNotice(result), testID: 'import-selection-summary' });
        navigation.goBack();
      } catch {
        // The merge already succeeded; only the refresh failed.
        showNotice({
          text: t('dataTransfer.importComplete'),
          detail: t('dataTransfer.refreshFailed'),
          tone: 'warning',
          sticky: true,
          testID: 'import-selection-failed',
        });
      } finally {
        importingRef.current = false;
        setBusy(false);
      }
    })();
  };
  retryRef.current = runImport;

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
          {nothingNew ? (
            <ForgeCard style={styles.nothingNew}>
              <Icon name="verified" size={20} color={theme.textSecondary} />
              <Text style={[styles.nothingNewText, { color: theme.textSecondary }]}>{t('dataTransfer.everythingOnDevice')}</Text>
            </ForgeCard>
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
                    pressFeedbackStyle={completionCheckFeedback(allOn)}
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
                      {!added(meta.key, item.id) ? <Text style={[styles.onDeviceTag, { color: theme.textSecondary }]}>{t('dataTransfer.onDevice')}</Text> : null}
                    </Pressable>
                  );
                }) : null}
              </SettingsSection>
            );
          })}
        </ScrollView>
        <ForgeFloatingCta
          label={busy ? t('dataTransfer.importing') : t('dataTransfer.importItems', { count: totalAdded })}
          accessibilityLabel={t('dataTransfer.importItems', { count: totalAdded })}
          disabled={!totalAdded || busy}
          tone="success"
          icon="check"
          onPress={runImport}
        />
      </View>
    </AppScreen>
  );
}

function importSummaryNotice(result: DataTransferMergeResult): NoticeInput {
  const t = currentTranslate();
  const added = Object.values(result.categories).reduce((sum, count) => sum + count, 0);
  const renames = result.renamed.map(({ from, to }) => `“${from}” → “${to}”`).join(', ');
  return {
    text: added ? t('dataTransfer.itemsAdded', { count: added }) : t('dataTransfer.allAlreadyOnDevice'),
    detail: renames ? t('dataTransfer.renamed', { names: renames }) : undefined,
    tone: 'success',
  };
}

const createStyles = (theme: import('../../types').ForgeTheme) =>
  StyleSheet.create({
    screen: { flex: 1 },
    scroll: { flex: 1 },
    content: { padding: settingsLayout.screenPadding, paddingTop: settingsLayout.contentTop, gap: settingsLayout.sectionGap },
    intro: { ...typeScale.supporting, lineHeight: 20, paddingHorizontal: 6 },
    empty: { alignItems: 'center', gap: 10, paddingVertical: 48, paddingHorizontal: 24 },
    emptyText: { ...typeScale.supporting, textAlign: 'center' },
    nothingNew: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
    nothingNewText: { ...typeScale.supporting, flex: 1 },
    categoryHeader: { minHeight: 60, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
    categoryExpand: { flex: 1, minHeight: 60, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
    categoryCopy: { flex: 1, minWidth: 0 },
    categoryTitle: { ...typeScale.cardTitle, color: theme.textPrimary },
    categorySub: { ...typeScale.caption, color: theme.textSecondary, marginTop: 1 },
    itemRow: { minHeight: 56, paddingVertical: 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider },
    itemFirst: { borderTopColor: theme.border },
    itemCopy: { flex: 1, minWidth: 0 },
    itemLabel: { ...typeScale.body, color: theme.textPrimary },
    itemSub: { ...typeScale.caption, color: theme.textSecondary, marginTop: 1 },
    onDeviceTag: { ...typeScale.caption },
  });
