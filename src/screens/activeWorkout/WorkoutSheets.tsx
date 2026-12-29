import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import { scaleUI } from '../../theme/scale';
import { trackingModeLabel } from '../../domain/exercises/tracking';
import { TrackingChoices, type TrackingConfirmation } from './TrackingChoices';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import {
  Button,
  ForgeActionSheet,
  ForgeConfirmationDialog,
  ForgeBottomSheet,
  ForgeBottomSheetHandle,
  ForgeCard,
  ForgeCatalogFilterContent,
  ForgeDurationWheel,
  ForgeEditorBackButton,
  ForgeFloatingCta,
  ForgeSearchField,
  ForgeSheetHeader,
  ForgeText as Text,
  ForgeExerciseName,
  ForgeTextInput as TextInput,
  HeaderAction,
  Icon,
} from '../../components/ui';
import { forgeSheetHeader } from '../../components/ui/ForgeBottomSheet';
import { useForgeFloatingCtaClearance } from '../../components/ui/ForgeFloatingCta';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { typeScale } from '../../theme/tokens';
import { forgeMotion, useForgeReducedMotion } from '../../theme/motion';
import type { ExerciseCatalogItem } from '../../data/exerciseCatalog';
import { exerciseCatalogById } from '../../data/exerciseCatalog';
import { useExerciseCatalog } from '../../state/ExerciseCatalogContext';
import { useSettings } from '../../state/SettingsContext';
import { CompletionCheck } from './CompletionCheck';

import { animateLayout, animateSheetContent, lightHaptic, mediumHaptic, selectionHaptic } from './activeWorkoutFeedback';
import type { RootStackParamList, Workout, WorkoutExercise } from '../../types';
import { WarmupSetsContent } from './ExerciseOptionSheets';
import { catalogFacets, filterCatalog, groupCatalogByPrimaryEquipment } from '../../domain/exercises/catalogSelectors';
import {
  buildVariationFamily,
  hasComposableInputs,
  resolveVariationPalette,
  variationAxes,
  variationAxisLabel,
  type ResolvedVariation,
  type VariationFamily,
} from '../../domain/exercises/variationResolver';
import {
  catalogFilterCount,
  emptyCatalogFilters,
  type CatalogFilterFacet,
  type CatalogFilterState,
} from '../../components/ui';
import { useExerciseText, useT } from '../../state/LanguageContext';
import { taxonomyText } from '../../i18n/taxonomy';

type CatalogMovementData = {
  category: string;
  group: string;
  variations: ExerciseCatalogItem[];
  family: VariationFamily;
  equipmentGroups: { equipment: string; exercises: ExerciseCatalogItem[] }[];
  first: boolean;
  last: boolean;
};
const EMPTY_SELECTION: ReadonlySet<string> = new Set();

type VariationResolution = { direct: ExerciseCatalogItem[]; choices: ResolvedVariation[] };

const EMPTY_CATALOG: ExerciseCatalogItem[] = [];

/** Options follow their visible label; while labels equal their values (English) the value order stays. */
function inLabelOrder<Option extends { value: string; label: string }>(options: Option[]): Option[] {
  return options.some((option) => option.label !== option.value)
    ? [...options].sort((left, right) => left.label.localeCompare(right.label))
    : options;
}

export const AddExerciseSheet = React.memo(function AddExerciseSheet({
  visible,
  session = 0,
  workoutType,
  selectionLimit,
  title,
  persistDerivedExercises = true,
  onClose,
  onClosed,
  onSubmit,
}: {
  visible: boolean;
  /** Changes for each opening so the same sheet instance can start cleanly. */
  session?: number;
  /** The active workout or editor type provides a removable initial scope. */
  workoutType?: string;
  /** Replacement uses the same catalogue surface but must choose one movement. */
  selectionLimit?: number;
  title?: string;
  /** Import keeps newly resolved variations in its draft until the atomic save. */
  persistDerivedExercises?: boolean;
  onClose: () => void;
  onClosed?: () => void;
  onSubmit: (exercises: ExerciseCatalogItem[]) => void;
}) {
  const reducedMotion = useForgeReducedMotion();
  const t = useT();
  const exerciseText = useExerciseText();
  const { exercises: exerciseCatalog, addCustomExercise } = useExerciseCatalog();
  const { preferences } = useSettings();
  const theme = useForgeTheme();
  const dashboardTheme = theme;
  const styles = useThemedStyles(createStyles);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [modifierSelections, setModifierSelections] = useState<ReadonlyMap<string, ReadonlySet<string>>>(() => new Map());
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [variationResolution, setVariationResolution] = useState<VariationResolution | null>(null);
  const [filters, setFilters] = useState<CatalogFilterState>(emptyCatalogFilters());
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const [expandedEquipment, setExpandedEquipment] = useState<string | null>(null);
  const initializedSession = useRef<number | null>(null);
  const floatingCtaClearance = useForgeFloatingCtaClearance();
  // The sheet's handle, title, close, and search field are usable the moment it
  // opens. The full-catalogue index build (search + facets) is deferred until the
  // sheet entrance has settled, so a compact loading state fills the list body on
  // first open instead of the entrance waiting on it.
  const [catalogueReady, setCatalogueReady] = useState(false);
  useEffect(() => {
    if (!visible) {
      setCatalogueReady(false);
      return undefined;
    }
    // Yield one frame so the sheet entrance and its header/search paint before
    // the full-catalogue index build runs.
    const frame = requestAnimationFrame(() => setCatalogueReady(true));
    return () => cancelAnimationFrame(frame);
  }, [visible]);
  const projectionCatalog = catalogueReady ? exerciseCatalog : EMPTY_CATALOG;
  const defaultTypeIds = useMemo(() => {
    const name = workoutType?.trim().toLocaleLowerCase();
    if (!name) return [];
    return preferences.workoutTypes
      .filter((type) => type.name.trim().toLocaleLowerCase() === name)
      .map((type) => type.id);
  }, [preferences.workoutTypes, workoutType]);
  // Settings hydration reconstructs its workout-type array even when the
  // resolved IDs have not changed. Keep this scalar stable so an in-flight
  // catalogue search is never reset by that harmless provider refresh.
  const defaultTypeKey = defaultTypeIds.join('\u0001');
  const filterFacets = useMemo<CatalogFilterFacet[]>(() => {
    const optionsFor = (draft: CatalogFilterState, includeEquipment: boolean) => {
      const scoped = filterCatalog(projectionCatalog, {
        types: draft.types,
        equipment: includeEquipment ? draft.equipment : [],
        includeGroupInSearch: false,
      });
      return scoped;
    };
    const equipmentOptions = (values: string[]) =>
      inLabelOrder(values.map((value) => ({ value, label: exerciseText.equipment(value) })));
    const categoryOptions = (items: ExerciseCatalogItem[]) =>
      inLabelOrder([...new Set(items.map((exercise) => exercise.category))].sort()
        .map((value) => ({ value, label: taxonomyText(t, 'categories', value) })));
    return [
      {
        key: 'types', title: t('live.filterWorkoutType'), icon: 'layers',
        options: preferences.workoutTypes.filter((type) => !type.hidden).map((type) => ({ value: type.id, label: taxonomyText(t, 'workoutTypes', type.name) })),
      },
      {
        key: 'equipment', title: t('live.filterEquipment'), icon: 'fitness-outline',
        options: equipmentOptions(catalogFacets(projectionCatalog).equipment),
        optionsFor: (draft) => equipmentOptions(catalogFacets(optionsFor(draft, false)).equipment),
      },
      {
        key: 'exerciseCategories', title: t('live.filterCategory'), icon: 'activity',
        options: categoryOptions(projectionCatalog),
        optionsFor: (draft) => categoryOptions(optionsFor(draft, true)),
      },
    ];
  }, [exerciseText, projectionCatalog, preferences.workoutTypes, t]);
  const filteredExercises = useMemo(
    () => filterCatalog(projectionCatalog, {
      query,
      types: filters.types,
      equipment: filters.equipment,
      exerciseCategories: filters.exerciseCategories,
      includeGroupInSearch: false,
      language: exerciseText.language,
    }),
    [exerciseText, projectionCatalog, filters.equipment, filters.exerciseCategories, filters.types, query],
  );
  const allVariantsByGroup = useMemo(() => {
    const groups = new Map<string, ExerciseCatalogItem[]>();
    exerciseCatalog.forEach((exercise) => {
      const key = `${exercise.category}\u0001${exercise.group}`;
      const current = groups.get(key) ?? [];
      current.push(exercise);
      groups.set(key, current);
    });
    return groups;
  }, [exerciseCatalog]);
  const groupedExercises = useMemo<CatalogMovementData[]>(() => {
    const categories = new Map<string, Map<string, ExerciseCatalogItem[]>>();
    filteredExercises.forEach((exercise) => {
      const groups = categories.get(exercise.category) ?? new Map<string, ExerciseCatalogItem[]>();
      const variations = groups.get(exercise.group) ?? [];
      variations.push(exercise);
      groups.set(exercise.group, variations);
      categories.set(exercise.category, groups);
    });
    return [...categories].flatMap(([category, groups]) =>
      [...groups].map(([group, variations], index) => ({
        category, group, variations,
        family: buildVariationFamily(variations),
        equipmentGroups: groupCatalogByPrimaryEquipment(variations).map(([equipment, exercises]) => ({ equipment, exercises })),
        first: index === 0, last: index === groups.size - 1,
      })),
    );
  }, [filteredExercises]);
  const activeFilterCount = catalogFilterCount(filters);
  const toggleExercise = useCallback((exercise: ExerciseCatalogItem): void => {
    Keyboard.dismiss();
    lightHaptic();
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(exercise.id)) next.delete(exercise.id);
      else {
        if (selectionLimit === 1) next.clear();
        next.add(exercise.id);
      }
      return next;
    });
  }, [selectionLimit]);
  const toggleModifier = useCallback((familyKey: string, inputId: string): void => {
    Keyboard.dismiss();
    lightHaptic();
    setModifierSelections((current) => {
      const next = new Map(current);
      const values = new Set(current.get(familyKey) ?? []);
      if (values.has(inputId)) values.delete(inputId); else values.add(inputId);
      if (values.size) next.set(familyKey, values); else next.delete(familyKey);
      return next;
    });
  }, []);
  const toggleGroup = useCallback((key: string, expanded: boolean): void => {
    Keyboard.dismiss();
    selectionHaptic();
    animateSheetContent(reducedMotion);
    setExpandedGroup(expanded ? null : key);
    setExpandedEquipment(null);
  }, [reducedMotion]);
  const toggleEquipment = useCallback((key: string, expanded: boolean): void => {
    Keyboard.dismiss();
    selectionHaptic();
    animateSheetContent(reducedMotion);
    setExpandedEquipment(expanded ? null : key);
  }, [reducedMotion]);
  const reset = useCallback((): void => {
    Keyboard.dismiss();
    setQuery('');
    setSelected(new Set());
    setModifierSelections(new Map());
    setFiltersOpen(false);
    setVariationResolution(null);
    setFilters({ ...emptyCatalogFilters(), types: defaultTypeKey ? defaultTypeKey.split('\u0001') : [] });
    setExpandedGroup(null);
    setExpandedEquipment(null);
  }, [defaultTypeKey]);
  useEffect(() => {
    if (!visible) {
      initializedSession.current = null;
      return;
    }
    // A modal can render more than once while its host route and settings
    // settle. Reset only once per explicitly opened picker session; otherwise
    // an innocent render can clear a just-tapped exercise.
    if (initializedSession.current === session) return;
    initializedSession.current = session;
    reset();
  }, [reset, session, visible]);
  const commit = useCallback((exercises: ExerciseCatalogItem[]): void => {
    const unique = [...new Map(exercises.map((exercise) => [exercise.id, exercise])).values()];
    if (!unique.length) return;
    if (persistDerivedExercises) unique.filter((exercise) => exercise.id.startsWith('custom-derived-') && !exerciseCatalog.some((item) => item.id === exercise.id)).forEach(addCustomExercise);
    Keyboard.dismiss();
    setQuery('');
    setSelected(new Set());
    setModifierSelections(new Map());
    setFiltersOpen(false);
    setVariationResolution(null);
    setFilters({ ...emptyCatalogFilters(), types: defaultTypeKey ? defaultTypeKey.split('\u0001') : [] });
    setExpandedGroup(null);
    setExpandedEquipment(null);
    mediumHaptic();
    onSubmit(unique);
  }, [addCustomExercise, defaultTypeKey, exerciseCatalog, onSubmit, persistDerivedExercises]);
  const submit = (): void => {
    const direct = exerciseCatalog.filter((exercise) => selected.has(exercise.id));
    const ambiguous: ResolvedVariation[] = [];
    modifierSelections.forEach((ids, familyKey) => {
      const variants = allVariantsByGroup.get(familyKey) ?? [];
      const resolved = resolveVariationPalette(buildVariationFamily(variants), ids);
      if (resolved.length === 1) direct.push(resolved[0].exercise);
      else if (resolved.length > 1) ambiguous.push(...resolved);
    });
    if (selectionLimit === 1 && direct.length + ambiguous.length > 1) {
      setVariationResolution({ direct: [], choices: [...new Map([
        ...direct.map((exercise): ResolvedVariation => ({ exercise, source: exercise.id.startsWith('custom-derived-') ? 'derived' : 'bundled' })),
        ...ambiguous,
      ].map((item) => [item.exercise.id, item])).values()] });
      return;
    }
    if (!ambiguous.length) { commit(direct); return; }
    setVariationResolution({ direct, choices: [...new Map(ambiguous.map((item) => [item.exercise.id, item])).values()] });
  };

  return (
    <>
    <ForgeBottomSheet
      visible={visible}
      onClose={onClose}
      onClosed={onClosed}
      // Clear the picker's own selection state as the exit begins. The shared
      // sheet already notifies the parent synchronously on every close intent,
      // so this no longer needs to force the close itself.
      onCloseStart={reset}
      accessibilityLabel={t('live.closeAddExercises')}
      initialOffset={360}
      closeDistance={520}
      dismissThreshold={260}
      keyboardAvoiding
      // The catalogue owns vertical drags, including when the search keyboard is open.
      surfaceTestID="add-exercise-sheet-surface"
      // The Dashboard blank-workout handoff presents this mandatory picker
      // immediately. Measure first so the complete card enters from below
      // rather than being visible before its Forge sheet animation begins.
      waitForContentLayoutBeforeEnter
      // Ease the surface height when swapping the tall catalogue for the compact
      // filter (and back), so the shrink is a smooth transition, not a jump.
      animateContentLayout
      // The catalogue needs a tall fixed height for its virtualised list; the
      // in-place filter hugs its content so the sheet shrinks to it like the
      // library's own filter sheet instead of leaving a large empty gap.
      style={filtersOpen ? styles.pickerSheetAuto : styles.pickerSheet}
    >
      {(closeSheet) => (
        <>
          {variationResolution ? (
            <ExerciseOutputChooser
              resolution={variationResolution}
              selectionLimit={selectionLimit}
              onBack={() => setVariationResolution(null)}
              onClose={closeSheet}
              onConfirm={(choices) => commit([...variationResolution.direct, ...choices])}
            />
          ) : filtersOpen ? (
            <View style={styles.filterSheetHug}>
              <ForgeCatalogFilterContent
                filters={filters}
                facets={filterFacets}
                headerWithDragHandle
                onBack={() => setFiltersOpen(false)}
                onCancel={() => setFiltersOpen(false)}
                onApply={(next) => {
                  setFilters(next);
                  setFiltersOpen(false);
                }}
              />
            </View>
          ) : (
          <>
            <ForgeBottomSheetHandle />
            <ForgeSheetHeader
              title={title ?? t('live.addExercises')}
              onClose={closeSheet}
              closeAccessibilityLabel={t('live.closeAddExercises')}
              horizontalInset={0}
            />
          <View style={styles.searchRow}>
            <ForgeSearchField
              accessibilityLabel={t('live.searchExercises')}
              clearAccessibilityLabel={t('live.clearExerciseSearch')}
              placeholder={t('live.searchExercises')}
              value={query}
              onChangeText={setQuery}
              compact
              style={styles.searchField}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={activeFilterCount ? t('live.filtersActive', { count: activeFilterCount }) : t('common.filters')}
              onPress={() => setFiltersOpen(true)}
              style={({ pressed }) => [
                styles.filterButton,
                activeFilterCount > 0 && styles.filterButtonActive,
                pressed && styles.filterButtonPressed,
              ]}
            >
              <Icon name="filter" size={17} color={dashboardTheme.ink} />
              <Text style={styles.filterText}>{t('common.filters')}</Text>
              {activeFilterCount > 0 && (
                <View style={styles.filterBadge}>
                  <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
                </View>
              )}
            </Pressable>
          </View>
          <FlatList
            testID="add-exercise-catalogue"
            style={styles.pickerList}
            data={groupedExercises}
            keyExtractor={(item) => `${item.category}\u0001${item.group}`}
            initialNumToRender={12}
            maxToRenderPerBatch={8}
            updateCellsBatchingPeriod={32}
            windowSize={5}
            removeClippedSubviews={Platform.OS !== 'web'}
            contentContainerStyle={[
              styles.pickerListContent,
              { paddingBottom: floatingCtaClearance },
            ]}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            onScrollBeginDrag={Keyboard.dismiss}
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => (
              <CatalogMovement
                movement={item}
                selectedKey={item.variations.filter((exercise) => selected.has(exercise.id)).map((exercise) => exercise.id).join('\u0001')}
                expanded={expandedGroup === `${item.category}-${item.group}`}
                expandedEquipment={expandedGroup === `${item.category}-${item.group}` ? expandedEquipment : null}
                onToggleExercise={toggleExercise}
                onToggleGroup={toggleGroup}
                onToggleEquipment={toggleEquipment}
                selectedModifiers={modifierSelections.get(`${item.category}\u0001${item.group}`) ?? EMPTY_SELECTION}
                onToggleModifier={toggleModifier}
              />
            )}
            ListEmptyComponent={!catalogueReady ? (
              <View testID="add-exercise-loading" style={styles.emptyState}>
                <ActivityIndicator size="small" color={dashboardTheme.slate} />
              </View>
            ) : !filteredExercises.length ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptySearch}>{t(query && activeFilterCount ? 'live.noMatchBoth' : query ? 'live.noMatchSearch' : 'live.noMatchFilters')}</Text>
                {(query || activeFilterCount > 0) && (
                  <Button
                    label={t(activeFilterCount > 0 ? 'live.clearFilters' : 'live.clearSearch')}
                    variant="ghost"
                    onPress={() => activeFilterCount > 0 ? setFilters(emptyCatalogFilters()) : setQuery('')}
                  />
                )}
              </View>
            ) : null}
          />
          <ForgeFloatingCta
            label={selectionLimit === 1 ? t('live.chooseExercise') : selected.size + [...modifierSelections.values()].reduce((count, values) => count + values.size, 0) ? t('live.addExercisesCount', { count: selected.size + [...modifierSelections.values()].reduce((count, values) => count + values.size, 0) }) : t('live.addExercises')}
            accessibilityLabel={t('live.confirmSelected')}
            labelStyle={selectionLimit === 1 && (selected.size > 0 || modifierSelections.size > 0) ? { color: theme.textPrimary } : undefined}
            disabled={!selected.size && !modifierSelections.size}
            onPress={submit}
            theme={dashboardTheme}
            icon="check"
            tone={selected.size || modifierSelections.size ? 'success' : 'neutral'}
          />
            </>
          )}
        </>
      )}
    </ForgeBottomSheet>
    </>
  );
});

function ExerciseOutputChooser({ resolution, selectionLimit, onBack, onClose, onConfirm }: {
  resolution: VariationResolution;
  selectionLimit?: number;
  onBack: () => void;
  onClose: () => void;
  onConfirm: (choices: ExerciseCatalogItem[]) => void;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const exerciseText = useExerciseText();
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  return <>
    <ForgeBottomSheetHandle />
    <ForgeSheetHeader title={t(selectionLimit === 1 ? 'live.chooseOne' : 'live.chooseExercises')} onClose={onClose} horizontalInset={0} leading={<ForgeEditorBackButton onPress={onBack} accessibilityLabel={t('live.backToChoices')} />} />
    <FlatList
      testID="variation-output-chooser"
      // Always-full (ADR 0005): fill the fixed-height picker card like the
      // catalogue list, so a long resolved-variation list scrolls instead of
      // sizing to content and clipping under the floating CTA.
      style={styles.pickerList}
      data={resolution.choices}
      keyExtractor={(item) => item.exercise.id}
      contentContainerStyle={[styles.outputChooserContent, { paddingBottom: 124 }]}
      renderItem={({ item }) => {
        const checked = selected.has(item.exercise.id);
        return <Pressable accessibilityRole="checkbox" accessibilityLabel={exerciseText.catalogName(item.exercise)} accessibilityState={{ checked }} aria-checked={checked} onPress={() => setSelected((current) => {
          const next = new Set(current); if (next.has(item.exercise.id)) next.delete(item.exercise.id); else { if (selectionLimit === 1) next.clear(); next.add(item.exercise.id); } return next;
        })} style={({ pressed }) => [styles.outputChoice, checked && styles.outputChoiceSelected, pressed && styles.exerciseOptionPressed]}>
          <View style={styles.exerciseOptionCopy}><ForgeExerciseName style={styles.groupName}>{exerciseText.catalogName(item.exercise)}</ForgeExerciseName>{exerciseText.variationDetail(item.exercise) ? <Text style={styles.groupMeta}>{exerciseText.variationDetail(item.exercise)}</Text> : null}</View>
          <CompletionCheck selected={checked} tone="selection" />
        </Pressable>;
      }}
    />
    <ForgeFloatingCta label={selectionLimit === 1 ? t('live.useExercise') : selected.size ? t('live.addExercisesCount', { count: selected.size + resolution.direct.length }) : t('live.addExercises')} labelStyle={selectionLimit === 1 && (selected.size > 0 || resolution.direct.length > 0) ? { color: theme.textPrimary } : undefined} accessibilityLabel={t('live.confirmResolved')} disabled={!selected.size && !resolution.direct.length} icon="check" tone={selected.size || resolution.direct.length ? 'success' : 'neutral'} theme={theme} onPress={() => onConfirm(resolution.choices.filter((item) => selected.has(item.exercise.id)).map((item) => item.exercise))} />
  </>;
}

const CatalogMovement = React.memo(function CatalogMovement({
  movement,
  selectedKey,
  expanded,
  expandedEquipment,
  onToggleExercise,
  onToggleGroup,
  onToggleEquipment,
  selectedModifiers,
  onToggleModifier,
}: {
  movement: CatalogMovementData;
  selectedKey: string;
  expanded: boolean;
  expandedEquipment: string | null;
  onToggleExercise: (exercise: ExerciseCatalogItem) => void;
  onToggleGroup: (key: string, expanded: boolean) => void;
  onToggleEquipment: (key: string, expanded: boolean) => void;
  selectedModifiers: ReadonlySet<string>;
  onToggleModifier: (familyKey: string, inputId: string) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const exerciseText = useExerciseText();
  const { category, group, variations, family, equipmentGroups, first, last } = movement;
  const selected = useMemo(
    () => new Set(selectedKey ? selectedKey.split('\u0001') : []),
    [selectedKey],
  );
  const groupKey = `${category}-${group}`;
  const familyKey = `${category}\u0001${group}`;
  const selectedCount = selected.size + selectedModifiers.size;
  const groupName = exerciseText.group(group);
  const content = (() => {
    if (variations.length === 1) {
      const exercise = variations[0];
      const isSelected = selected.has(exercise.id);
      return (
        <Pressable
          key={group}
          accessibilityRole="checkbox"
          accessibilityLabel={t('live.groupVariation', { group: groupName })}
          accessibilityState={{ checked: isSelected }}
          aria-checked={isSelected}
          onPress={() => onToggleExercise(exercise)}
          style={({ pressed }) => [
            styles.groupRow,
            styles.singleGroupRow,
            !first && styles.groupRowDivider,
            isSelected && styles.singleGroupRowSelected,
            pressed && styles.groupRowPressed,
          ]}
        >
          <View style={styles.exerciseOptionCopy}>
            <ForgeExerciseName style={styles.groupName}>{groupName}</ForgeExerciseName>
            {exercise.variation ? <Text style={styles.groupMeta}>{exerciseText.variation(exercise.variation)}</Text> : null}
          </View>
          <CompletionCheck
            selected={isSelected}
            tone="selection"
            testID={`exercise-selection-${exercise.id}`}
          />
        </Pressable>
      );
    }

    return (
      <View key={group} style={styles.exerciseGroup}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('live.groupAndVariations', { group: groupName, count: variations.length })}
          onPress={() => onToggleGroup(groupKey, expanded)}
          style={({ pressed }) => [
            styles.groupRow,
            !first && styles.groupRowDivider,
            pressed && styles.groupRowPressed,
          ]}
        >
          <View style={styles.exerciseOptionCopy}>
            <ForgeExerciseName style={styles.groupName}>{groupName}</ForgeExerciseName>
            <Text style={styles.groupMeta}>{t('live.variationCount', { count: variations.length })}</Text>
          </View>
          <View style={styles.groupActions}>
            <View
              testID={`exercise-group-count-${group}`}
              style={[styles.groupCount, selectedCount > 0 && styles.groupCountActive]}
            >
              <AnimatedCount count={selectedCount} />
            </View>
            <AnimatedChevron expanded={expanded} />
          </View>
        </Pressable>
        {expanded && hasComposableInputs(family) ? (
          <FacetPickerRows
            family={family}
            familyKey={familyKey}
            selected={selectedModifiers}
            onToggle={onToggleModifier}
          />
        ) : null}
        {expanded &&
          hasComposableInputs(family) &&
          family.standalone.map((exercise) => {
            const isSelected = selected.has(exercise.id);
            return (
              <Pressable
                key={exercise.id}
                accessibilityRole="checkbox"
                accessibilityLabel={`${groupName}, ${exerciseText.catalogName(exercise)}`}
                accessibilityState={{ checked: isSelected }}
                aria-checked={isSelected}
                onPress={() => onToggleExercise(exercise)}
                style={({ pressed }) => [
                  styles.subVariationRow,
                  isSelected && styles.subVariationRowSelected,
                  pressed && styles.exerciseOptionPressed,
                ]}
              >
                <View style={styles.exerciseOptionCopy}>
                  <ForgeExerciseName style={styles.variationName}>{exerciseText.catalogName(exercise)}</ForgeExerciseName>
                  {exerciseText.variationDetail(exercise) ? (
                    <Text style={styles.equipmentMeta}>
                      {exerciseText.variationDetail(exercise)}
                    </Text>
                  ) : null}
                </View>
                <CompletionCheck
                  selected={isSelected}
                  tone="selection"
                  testID={`exercise-selection-${exercise.id}`}
                />
              </Pressable>
            );
          })}
        {expanded && !hasComposableInputs(family) &&
          equipmentGroups.map(({ equipment, exercises }) => {
            const equipmentSelectedCount = exercises.filter((exercise) =>
              selected.has(exercise.id),
            ).length;
            const hasSubVariations = exercises.length > 1;
            const equipmentKey = `${groupKey}-${equipment}`;
            const equipmentExpanded = expandedEquipment === equipmentKey;
            const equipmentName = exerciseText.equipment(equipment);

            if (!hasSubVariations) {
              const exercise = exercises[0];
              const equipmentLabel = exerciseText.pickerEquipment(exercise, equipment);
              const isSelected = selected.has(exercise.id);
              return (
                <Pressable
                  key={equipment}
                  accessibilityRole="checkbox"
                  accessibilityLabel={`${groupName}, ${equipmentLabel}`}
                  accessibilityState={{ checked: isSelected }}
                  aria-checked={isSelected}
                  onPress={() => onToggleExercise(exercise)}
                  style={({ pressed }) => [
                    styles.equipmentRow,
                    isSelected && styles.equipmentRowSelected,
                    pressed && styles.exerciseOptionPressed,
                  ]}
                >
                  <View style={styles.exerciseOptionCopy}>
                    <ForgeExerciseName style={styles.equipmentName}>{exerciseText.catalogName(exercise)}</ForgeExerciseName>
                    <Text style={styles.equipmentMeta}>{equipmentLabel}</Text>
                  </View>
                  <CompletionCheck
                    selected={isSelected}
                    tone="selection"
                    testID={`exercise-selection-${exercise.id}`}
                  />
                </Pressable>
              );
            }

            return (
              <View key={equipment} style={styles.equipmentGroup}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('live.groupAndVariations', { group: equipmentName, count: exercises.length })}
                  onPress={() => onToggleEquipment(equipmentKey, equipmentExpanded)}
                  style={({ pressed }) => [
                    styles.equipmentRow,
                    pressed && styles.exerciseOptionPressed,
                  ]}
                >
                  <View style={styles.exerciseOptionCopy}>
                    <Text style={styles.equipmentName}>{equipmentName}</Text>
                    <Text style={styles.equipmentMeta}>{t('live.variationCount', { count: exercises.length })}</Text>
                  </View>
                  <View style={styles.groupActions}>
                    <View
                      testID={`exercise-equipment-count-${group}-${equipment}`}
                      style={[
                        styles.groupCount,
                        equipmentSelectedCount > 0 && styles.groupCountActive,
                      ]}
                    >
                      <AnimatedCount count={equipmentSelectedCount} />
                    </View>
                    <AnimatedChevron expanded={equipmentExpanded} />
                  </View>
                </Pressable>
                {equipmentExpanded &&
                  exercises.map((exercise) => {
                    const isSelected = selected.has(exercise.id);
                    const label =
                      exerciseText.variationDetail(exercise) || exerciseText.catalogName(exercise);
                    return (
                      <Pressable
                        key={exercise.id}
                        accessibilityRole="checkbox"
                        accessibilityLabel={`${groupName}, ${equipmentName}, ${label}`}
                        accessibilityState={{ checked: isSelected }}
                        aria-checked={isSelected}
                        onPress={() => onToggleExercise(exercise)}
                        style={({ pressed }) => [
                          styles.subVariationRow,
                          isSelected && styles.subVariationRowSelected,
                          pressed && styles.exerciseOptionPressed,
                        ]}
                      >
                        <ForgeExerciseName style={styles.variationName}>{exerciseText.catalogName(exercise)}</ForgeExerciseName>
                        <CompletionCheck
                          selected={isSelected}
                          tone="selection"
                          testID={`exercise-selection-${exercise.id}`}
                        />
                      </Pressable>
                    );
                  })}
              </View>
            );
          })}
      </View>
    );
  })();
  return (
    <View>
      {first ? <Text style={styles.categoryTitle}>{taxonomyText(t, 'categories', category)}</Text> : null}
      <View
        style={[
          styles.categoryCard,
          styles.categorySegment,
          first && styles.categoryFirst,
          last && styles.categoryLast,
        ]}
      >
        {content}
      </View>
    </View>
  );
});

function FacetPickerRows({ family, familyKey, selected, onToggle }: {
  family: VariationFamily;
  familyKey: string;
  selected: ReadonlySet<string>;
  onToggle: (familyKey: string, inputId: string) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const exerciseText = useExerciseText();
  const assistedSelected = family.inputs.some((input) => input.axis === 'load' && input.value === 'Assisted' && selected.has(input.id));
  const groups = variationAxes.map((axis) => ({ axis, inputs: inLabelOrder(family.inputs.filter((input) => input.axis === axis && (axis !== 'assistance' || assistedSelected)).map((input) => ({ ...input, label: exerciseText.variation(input.value) }))) })).filter((group) => group.inputs.length);
  return <View style={styles.facetPicker}>
    {groups.map(({ axis, inputs }) => <View key={axis} style={styles.facetGroup}>
      <Text style={styles.facetGroupTitle}>{variationAxisLabel(axis)}</Text>
      <ForgeCard variant="nested" style={styles.facetGroupCard}>
        {inputs.map((input, index) => {
          const checked = selected.has(input.id);
          return <Pressable key={input.id} accessibilityRole="checkbox" accessibilityLabel={`${exerciseText.group(family.group)}, ${input.label}`} accessibilityState={{ checked }} aria-checked={checked} onPress={() => onToggle(familyKey, input.id)} style={({ pressed }) => [styles.facetRow, index > 0 && styles.groupRowDivider, checked && styles.subVariationRowSelected, pressed && styles.exerciseOptionPressed]}>
            <Text style={styles.variationName}>{input.label}</Text>
            <CompletionCheck selected={checked} tone="selection" />
          </Pressable>;
        })}
      </ForgeCard>
    </View>)}
  </View>;
}

function AnimatedChevron({ expanded }: { expanded: boolean }) {
  const theme = useForgeTheme();
  // A plain icon swap, not a Reanimated rotate. The catalogue can show ~150 of
  // these at once for a large category, and mounting that many worklet-backed
  // animated views is what made the picker open with a visible lag.
  return <Icon name={expanded ? 'chevron-down' : 'chevron-forward'} size={18} color={theme.slate} />;
}

function AnimatedCount({ count }: { count: number }) {
  const styles = useThemedStyles(createStyles);
  return (
    <Text style={[styles.groupCountText, count > 0 && styles.groupCountTextActive]}>{count}</Text>
  );
}

export function ExerciseOptionsSheet({
  onTrackingChange,
  resolveTrackingSelection = false,
  visible,
  exercise,
  onClose,
  onClosed,
  onEditNote,
  onOpenPreviousSessions,
  addWarmupSets,
  onOpenExerciseInfo,
  onOpenWorkout,
  excludeWorkoutId,
  readOnly = false,
  completedWorkouts = [],
  onRemove,
  onReplaceExercise,
  onToggleOffSession,
  enterInstant = false,
}: {
  onTrackingChange?: (mode: import('../../types').TrackingType, confirmed?: boolean) => void | Promise<import('../../domain/exercises/trackingChanges').TrackingChangeResult>;
  resolveTrackingSelection?: boolean;
  visible: boolean;
  exercise: WorkoutExercise;
  onClose: () => void;
  /** Fires once the sheet has fully dismissed; use to present a follow-up modal. */
  onClosed?: () => void;
  onEditNote?: (note: string) => void;
  onOpenPreviousSessions?: () => void;
  /** Present when warm-up ramps apply; opens an in-place warm-up view. */
  addWarmupSets?: (sets: readonly { weight: string; reps: string }[]) => void;
  onOpenExerciseInfo?: () => void;
  onOpenWorkout?: (workoutId: string) => void;
  excludeWorkoutId?: string;
  readOnly?: boolean;
  completedWorkouts?: readonly Workout[];
  onRemove?: () => void;
  onReplaceExercise?: () => void;
  /** Toggle the per-exercise off-session stamp (kept in history, counts for nothing). */
  onToggleOffSession?: () => void;
  /** Restore the sheet already open when returning from a pushed workout. */
  enterInstant?: boolean;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const reducedMotion = useForgeReducedMotion();
  const t = useT();
  const exerciseText = useExerciseText();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [view, setView] = useState<
    'actions' | 'note' | 'warmup' | 'tracking'
  >('actions');
  // Cross-fade each view's content while the surface height eases (ADR 0005 /
  // .agents/rules/design Motion): a hierarchical drill-in, never a lateral slide.
  const viewEntering = reducedMotion ? undefined : FadeIn.duration(forgeMotion.state);
  const viewExiting = reducedMotion ? undefined : FadeOut.duration(forgeMotion.feedback);
  const [trackingConfirmation, setTrackingConfirmation] = useState<TrackingConfirmation | null>(null);
  const [noteDraft, setNoteDraft] = useState(exercise.note ?? '');
  const [noteHeight, setNoteHeight] = useState(156);
  const pendingInfo = useRef<RootStackParamList['ExerciseInfo'] | null>(null);
  // Each fresh open starts on the action list. The parent now defers this
  // sheet's unmount past its slide-out (and cancels it on a quick reopen), so
  // the component can survive a close/reopen — reset the sub-view here on open
  // instead of relying on the unmount, or a fast reopen would show a stale view.
  // `enterInstant` marks a restore (returning from a pushed prior session), which
  // deliberately keeps its sub-view, so it is left untouched.
  useEffect(() => {
    if (visible && !enterInstant) setView('actions');
  }, [visible, enterInstant]);

  const commitNote = (): void => {
    onEditNote?.(noteDraft.trim());
  };
  const openView = (
    nextView: 'note' | 'warmup' | 'tracking',
  ): void => {
    // These destinations replace the action list in one Forge sheet. The
    // keyed-fragment remount cross-fades each view's content (its Animated root)
    // while ForgeActionSheet's animateContentLayout eases the surface height.
    animateSheetContent(reducedMotion);
    setView(nextView);
  };
  const close = (): void => {
    if (view === 'note') commitNote();
    onClose();
  };
  const openInfo = (initialTab: 'info' | 'history') => {
    pendingInfo.current = { exercise, initialTab, excludeWorkoutId, readOnly };
    onClose();
  };
  const handleClosed = () => {
    const destination = pendingInfo.current;
    pendingInfo.current = null;
    onClosed?.();
    if (destination) navigation.push('ExerciseInfo', destination);
  };
  const backToActions = (): void => {
    commitNote();
    animateSheetContent(reducedMotion);
    setView('actions');
  };

  return (
    <ForgeActionSheet
      visible={visible}
      enterInstant={enterInstant}
      onClose={close}
      onClosed={handleClosed}
      accessibilityLabel={t('live.closeOptions')}
      title={t('live.exerciseOptions')}
      appearance="compact"
      dragEnabled={!trackingConfirmation}
      onBackRequest={() => {
        if (!trackingConfirmation) return false;
        trackingConfirmation.onCancel();
        return true;
      }}
      overlay={trackingConfirmation ? (
        <ForgeConfirmationDialog
          presentation="embedded"
          visible
          title={t('live.discardSetsTitle')}
          message={t('live.discardSetsMessage', { mode: trackingModeLabel(trackingConfirmation.mode) })}
          cancelLabel={t('live.keepTracking')}
          confirmLabel={t('live.discardSets')}
          busy={trackingConfirmation.busy}
          error={trackingConfirmation.error}
          onCancel={trackingConfirmation.onCancel}
          onConfirm={trackingConfirmation.onConfirm}
          testID="discard-tracking-confirmation"
        />
      ) : undefined}
      initialOffset={420}
      closeDistance={520}
      dismissThreshold={260}
      // This sheet eases its own height with LayoutAnimation (animateSheetContent)
      // as it swaps the action list for a taller sub-view, so it must NOT also run
      // ForgeActionSheet's reanimated layout — the two fought and left a shorter
      // view (e.g. back on the action list) sitting low with dead space.
      animateContentLayout={false}
      sections={[
        {
          id: 'Log & setup',
          title: t('live.sectionLog'),
          layout: 'tiles',
          actions: [
            ...(!readOnly && onTrackingChange ? [{
              icon: 'measure' as const,
              label: t('live.tracking'),
              dismiss: false,
              onPress: () => openView('tracking'),
            }] : []),
            ...((onEditNote || (readOnly && exercise.note?.trim())) ? [{
              icon: 'note' as const,
              label: t(readOnly ? 'live.viewNote' : exercise.note?.trim() ? 'live.editNote' : 'live.addNote'),
              dismiss: false,
              onPress: () => openView('note'),
            }] : []),
            ...(addWarmupSets ? [{ icon: 'temperature-sun' as const, label: t('live.warmupSets'), dismiss: false, onPress: () => openView('warmup') }] : []),
          ],
        },
        {
          id: 'Explore',
          title: t('live.sectionExplore'),
          actions: [
            ...(onOpenPreviousSessions ? [{ icon: 'history' as const, label: t('live.previousSessions'), dismiss: false, onPress: () => openInfo('history') }] : []),
            ...(onOpenExerciseInfo ? [{ icon: 'info' as const, label: t('live.exerciseInfo'), dismiss: false, onPress: () => openInfo('info') }] : []),
          ],
        },
        {
          id: 'Change exercise',
          title: t('live.sectionChange'),
          actions: [
            ...(!readOnly && onReplaceExercise ? [{ icon: 'replace' as const, label: t('live.replaceExercise'), onPress: onReplaceExercise }] : []),
            ...(!readOnly && onToggleOffSession ? [{
              icon: exercise.offSession ? ('notes' as const) : ('notes-off' as const),
              label: t(exercise.offSession ? 'live.countInSession' : 'live.markOffSession'),
              accessibilityLabel: t(exercise.offSession ? 'live.countNamed' : 'live.markNamedOffSession', { name: exerciseText.name(exercise) }),
              onPress: onToggleOffSession,
            }] : []),
          ],
        },
      ]}
      actions={[
        ...(!readOnly && onRemove ? [{
          icon: 'trash' as const,
          label: t('live.removeExercise'),
          accessibilityLabel: t('live.removeNamed', { name: exerciseText.name(exercise) }),
          tone: 'destructive' as const,
          onPress: onRemove,
        }] : []),
      ]}
      replacement={
        view !== 'actions'
          ? (closeSheet) => (
              <React.Fragment key={view}>
                <ForgeBottomSheetHandle />
                <ForgeSheetHeader
                  title={t(view === 'tracking' ? 'live.tracking' : view === 'note' ? 'live.exerciseNote' : 'live.warmupSets')}
                  onClose={closeSheet}
                  closeAccessibilityLabel={t(view === 'tracking' ? 'live.closeTracking' : view === 'note' ? 'live.closeExerciseNote' : 'live.closeWarmupSets')}
                  leading={<ForgeEditorBackButton onPress={backToActions} accessibilityLabel={t('live.backToOptions')} />}
                />
                {view === 'tracking' && onTrackingChange ? (
                  <TrackingChoices
                    exercise={exercise}
                    onSelect={onTrackingChange}
                    onApplied={closeSheet}
                    resolveSelection={resolveTrackingSelection}
                    onConfirmationChange={resolveTrackingSelection ? setTrackingConfirmation : undefined}
                  />
                ) : null}
                {view === 'warmup' && addWarmupSets ? (
            <WarmupSetsContent
              exercise={exercise}
              workouts={completedWorkouts}
              onAdd={(sets) => {
                addWarmupSets(sets);
                // Close the whole options sheet so the user lands back on the
                // workout with the just-added warm-up sets visible, rather than
                // returning to the action list.
                closeSheet();
              }}
            />
          ) : null}
                {view === 'note' && readOnly ? <ExerciseNoteView note={exercise.note ?? ''} /> : null}
                {view === 'note' && !readOnly ? <Animated.View style={styles.exerciseNoteContent} entering={viewEntering} exiting={viewExiting}>
            <ForgeCard variant="nested" style={styles.exerciseNoteCard}>
              <TextInput
                accessibilityLabel={t('live.exerciseNote')}
                value={noteDraft}
                onChangeText={setNoteDraft}
                // Taps inside the field reposition the cursor; keep them from
                // bubbling to the sheet's tap-to-dismiss-keyboard handler.
                onTouchStart={(event) => event.stopPropagation()}
                onContentSizeChange={(event) => {
                  const contentHeight = Math.ceil(event.nativeEvent.contentSize.height);
                  // Web reports the rendered input height here. Grow only when text
                  // needs more room so that measurement cannot feed back into layout.
                  setNoteHeight((current) => Math.max(current, 156, contentHeight));
                }}
                multiline
                scrollEnabled={false}
                placeholder={t('live.notePlaceholder')}
                placeholderTextColor={theme.textDisabled}
                style={[styles.exerciseNoteInput, { height: noteHeight, color: theme.textPrimary }]}
              />
            </ForgeCard>
          </Animated.View> : null}
              </React.Fragment>
            )
          : null
      }
    />
  );
}

function ExerciseNoteView({ note }: { note: string }) {
  const styles = useThemedStyles(createStyles);
  const reducedMotion = useForgeReducedMotion();
  return (
    <Animated.View
    style={styles.exerciseNoteContent}
    entering={reducedMotion ? undefined : FadeIn.duration(forgeMotion.state)}
    exiting={reducedMotion ? undefined : FadeOut.duration(forgeMotion.feedback)}
  >
      <ForgeCard variant="nested" style={styles.exerciseNoteCard}>
        <Text style={styles.readOnlyExerciseNote}>{note}</Text>
      </ForgeCard>
    </Animated.View>
  );
}

export function WorkoutOptionsSheet({
  visible,
  workoutName,
  onClose,
  onDelete,
  onEdit,
}: {
  visible: boolean;
  workoutName: string;
  onClose: () => void;
  onDelete: () => void;
  onEdit?: () => void;
}) {
  const t = useT();
  return (
    <ForgeActionSheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={t('live.closeWorkoutOptions')}
      title={t('live.workoutOptions')}
      initialOffset={320}
      closeDistance={320}
      dismissThreshold={160}
      actions={[
        ...(onEdit ? [{ icon: 'note' as const, label: t('live.editWorkout'), onPress: onEdit }] : []),
        {
          icon: 'trash',
          label: t('live.deleteWorkout'),
          accessibilityLabel: t('live.deleteNamed', { name: workoutName }),
          tone: 'destructive' as const,
          onPress: onDelete,
        },
      ]}
    />
  );
}

const createStyles = (theme: import('../../types').ForgeTheme) => {
  const dashboardTheme = theme;
  return StyleSheet.create({
    pickerBackdrop: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: 'rgba(23,25,28,0.20)',
    },
    pickerKeyboardArea: { flex: 1, width: '100%', justifyContent: 'flex-end' },
    pickerSheet: {
      width: '100%',
      height: '92%',
      paddingTop: 12,
      paddingHorizontal: 20,
      paddingBottom: 12,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: dashboardTheme.surface,
      position: 'relative',
    },
    // The in-place filter view hugs its content, so the sheet drops its fixed
    // catalogue height and shrinks to fit (eased by animateContentLayout).
    pickerSheetAuto: {
      width: '100%',
      paddingTop: 12,
      paddingHorizontal: 20,
      paddingBottom: 12,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: dashboardTheme.surface,
      position: 'relative',
    },
    pickerHeader: {
      height: forgeSheetHeader.height,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    // Normal flow deliberately shares the Add Exercises header origin, which
    // keeps both X controls in the exact same screen position.
    // Counteract the sheet's own padding so the hugging filter rows span full
    // width and its docked Apply sits at the sheet's bottom edge, like the library.
    filterSheetHug: { alignSelf: 'stretch', marginHorizontal: -20, marginBottom: -12 },
    pickerTitle: { color: dashboardTheme.ink, ...typeScale.headerTitle },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    searchField: { flex: 1, minWidth: 0 },
    filterButton: {
      minHeight: 42,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 11,
      borderRadius: 12,
      backgroundColor: dashboardTheme.surfaceMuted,
    },
    filterButtonPressed: { opacity: 0.7 },
    filterButtonActive: { borderWidth: 1, borderColor: dashboardTheme.selectionIndicator },
    filterText: { color: dashboardTheme.ink, ...typeScale.label },
    filterBadge: {
      minWidth: 18,
      height: 18,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 9,
      backgroundColor: dashboardTheme.selectionIndicator,
    },
    filterBadgeText: { color: dashboardTheme.surface, ...typeScale.caption },
    filterPanel: {
      marginTop: 8,
      padding: 12,
      borderRadius: 14,
      backgroundColor: dashboardTheme.surfaceMuted,
    },
    filterPanelTitle: { marginBottom: 8, color: dashboardTheme.slate, ...typeScale.label },
    filterChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
    filterChoice: {
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: 14,
      backgroundColor: dashboardTheme.surface,
    },
    filterChoiceActive: { backgroundColor: dashboardTheme.selectionIndicator },
    filterChoiceText: { color: dashboardTheme.slate, ...typeScale.label },
    filterChoiceTextActive: { color: dashboardTheme.surface },
    pickerList: { flex: 1, marginTop: 10 },
    pickerListContent: { paddingBottom: 22 },
    categoryTitle: {
      marginTop: 14,
      marginBottom: 7,
      color: dashboardTheme.slate,
      ...typeScale.cardTitle,
    },
    categorySegment: { borderTopWidth: 0, borderBottomWidth: 0, borderRadius: 0 },
    categoryFirst: { borderTopWidth: 1, borderTopLeftRadius: 13, borderTopRightRadius: 13 },
    categoryLast: { borderBottomWidth: 1, borderBottomLeftRadius: 13, borderBottomRightRadius: 13 },
    categoryCard: {
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: dashboardTheme.divider,
      borderRadius: 13,
      backgroundColor: dashboardTheme.surface,
    },
    exerciseGroup: {
      overflow: 'hidden',
    },
    groupRow: {
      minHeight: 54,
      paddingHorizontal: 12,
      paddingVertical: 7,
      flexDirection: 'row',
      alignItems: 'center',
    },
    groupRowDivider: { borderTopWidth: 1, borderTopColor: dashboardTheme.divider },
    groupRowPressed: { backgroundColor: dashboardTheme.surfaceMuted },
    composerTrigger: {
      minHeight: 58,
      paddingHorizontal: 18,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: dashboardTheme.divider,
      backgroundColor: dashboardTheme.surfaceMuted,
    },
    composerTriggerTitle: { color: dashboardTheme.ink, ...typeScale.label },
    composerTriggerDetail: { color: dashboardTheme.slate, ...typeScale.caption },
    singleGroupRow: {
      backgroundColor: dashboardTheme.surface,
    },
    singleGroupRowSelected: {
      borderColor: dashboardTheme.selectionIndicator,
      backgroundColor: dashboardTheme.surfaceMuted,
    },
    groupName: { color: dashboardTheme.ink, ...typeScale.body },
    groupMeta: { color: dashboardTheme.slate, ...typeScale.caption },
    groupActions: { flexDirection: 'row', alignItems: 'center', gap: 9 },
    groupCount: {
      width: 24,
      height: 24,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: dashboardTheme.surfaceElevated,
      borderWidth: 1,
      borderColor: dashboardTheme.divider,
    },
    groupCountActive: {
      backgroundColor: dashboardTheme.surfaceMuted,
      borderWidth: 1,
      borderColor: dashboardTheme.selectionIndicator,
    },
    groupCountText: { color: dashboardTheme.slate, ...typeScale.caption },
    groupCountTextActive: { color: dashboardTheme.selectionIndicator },
    equipmentGroup: { overflow: 'hidden' },
    equipmentRow: {
      minHeight: 54,
      paddingHorizontal: 14,
      paddingLeft: 24,
      paddingVertical: 8,
      flexDirection: 'row',
      alignItems: 'center',
      borderTopWidth: 1,
      borderTopColor: dashboardTheme.divider,
      // Dark (reference, unchanged): surfaceMuted. Light: one clean elevated tone so the
      // expanded region isn't a third grey — muted is reserved there for the selected
      // state, giving surface header -> white list -> grey selection.
      backgroundColor: dashboardTheme.colorScheme === 'light' ? dashboardTheme.surfaceElevated : dashboardTheme.surfaceMuted,
    },
    equipmentRowSelected: {
      backgroundColor: dashboardTheme.successSurface,
      borderColor: dashboardTheme.selectionIndicator,
    },
    equipmentName: {
      flex: 1,
      color: dashboardTheme.ink,
      ...typeScale.body,
    },
    equipmentMeta: { color: dashboardTheme.slate, ...typeScale.caption },
    subVariationRow: {
      minHeight: 50,
      paddingHorizontal: 14,
      paddingLeft: 42,
      paddingVertical: 8,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderTopWidth: 1,
      borderTopColor: dashboardTheme.divider,
      backgroundColor: dashboardTheme.surfaceElevated,
    },
    subVariationRowSelected: {
      backgroundColor: dashboardTheme.successSurface,
      borderColor: dashboardTheme.selectionIndicator,
    },
    variationName: {
      color: dashboardTheme.ink,
      ...typeScale.body,
    },
    exerciseOption: {
      minHeight: 66,
      marginBottom: 8,
      paddingHorizontal: 16,
      paddingVertical: 10,
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: dashboardTheme.divider,
      borderRadius: 16,
      backgroundColor: dashboardTheme.surface,
    },
    exerciseOptionSelected: {
      borderColor: dashboardTheme.selectionIndicator,
      backgroundColor: dashboardTheme.surfaceMuted,
    },
    exerciseOptionPressed: { opacity: 0.72 },
    // Center the name/subtitle block within the row. alignSelf 'center' keeps the
    // copy hugging its own content (so a single-line name is centred, not pinned
    // to the top of the taller two-line rows); justifyContent centers it if a
    // platform stretches the flex child to the full row height.
    exerciseOptionCopy: { flex: 1, gap: 2, alignSelf: 'center', justifyContent: 'center' },
    exerciseOptionName: { color: dashboardTheme.ink, ...typeScale.cardTitle },
    exerciseOptionEquipment: { color: theme.textSecondary, ...typeScale.label },
    // A reserved min-height (matching the settings/library duration sheets) gives
    // the wheel a stable frame from the first render so it positions on the
    // selected row rather than measuring mid-entrance.
    restPickerContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 32, minHeight: 400 },
    restChoiceCard: { overflow: 'hidden', borderRadius: 16 },
    exerciseNoteContent: { paddingHorizontal: 20, paddingBottom: scaleUI(32) },
    exerciseNoteCard: { paddingHorizontal: 14, paddingVertical: 12, minHeight: 156 },
    readOnlyExerciseNote: { color: theme.textPrimary, ...typeScale.body },
    exerciseNoteInput: {
      minHeight: 156,
      // The card already owns the vertical padding; adding it here too pushed
      // the note text noticeably down from the top.
      paddingVertical: 0,
      textAlignVertical: 'top',
      ...typeScale.body,
    },
    emptySearch: {
      paddingVertical: 28,
      color: dashboardTheme.slate,
      ...typeScale.cardTitle,
      textAlign: 'center',
    },
    emptyState: { alignItems: 'center', paddingHorizontal: 20 },
    composerContent: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 124, gap: 14 },
    composerTitle: { color: dashboardTheme.ink, ...typeScale.sectionTitle },
    composerDescription: { ...typeScale.body },
    composerCard: { overflow: 'hidden', borderRadius: 16 },
    composerFacetRow: { minHeight: 62, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' },
    composerFacetDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: dashboardTheme.divider },
    composerFacetLabel: { color: dashboardTheme.ink, ...typeScale.label },
    composerFacetValue: { ...typeScale.body },
    composerPreview: { padding: 14, gap: 3 },
    composerPreviewLabel: { color: dashboardTheme.slate, ...typeScale.caption },
    composerPreviewTitle: { color: dashboardTheme.ink, ...typeScale.cardTitle },
    composerPreviewMeta: { ...typeScale.body },
    facetPicker: { padding: 14, gap: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: dashboardTheme.divider, backgroundColor: dashboardTheme.surfaceMuted },
    facetGroup: { gap: 6 },
    facetGroupTitle: { ...typeScale.label, color: dashboardTheme.slate, paddingHorizontal: 2 },
    facetGroupCard: { overflow: 'hidden', borderRadius: 14 },
    facetRow: { minHeight: 58, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    outputChooserContent: { paddingHorizontal: 20, paddingTop: 8, gap: 10 },
    outputChoice: { minHeight: 64, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, backgroundColor: dashboardTheme.surface },
    outputChoiceSelected: { backgroundColor: dashboardTheme.successSurface, borderColor: dashboardTheme.success },
  });
};
