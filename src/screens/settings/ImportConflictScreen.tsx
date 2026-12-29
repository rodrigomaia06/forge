import { ForgeEntityName } from '../../components/ui';
import { ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { AppScreen, Button, ForgeConfirmationDialog, ForgeFloatingCta, ForgeText as Text, Icon, pressedFeedback, selectionHaptic } from '../../components/ui';
import { useForgeFloatingCtaClearance } from '../../components/ui/ForgeFloatingCta';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { typeScale } from '../../theme/tokens';
import type { IconName, RootStackParamList } from '../../types';
import { CompletionCheck, completionCheckFeedback } from '../activeWorkout/CompletionCheck';
import { SettingsDetailHeader } from './SettingsScreenChrome';
import { SettingsSection, settingsLayout } from './SettingsRow';
import { resolveWorkoutTypeIcon } from './workoutTypeIcon';
import { takePendingConflict } from '../../state/pendingConflict';
import { mergeDataTransfer, type DataTransferMergeResult } from '../../data/backupRepository';
import { recordDiagnostic } from '../../data/diagnosticsRepository';
import type { ShareChange, ShareConflict, ShareResolution } from '../../data/importDiff';
import { localDataErrorMessage, mergeSummaryMessage } from './SettingsDestinationScreen';
import { useSettings } from '../../state/SettingsContext';
import { usePlans } from '../../state/PlansContext';
import { useWorkouts } from '../../state/WorkoutContext';
import { useExerciseCatalog } from '../../state/ExerciseCatalogContext';
import { currentTranslate } from '../../i18n/translate';
import { taxonomyText } from '../../i18n/taxonomy';
import { useExerciseText, useT } from '../../state/LanguageContext';
import type { ExerciseText } from '../../domain/exercises/exerciseText';

type Props = NativeStackScreenProps<RootStackParamList, 'ImportConflict'>;

const REPLACES_KEY = {
  routine: 'replacesRoutine', plan: 'replacesPlan', workout: 'replacesWorkout', exercise: 'replacesExercise',
} as const satisfies Record<ShareConflict['kind'], string>;
// The child a conflict groups under, and the section header icon for it.
const CHILD_GROUP: Record<ShareConflict['kind'], { title: 'common.exercises' | 'common.routines'; icon: IconName } | null> = {
  routine: { title: 'common.exercises', icon: 'fitness' },
  workout: { title: 'common.exercises', icon: 'fitness' },
  plan: { title: 'common.routines', icon: 'book' },
  exercise: null,
};
const CHANGE_MARKER: Record<ShareChange['type'], string> = { added: '+', removed: '−', changed: '~' };

type Group = { key: 'details' | 'children'; title: string; icon: IconName; changes: ShareChange[] };

export function ImportConflictScreen({ navigation }: Props) {
  const theme = useForgeTheme();
  const t = useT();
  const exerciseText = useExerciseText();
  const styles = useThemedStyles(createStyles);
  const { bottom: bottomInset } = useSafeAreaInsets();
  const clearance = useForgeFloatingCtaClearance();
  const { reload: reloadSettings, preferences } = useSettings();
  const { reload: reloadPlans } = usePlans();
  const { reload: reloadWorkouts } = useWorkouts();
  const { reload: reloadExercises } = useExerciseCatalog();

  const [pending] = useState(() => takePendingConflict());
  const [headerElevated, setHeaderElevated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ title: string; message: string } | null>(null);
  const [summary, setSummary] = useState<DataTransferMergeResult | null>(null);
  // Every change unit defaults to CHECKED: all-checked "Update" == a full replace.
  const [checked, setChecked] = useState<Set<string>>(
    () => new Set(pending ? pending.conflict.changes.map((change) => change.id) : []),
  );
  const [expanded, setExpanded] = useState<Set<Group['key']>>(() => new Set(['details', 'children']));

  // Re-entry without a stashed conflict (e.g. a back swipe that re-mounts) has
  // nothing to resolve.
  useEffect(() => { if (!pending) navigation.goBack(); }, [pending, navigation]);

  const groups = useMemo<Group[]>(() => {
    if (!pending) return [];
    const child = CHILD_GROUP[pending.conflict.kind];
    const details = pending.conflict.changes.filter((change) => change.group === 'field');
    const children = pending.conflict.changes.filter((change) => change.group === 'child');
    const out: Group[] = [];
    if (details.length) out.push({ key: 'details', title: t('dataTransfer.details'), icon: 'replace', changes: details });
    if (child && children.length) out.push({ key: 'children', title: t(child.title), icon: child.icon, changes: children });
    return out;
  }, [pending, t]);

  if (!pending) return null;
  const { conflict } = pending;
  const leadIcon = leadItemIcon(conflict, preferences.workoutTypes);

  const toggleUnit = (id: string): void => {
    selectionHaptic();
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleGroup = (group: Group): void => {
    selectionHaptic();
    setChecked((prev) => {
      const allOn = group.changes.every((change) => prev.has(change.id));
      const next = new Set(prev);
      for (const change of group.changes) {
        if (allOn) next.delete(change.id);
        else next.add(change.id);
      }
      return next;
    });
  };
  const toggleExpanded = (key: Group['key']): void => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const resolve = (resolution: ShareResolution): void => {
    if (busy) return;
    setBusy(true);
    void (async () => {
      let result: DataTransferMergeResult;
      try {
        result = await mergeDataTransfer(pending.transfer, pending.selection, resolution);
      } catch (error) {
        setFailure({ title: t('dataTransfer.importFailed'), message: localDataErrorMessage(error) });
        setBusy(false);
        return;
      }
      try {
        await Promise.all([reloadSettings(), reloadPlans(), reloadWorkouts(), reloadExercises()]);
        await recordDiagnostic('data-imported');
        setSummary(result);
      } catch {
        // The merge already succeeded; only the refresh failed.
        setFailure({ title: t('dataTransfer.importComplete'), message: t('dataTransfer.refreshFailed') });
      } finally {
        setBusy(false);
      }
    })();
  };

  const childIconFor = (change: ShareChange): IconName =>
    conflict.kind === 'plan' ? resolveWorkoutTypeIcon(change.childType, preferences.workoutTypes) : 'fitness';

  return (
    <AppScreen edges={['top']} backgroundColor={theme.background}>
      <View style={styles.screen} testID="import-conflict-screen">
        <SettingsDetailHeader title={t('dataTransfer.reviewUpdate')} navigation={navigation} elevated={headerElevated} backAccessibilityLabel={t('dataTransfer.cancelImport')} />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: clearance + bottomInset }]}
          showsVerticalScrollIndicator={false}
          onScroll={(event) => setHeaderElevated(event.nativeEvent.contentOffset.y > 1)}
          scrollEventThrottle={16}
        >
          <View style={styles.lead}>
            <View style={styles.leadHead}>
              <View testID="import-conflict-lead-icon">
                <Icon name={leadIcon} size={20} color={theme.textSecondary} />
              </View>
              <ForgeEntityName style={styles.leadTitle} presentation="full">{conflict.name}</ForgeEntityName>
            </View>
            <Text style={styles.leadSub}>{t(`dataTransfer.${REPLACES_KEY[conflict.kind]}`)}</Text>
            <Text style={styles.leadSummary}>{t('dataTransfer.chooseWhatToKeep', { summary: conflict.summary })}</Text>
          </View>
          {groups.map((group) => {
            const allOn = group.changes.every((change) => checked.has(change.id));
            const someOn = !allOn && group.changes.some((change) => checked.has(change.id));
            const isExpanded = expanded.has(group.key);
            const selectedCount = group.changes.filter((change) => checked.has(change.id)).length;
            const showChildIcon = group.key === 'children';
            return (
              <SettingsSection key={group.key}>
                <View style={styles.groupHeader}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: allOn }}
                    accessibilityLabel={t(allOn ? 'dataTransfer.deselectAllIn' : 'dataTransfer.selectAllIn', { title: group.title })}
                    onPress={() => toggleGroup(group)}
                    hitSlop={10}
                    pressFeedbackStyle={completionCheckFeedback(allOn)}
                  >
                    <CompletionCheck selected={allOn} partial={someOn} tone="interactive" />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('dataTransfer.sectionSelected', { title: group.title, selected: selectedCount, total: group.changes.length })}
                    onPress={() => toggleExpanded(group.key)}
                    style={({ pressed }) => [styles.groupExpand, pressed && pressedFeedback]}
                  >
                    <Icon name={group.icon} size={20} color={theme.textSecondary} />
                    <View style={styles.groupCopy}>
                      <Text style={styles.groupTitle}>{group.title}</Text>
                      <Text style={styles.groupSub}>{t('dataTransfer.selectedOf', { selected: selectedCount, total: group.changes.length })}</Text>
                    </View>
                    <Icon name={isExpanded ? 'chevron-down' : 'chevron-forward'} size={18} color={theme.textSecondary} />
                  </Pressable>
                </View>
                {isExpanded ? group.changes.map((change, index) => {
                  const isChecked = checked.has(change.id);
                  const label = change.childExercise ? exerciseText.name(change.childExercise) : change.label;
                  const detail = changeDetail(change, exerciseText);
                  return (
                    <Pressable
                      key={change.id}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: isChecked }}
                      accessibilityLabel={label}
                      onPress={() => toggleUnit(change.id)}
                      style={({ pressed }) => [styles.itemRow, index === 0 && styles.itemFirst, pressed && pressedFeedback]}
                    >
                      <CompletionCheck selected={isChecked} tone="interactive" />
                      {showChildIcon ? (
                        <View testID={`import-conflict-icon-${change.id}`}>
                          <Icon name={childIconFor(change)} size={20} color={theme.textSecondary} />
                        </View>
                      ) : null}
                      <View style={styles.itemCopy}>
                        <ForgeEntityName style={styles.itemLabel} presentation="full">{label}</ForgeEntityName>
                        {detail ? <ForgeEntityName style={styles.itemSub} presentation="full">{detail}</ForgeEntityName> : null}
                      </View>
                      <Text
                        style={[styles.marker, { color: markerColor(change.type, theme) }]}
                        accessibilityLabel={changeAccessibility(change.type)}
                      >
                        {CHANGE_MARKER[change.type]}
                      </Text>
                    </Pressable>
                  );
                }) : null}
              </SettingsSection>
            );
          })}
          <View style={styles.secondaryActions}>
            <Button label={t('dataTransfer.keepBoth')} variant="outline" onPress={() => resolve('keepBoth')} disabled={busy} style={styles.secondaryButton} />
            <Button label={t('dataTransfer.skip')} variant="ghost" tone="destructive" onPress={() => resolve('skip')} disabled={busy} style={styles.secondaryButton} />
          </View>
        </ScrollView>
        <ForgeFloatingCta
          label={t('dataTransfer.update')}
          accessibilityLabel={t('dataTransfer.update')}
          disabled={busy || checked.size === 0}
          tone="success"
          icon="check"
          onPress={() => resolve({ kind: 'update', selectedIds: [...checked] })}
        />
        <ForgeConfirmationDialog
          visible={Boolean(failure)}
          title={failure?.title ?? ''}
          message={failure?.message ?? ''}
          cancelLabel={t('common.ok')}
          confirmLabel={t('common.ok')}
          confirmTone="neutral"
          showCancel={false}
          onCancel={() => setFailure(null)}
          onConfirm={() => setFailure(null)}
          testID="import-conflict-failed"
        />
        <ForgeConfirmationDialog
          visible={Boolean(summary)}
          title={t('dataTransfer.importComplete')}
          message={summary ? mergeSummaryMessage(summary) : ''}
          cancelLabel={t('common.done')}
          confirmLabel={t('common.done')}
          confirmTone="success"
          showCancel={false}
          onCancel={() => { setSummary(null); navigation.goBack(); }}
          onConfirm={() => { setSummary(null); navigation.goBack(); }}
          testID="import-conflict-summary"
        />
      </View>
    </AppScreen>
  );
}

function leadItemIcon(conflict: ShareConflict, workoutTypes: import('../../types').WorkoutTypePreference[]): IconName {
  if (conflict.kind === 'plan') return 'layers';
  if (conflict.kind === 'exercise') return 'fitness';
  return resolveWorkoutTypeIcon(conflict.type, workoutTypes);
}

function markerColor(type: ShareChange['type'], theme: import('../../types').ForgeTheme): string {
  if (type === 'added') return theme.success;
  if (type === 'removed') return theme.textDestructive;
  return theme.textSecondary;
}

function changeAccessibility(type: ShareChange['type']): string {
  const t = currentTranslate();
  return type === 'added' ? t('dataTransfer.changeAdded') : type === 'removed' ? t('dataTransfer.changeRemoved') : t('dataTransfer.changeChanged');
}

/** Field values are stored in English; show the ones that name a taxonomy or equipment translated. */
function changeDetail(change: ShareChange, exerciseText: ExerciseText): string | undefined {
  const kind = change.field?.key;
  if (!change.values) return change.detail;
  const t = currentTranslate();
  const shown = (value: string): string => {
    if (!value) return value;
    if (kind === 'type') return taxonomyText(t, 'workoutTypes', value);
    if (kind === 'primaryMuscle') return taxonomyText(t, 'muscles', value);
    if (kind === 'category') return taxonomyText(t, 'categories', value);
    if (kind === 'equipment') return exerciseText.equipment(value);
    return value;
  };
  const { before, after } = change.values;
  return change.type === 'added' ? shown(after) : change.type === 'removed' ? shown(before) : `${shown(before)} → ${shown(after)}`;
}

const createStyles = (theme: import('../../types').ForgeTheme) =>
  StyleSheet.create({
    screen: { flex: 1 },
    scroll: { flex: 1 },
    content: { padding: settingsLayout.screenPadding, paddingTop: settingsLayout.contentTop, gap: settingsLayout.sectionGap },
    lead: { gap: 6, paddingHorizontal: 6 },
    leadHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    leadTitle: { flex: 1, ...typeScale.sectionTitle, color: theme.textPrimary },
    leadSub: { ...typeScale.supporting, lineHeight: 20, color: theme.textSecondary },
    leadSummary: { ...typeScale.caption, color: theme.textSecondary },
    groupHeader: { minHeight: 60, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
    groupExpand: { flex: 1, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12 },
    groupCopy: { flex: 1, minWidth: 0 },
    groupTitle: { ...typeScale.cardTitle, color: theme.textPrimary },
    groupSub: { ...typeScale.caption, color: theme.textSecondary, marginTop: 1 },
    itemRow: { minHeight: 56, paddingVertical: 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider },
    itemFirst: { borderTopColor: theme.border },
    itemCopy: { flex: 1, minWidth: 0 },
    itemLabel: { ...typeScale.body, color: theme.textPrimary },
    itemSub: { ...typeScale.caption, color: theme.textSecondary, marginTop: 1 },
    marker: { ...typeScale.controlLabel, width: 14, textAlign: 'center' },
    secondaryActions: { flexDirection: 'row', gap: 8 },
    // The longer label takes the larger share.
    secondaryButton: { flexGrow: 1, flexShrink: 1 },
  });
