import { searchable } from '../../utils/searchable';
import { scaleUI } from '../../theme/scale';
import { CommonActions, useIsFocused, type StackNavigationState } from '@react-navigation/native';
import { ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import { ForgeSheetScrollView } from '../../components/ui/ForgeSheetScrollView';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  LayoutAnimation,
  FlatList,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { animateNextLayout } from '../../theme/layoutMotion';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  AppScreen,
  Button,
  ForgeBottomSheet,
  useSheetDiscardGuard,
  ForgeBottomSheetDragArea,
  ForgeBottomSheetHandle,
  ForgeBackButton,
  ForgeCard,
  ForgeConfirmationDialog,
  ForgeCatalogFilterSheet,
  ForgeFloatingCta,
  ForgeSearchField,
  ForgeSheetHeader,
  ForgeSwitch,
  ForgeText as Text,
  ForgeExerciseName,
  ForgeTextInput as TextInput,
  HeaderAction,
  errorHaptic,
  Icon,
  lightHaptic,
  pressedFeedback,
  selectionHaptic,
  successHaptic,
  SwipeToDeleteRow,
  UnilateralBadge,
} from '../../components/ui';
import { useForgeFloatingCtaClearance } from '../../components/ui/ForgeFloatingCta';
import { createExerciseSnapshot } from '../../domain/exercises/exerciseSnapshot';
import {
  catalogFilterCount,
  emptyCatalogFilters,
  type CatalogFilterFacet,
  type CatalogFilterState,
} from '../../components/ui';
import { forgeSheetHeader } from '../../components/ui/ForgeBottomSheet';
import { catalogTaxonomies, taxonomyLabel, type ExerciseCatalogItem } from '../../data/exerciseCatalog';
import { useExerciseCatalog } from '../../state/ExerciseCatalogContext';
import { useSettings } from '../../state/SettingsContext';
import { useExerciseText, useLanguage, useT } from '../../state/LanguageContext';
import { taxonomyText } from '../../i18n/taxonomy';
import type { Language } from '../../i18n/languages';
import { useWorkouts } from '../../state/WorkoutContext';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useForgeReducedMotion } from '../../theme/motion';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { typeScale } from '../../theme/tokens';
import type { IconName, RootStackParamList } from '../../types';
import { SettingsDetailHeader } from './SettingsScreenChrome';
import { workoutTypeIcon } from './workoutTypeIcon';
import { exercise3dClips } from '../../data/exercise3d';
import { runWhenIdle } from '../../utils/idle';
import {
  catalogFacets, onePerLabel,
  filterCatalog,
  groupCatalogByMovement,
} from '../../domain/exercises/catalogSelectors';
import { resolveTypedName } from '../../domain/exercises/typedNames';
import { SettingsRow, SettingsSection, settingsLayout } from './SettingsRow';

type Props = NativeStackScreenProps<RootStackParamList, 'ExerciseBrowser'>;
type ExerciseFormView =
  | 'details'
  | 'category'
  | 'family'
  | 'equipment'
  | 'customEquipment'
  | 'workoutTypes'
  | 'primaryMuscle'
  | 'secondaryMuscles';
type CatalogSource = 'forge' | 'custom';

function customVariationFacets(value: string): import('../../types').ExerciseVariationFacets | undefined {
  const words = value.toLocaleLowerCase().split(/[^a-z]+/).filter(Boolean);
  const pick = (...choices: string[]) => choices.find((choice) => words.includes(choice));
  const load = pick('weighted', 'assisted');
  const grip = pick('pronated', 'supinated', 'neutral');
  const stance = pick('wide', 'narrow', 'close');
  const setup = pick('kneeling', 'standing', 'seated', 'lying', 'incline', 'decline');
  const laterality = pick('unilateral', 'alternating');
  const facets = { ...(load ? { load } : {}), ...(grip ? { grip } : {}), ...(stance ? { stance } : {}), ...(setup ? { setup } : {}), ...(laterality ? { laterality } : {}) };
  return Object.keys(facets).length ? facets : undefined;
}

/** Choices sorted by their English value follow the shown label once it is translated. */
function sortByLabel(values: string[], label: (value: string) => string, language: Language): string[] {
  return language === 'en' ? values : [...values].sort((a, b) => label(a).localeCompare(label(b), language));
}

const EMPTY_ITEMS: ExerciseCatalogItem[] = [];

function infoParams(item: ExerciseCatalogItem): RootStackParamList['ExerciseInfo'] {
  return {
    exercise: {
      id: item.id,
      exerciseId: item.id,
      name: item.name,
      trackingType: item.trackingType,
      exerciseSnapshot: createExerciseSnapshot(item),
      sets: [],
    },
    fromLibrary: true,
  };
}
// Limit the first picker render so its shell can open before longer lists fill in.
const FORM_OPTION_INITIAL_RENDER = 40;
export function ExerciseBrowserScreen({ navigation, route }: Props) {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const theme = useForgeTheme();
  const t = useT();
  const exerciseText = useExerciseText();
  const { interfaceLanguage } = useLanguage();
  const styles = useThemedStyles(createStyles);
  const reducedMotion = useForgeReducedMotion();
  const { height: viewportHeight } = useWindowDimensions();
  const floatingCtaClearance = useForgeFloatingCtaClearance();
  const { preferences } = useSettings();
  const isFocused = useIsFocused();
  const catalog = useExerciseCatalog();
  const { completedWorkouts } = useWorkouts();
  const [pendingDelete, setPendingDelete] = useState<ExerciseCatalogItem | null>(null);
  const fixedTypeId = route.params?.workoutTypeId;
  const customOnly = route.params?.custom === true;
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [filters, setFilters] = useState<CatalogFilterState>(emptyCatalogFilters());
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [headerElevated, setHeaderElevated] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [formParent, setFormParent] = useState<string | null | undefined>(undefined);
  const [formView, setFormView] = useState<ExerciseFormView>('details');
  const [selectorQuery, setSelectorQuery] = useState('');
  const deferredSelectorQuery = useDeferredValue(selectorQuery);
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);
  const [name, setName] = useState('');
  const [group, setGroup] = useState('');
  const [categorySource, setCategorySource] = useState<CatalogSource | null>(null);
  const [equipmentValues, setEquipmentValues] = useState<string[]>(['Bodyweight']);
  const [equipmentDraft, setEquipmentDraft] = useState<string[]>(['Bodyweight']);
  const [primaryMuscle, setPrimaryMuscle] = useState('Accessories');
  const [exerciseCategory, setExerciseCategory] = useState('Full Body');
  const [secondaryMuscles, setSecondaryMuscles] = useState<string[]>([]);
  const [workoutTypeIds, setWorkoutTypeIds] = useState<string[]>(['strength']);
  const [unilateral, setUnilateral] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ExerciseCatalogItem | null>(null);
  const savingVariation = useRef(false);
  const source = customOnly ? catalog.customExercises : catalog.exercises;
  // The header, Back, and search field mount immediately. The full-catalogue
  // index build (search + facets) is deferred until the drill-in push settles,
  // so first entry shows a compact loading state in the list body rather than
  // blocking the navigation transition.
  const [bodyReady, setBodyReady] = useState(false);
  useEffect(() => {
    // Yield one frame so the drill-in push and screen shell paint before the
    // full-catalogue index build runs, then never gate on it again.
    const frame = requestAnimationFrame(() => setBodyReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const projectionSource = bodyReady ? source : EMPTY_ITEMS;
  const forgeCatalogSource = bodyReady ? catalog.exercises : EMPTY_ITEMS;
  const typeText = (value: string) => taxonomyText(t, 'workoutTypes', value);
  const categoryText = (value: string) => taxonomyText(t, 'categories', value);
  // Accessories is the form's starting muscle and is not in the muscle taxonomy.
  const muscleText = (value: string) =>
    value === 'Accessories' ? t('exercises.accessories') : taxonomyText(t, 'muscles', value);
  const fixedType = preferences.workoutTypes.find((item) => item.id === fixedTypeId);
  const title = customOnly
    ? t('exercises.customTitle')
    : fixedType ? typeText(fixedType.name) : t('exercises.allTitle');
  const visibleTypes = preferences.workoutTypes.filter((item) => !item.hidden);
  const active = catalogFilterCount(filters);
  const filtered = useMemo(
    () =>
      filterCatalog(projectionSource, {
        query: deferredQuery,
        types: filters.types,
        equipment: filters.equipment,
        exerciseCategories: filters.exerciseCategories,
        includeGroupInSearch: true,
        language: exerciseText.language,
      }).filter((item) => !fixedTypeId || item.workoutTypeIds.includes(fixedTypeId)),
    [projectionSource, fixedTypeId, filters, deferredQuery, exerciseText],
  );
  const groups = useMemo(() => groupCatalogByMovement(filtered), [filtered]);
  const { equipment } = catalogFacets(projectionSource);
  const { equipment: forgeEquipment } = catalogFacets(forgeCatalogSource);
  const { categories: muscleValues } = catalogFacets(forgeCatalogSource);
  const muscles = onePerLabel(muscleValues, muscleText, [primaryMuscle, ...secondaryMuscles]);
  const filterFacets = useMemo<CatalogFilterFacet[]>(() => {
    const scoped = (draft: CatalogFilterState, includeEquipment: boolean) =>
      filterCatalog(projectionSource, {
        types: fixedTypeId ? [fixedTypeId] : draft.types,
        equipment: includeEquipment ? draft.equipment : [],
        includeGroupInSearch: false,
      });
    const typeFacet: CatalogFilterFacet = {
      key: 'types',
      title: t('exercises.workoutType'),
      icon: 'layers',
      options: visibleTypes.map((item) => ({ value: item.id, label: typeText(item.name) })),
      readOnly: Boolean(fixedTypeId),
    };
    const equipmentChoices = (values: string[]) =>
      sortByLabel(values, exerciseText.equipment, exerciseText.language)
        .map((value) => ({ value, label: exerciseText.equipment(value) }));
    const categoryChoices = (items: ExerciseCatalogItem[]) =>
      sortByLabel([...new Set(items.map((item) => item.category))].sort(), categoryText, interfaceLanguage)
        .map((value) => ({ value, label: categoryText(value) }));
    const common: CatalogFilterFacet[] = [
      {
        key: 'equipment', title: t('exercises.equipment'), icon: 'fitness-outline',
        options: equipmentChoices(equipment),
        optionsFor: (draft) => equipmentChoices(catalogFacets(scoped(draft, false)).equipment),
      },
      {
        key: 'exerciseCategories', title: t('exercises.category'), icon: 'activity',
        options: categoryChoices(projectionSource),
        optionsFor: (draft) => categoryChoices(scoped(draft, true)),
      },
    ];
    return [typeFacet, ...common];
  }, [equipment, fixedTypeId, projectionSource, visibleTypes, t, exerciseText, interfaceLanguage]);
  const editableFilterFacets = useMemo(
    () => filterFacets.filter((facet) => !facet.readOnly),
    [filterFacets],
  );
  // A new custom exercise can choose from the full Forge catalogue even when
  // this browser is scoped to an empty custom-only source.
  const forgeEquipmentOptions = forgeEquipment;
  const customEquipmentOptions = useMemo(
    () => catalogFacets(catalog.customExercises).equipment,
    [catalog.customExercises],
  );
  const equipmentOptions = useMemo(
    // Bodyweight is a first-class default for a new custom exercise even
    // though the imported catalogue expresses it as no equipment.
    () => Array.from(new Set([
      'Bodyweight',
      ...sortByLabel([...new Set([...forgeEquipmentOptions, ...customEquipmentOptions])], exerciseText.equipment, exerciseText.language),
    ])),
    [customEquipmentOptions, forgeEquipmentOptions, exerciseText],
  );
  const forgeCategoryOptions = useMemo(
    () => Array.from(new Set(catalog.exercises.map((item) => item.group))),
    [catalog.exercises],
  );
  const customCategoryOptions = useMemo(
    () => Array.from(new Set(catalog.customExercises.map((item) => item.group))),
    [catalog.customExercises],
  );
  const categoryOptions = useMemo(
    () => sortByLabel(
      Array.from(new Set([...forgeCategoryOptions, ...customCategoryOptions])).sort(),
      exerciseText.group,
      exerciseText.language,
    ),
    [customCategoryOptions, forgeCategoryOptions, exerciseText],
  );
  const storedGroup = (typed: string) =>
    resolveTypedName(typed, categoryOptions, forgeCategoryOptions, exerciseText.language, exerciseText.group);
  // A picked group is already the stored name; only typed text needs resolving.
  const resolvedGroup = categorySource ? group : storedGroup(group);
  const taxonomyCategoryOptions = useMemo(
    () =>
      catalogTaxonomies.categories.flatMap((value) =>
        typeof value === 'string' ? [] : [value.label],
      ),
    [],
  );
  const formEquipment = useMemo(() => {
    if (!formParent) return [];
    return Array.from(
      new Set(
        [...catalog.exercises, ...catalog.customExercises]
          .filter((item) => item.group === formParent)
          .map((item) => item.equipment),
      ),
    );
  }, [catalog.customExercises, catalog.exercises, formParent]);
  // The form's choices match what is typed in either the shown language or English.
  const matches = (value: string, label: string, query: string) =>
    searchable(value).includes(query) || searchable(label).includes(query);
  const selectableEquipment = formParent ? formEquipment : equipmentOptions;
  const equipmentValue = equipmentValues[0] ?? 'Bodyweight';
  const usesCustomEquipment = equipmentValues.some((value) => !selectableEquipment.includes(value));
  const sourceForCategory = (value: string): CatalogSource =>
    forgeCategoryOptions.some((item) => item.toLocaleLowerCase() === value.toLocaleLowerCase())
      ? 'forge'
      : 'custom';
  const sourceForEquipment = (value: string): CatalogSource =>
    value === 'Bodyweight' || forgeEquipmentOptions.some((item) => item.toLocaleLowerCase() === value.toLocaleLowerCase())
      ? 'forge'
      : 'custom';
  const categoryMatches = useMemo(() => {
    const query = searchable(group.trim());
    return query
      ? categoryOptions
          .filter((item) => matches(item, exerciseText.group(item), query))
          .slice(0, 5)
          .map((item) => ({ value: item, source: sourceForCategory(item) }))
      : [];
  }, [categoryOptions, exerciseText, forgeCategoryOptions, group]);
  const isExistingCategory = categoryOptions.some(
    (item) => item.toLocaleLowerCase() === resolvedGroup.trim().toLocaleLowerCase(),
  );
  const filteredCategoryOptions = useMemo(() => {
    const normalized = searchable(deferredSelectorQuery.trim());
    return normalized
      ? taxonomyCategoryOptions.filter((item) => matches(item, categoryText(item), normalized))
      : taxonomyCategoryOptions;
  }, [deferredSelectorQuery, taxonomyCategoryOptions, t]);
  const filteredEquipmentOptions = useMemo(() => {
    const normalized = searchable(deferredSelectorQuery.trim());
    return normalized
      ? selectableEquipment.filter((item) => matches(item, exerciseText.equipment(item), normalized))
      : selectableEquipment;
  }, [selectableEquipment, deferredSelectorQuery, exerciseText]);
  const isCustom = useCallback(
    (item: ExerciseCatalogItem) => catalog.customExercises.some((custom) => custom.id === item.id),
    [catalog.customExercises],
  );
  const openCreate = useCallback((parent: string | null) => {
    lightHaptic();
    // Don't carry a search keyboard from the list into the form.
    Keyboard.dismiss();
    savingVariation.current = false;
    const inherited = parent
      ? [...catalog.exercises, ...catalog.customExercises].find((item) => item.group === parent)
      : undefined;
    setEditing(null);
    setFormView('details');
    setShowOptionalDetails(false);
    setName('');
    setSaveError(null);
    setGroup(parent ?? '');
    setCategorySource(parent
      ? forgeCategoryOptions.some((item) => item.toLocaleLowerCase() === parent.toLocaleLowerCase()) ? 'forge' : 'custom'
          : null);
    const nextEquipment = inherited?.equipmentIds?.length
      ? inherited.equipmentIds.map((value) => taxonomyLabel('equipment', value))
      : [inherited?.primaryEquipment ?? inherited?.equipment ?? 'Bodyweight'];
    setEquipmentValues(nextEquipment);
    setEquipmentDraft(nextEquipment);
    setPrimaryMuscle(inherited?.primaryMuscle ?? 'Accessories');
    setExerciseCategory(inherited?.category ?? 'Full Body');
    setSecondaryMuscles(inherited?.secondaryMuscles ?? []);
    setWorkoutTypeIds(inherited?.workoutTypeIds ?? (fixedTypeId ? [fixedTypeId] : ['strength']));
    setUnilateral(inherited?.laterality === 'unilateral');
    setFormParent(parent);
  }, [catalog.exercises, catalog.customExercises, fixedTypeId, forgeCategoryOptions]);
  const handleToggleMovement = useCallback((movement: string) => {
    selectionHaptic();
    setExpanded((current) => (current === movement ? null : movement));
  }, []);
  const handleOpenExercise = useCallback((item: ExerciseCatalogItem) => {
    Keyboard.dismiss();
    navigation.push('ExerciseInfo', infoParams(item));
  }, [navigation]);
  // The web view of the 3D animation takes the longest to start. One page waits behind the list with it running, and
  // `push` opens that page with the exercise the user chose. Its own exercise has the body most animations use, which
  // the web view then has too. Custom exercises have no animation.
  const waiting = useMemo(
    () => catalog.exercises.find(({ id }) => exercise3dClips[id]?.files.includes('body-grip-male')),
    [catalog.exercises],
  );
  useEffect(() => {
    if (Platform.OS === 'web' || customOnly || !isFocused || !bodyReady || !waiting) return undefined;
    // After the list has settled.
    let cancel = () => {};
    const timer = setTimeout(() => {
      cancel = runWhenIdle(() => navigation.preload('ExerciseInfo', infoParams(waiting)));
    }, 600);
    return () => {
      clearTimeout(timer);
      cancel();
    };
  }, [bodyReady, customOnly, isFocused, navigation, waiting]);
  // A page nobody opened goes with the list, and its web view with it.
  useEffect(() => () => {
    const state = navigation.getState() as StackNavigationState<RootStackParamList>;
    const without = { ...state, preloadedRoutes: [] };
    if (state.preloadedRoutes.length) navigation.dispatch(CommonActions.reset(without));
  }, [navigation]);
  const handleRemoveExercise = useCallback(
    // Swipe-delete is immediate (design.md); an exercise logged in workouts asks first.
    (item: ExerciseCatalogItem) => {
      const used = completedWorkouts.some((workout) =>
        workout.exercises.some((exercise) => (exercise.exerciseId ?? exercise.exerciseSnapshot?.id) === item.id),
      );
      if (used) setPendingDelete(item);
      else {
        errorHaptic();
        catalog.removeCustomExercise(item.id);
      }
    },
    [catalog, completedWorkouts],
  );
  const openEdit = (item: ExerciseCatalogItem) => {
    lightHaptic();
    Keyboard.dismiss();
    savingVariation.current = false;
    setFormView('details');
    setEditing(item);
    setName(item.variation || item.name);
    setSaveError(null);
    setShowOptionalDetails(true);
    setGroup(item.group);
    setCategorySource(sourceForCategory(item.group));
    const nextEquipment = item.equipmentIds?.length
      ? item.equipmentIds.map((value) => taxonomyLabel('equipment', value))
      : [item.primaryEquipment ?? item.equipment];
    setEquipmentValues(nextEquipment);
    setEquipmentDraft(nextEquipment);
    setPrimaryMuscle(item.primaryMuscle);
    setExerciseCategory(item.category);
    setSecondaryMuscles(item.secondaryMuscles);
    setWorkoutTypeIds(item.workoutTypeIds);
    setUnilateral(item.laterality === 'unilateral');
    setFormParent(item.group);
  };
  useEffect(() => {
    const id = route.params?.editExerciseId;
    if (!isFocused || !id) return;
    const item = catalog.customExercises.find((exercise) => exercise.id === id);
    navigation.setParams({ editExerciseId: undefined });
    if (item) openEdit(item);
  }, [isFocused, route.params?.editExerciseId, catalog.customExercises, navigation]);
  const save = (): boolean => {
    if (!name.trim() || savingVariation.current) return false;
    savingVariation.current = true;
    const parent = catalog.exercises.find((item) => item.group === resolvedGroup);
    const builtInEquipment = ['Bodyweight', ...forgeEquipmentOptions];
    const equipmentIds = [...new Set(equipmentValues.map((value) =>
      resolveTypedName(value, equipmentOptions, builtInEquipment, exerciseText.language, exerciseText.equipment)))];
    const exercise = {
      // Editing keeps every field the form does not show (trackingType, searchTerms, family, mechanics...).
      ...editing,
      id: editing?.id ?? `custom-${Date.now()}`,
      name: name.trim(),
      group: resolvedGroup.trim() || storedGroup(name).trim(),
      variation: name.trim(),
      variationFacets: customVariationFacets(name),
      equipment: equipmentIds.join(' & ') || parent?.equipment || 'Bodyweight',
      equipmentIds: equipmentIds.length ? equipmentIds : ['Bodyweight'],
      primaryEquipment: equipmentIds[0] ?? 'Bodyweight',
      category: exerciseCategory,
      aliases: editing?.aliases ?? [],
      workoutTypeIds,
      primaryMuscle,
      secondaryMuscles,
      laterality: unilateral ? 'unilateral' : 'bilateral',
      restSeconds: editing?.restSeconds,
    };
    const persisted = editing ? catalog.updateCustomExercise(exercise) : catalog.addCustomExercise(exercise);
    if (!persisted) {
      // A variation with the same group + name/facets + equipment already exists;
      // keep the form open and tell the user instead of silently closing.
      savingVariation.current = false;
      setSaveError(t('exercises.duplicate'));
      return false;
    }
    setSaveError(null);
    successHaptic();
    return true;
  };
  const closeForm = () => {
    savingVariation.current = false;
    setFormParent(undefined);
    setEditing(null);
    setFormView('details');
    setShowOptionalDetails(false);
  };
  // D3: an edited form asks before closing; compare against the values it opened with.
  const formSnapshot = JSON.stringify([name, group, categorySource, equipmentValues, primaryMuscle, exerciseCategory, secondaryMuscles, workoutTypeIds, unilateral]);
  const formBaseline = useRef<string | null>(null);
  useEffect(() => {
    formBaseline.current = formParent === undefined ? null : formSnapshot;
    // Only when the form opens; later edits must not move the baseline.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formParent, editing]);
  const discardGuard = useSheetDiscardGuard(
    () => formBaseline.current !== null && formBaseline.current !== formSnapshot,
    closeForm,
  );
  const toggleSecondary = (value: string) => {
    selectionHaptic();
    setSecondaryMuscles((current) =>
      current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
    );
  };
  const toggleSection = (value: string) => {
    selectionHaptic();
    setWorkoutTypeIds((current) =>
      current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
    );
  };
  const toggleEquipmentDraft = (value: string) => {
    selectionHaptic();
    setEquipmentDraft((current) => current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value]);
  };
  // The form sheet has no reanimated content layout, so it animates its own
  // view swaps with LayoutAnimation.
  const transitionFormView = (nextView: ExerciseFormView) => {
    animateNextLayout(reducedMotion);
    setSelectorQuery('');
    setFormView(nextView);
  };
  const toggleOptionalDetails = () => {
    animateNextLayout(reducedMotion);
    selectionHaptic();
    setShowOptionalDetails((current) => !current);
  };
  // A searchable selector caps its height so it stays above the keyboard and
  // never grows to the top of the viewport. It sizes to its content up to this
  // cap (hug-then-scroll, ADR 0005), so a short picker has no trailing gap.
  const compactSelectorMaxHeight = Math.min(viewportHeight * 0.52, 440);
  // Equipment is commonly the longest Add variation picker. Give its list
  // enough context to compare choices while keeping the confirmation action
  // fixed at the bottom of the sheet.
  const equipmentSelectorMaxHeight = Math.min(viewportHeight * 0.72, 620);
  const activeSelectorMaxHeight = formView === 'equipment'
    ? equipmentSelectorMaxHeight
    : compactSelectorMaxHeight;
  // The form sizes to its content (no trailing empty space) up to this cap,
  // past which it scrolls. Content stays anchored at the top.
  const detailFormHeight = Math.min(viewportHeight * 0.82, 620);
  return (
    <AppScreen edges={['top']} backgroundColor={theme.background}>
      <View style={styles.screen}>
        <SettingsDetailHeader
          title={title}
          userName={fixedType?.source === 'custom'}
          navigation={navigation}
          elevated={headerElevated}
          backAccessibilityLabel={t('exercises.backToExercises')}
          rightAction={
            <HeaderAction
              accessibilityLabel={t('exercises.createCustom')}
              icon="add"
              iconOnly
              onPress={() => openCreate(null)}
            />
          }
        />
        <FlatList
          testID="exercise-browser-scroll"
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: styles.content.paddingBottom + bottomInset }]}
          data={groups}
          keyExtractor={([group]) => group}
          initialNumToRender={12}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews={Platform.OS !== 'web'}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          directionalLockEnabled
          onScroll={(event) => setHeaderElevated(event.nativeEvent.contentOffset.y > 1)}
          scrollEventThrottle={16}
          extraData={expanded}
          ListHeaderComponent={<View style={styles.searchRow}>
            <ForgeSearchField
              value={query}
              onChangeText={setQuery}
              accessibilityLabel={t('exercises.searchExercises')}
              placeholder={t('exercises.searchExercises')}
              style={styles.searchFlex}
            />
            {!customOnly && (
              <Button
                accessibilityLabel={active ? t('exercises.filtersActive', { count: active }) : t('common.filters')}
                label={active ? t('exercises.filtersCount', { count: active }) : t('common.filters')}
                icon="filter"
                variant="secondary"
                tone="neutral"
                onPress={() => {
                  setFiltersOpen(true);
                }}
                style={[styles.filters, active > 0 && styles.filtersActive]}
              />
            )}
          </View>}
          renderItem={({ item: [group, items] }) => (
            <Movement
              group={group}
              items={items}
              expanded={expanded === group}
              searching={Boolean(query)}
              onToggle={handleToggleMovement}
              onOpen={handleOpenExercise}
              onAdd={openCreate}
              isCustom={isCustom}
              onRemove={handleRemoveExercise}
            />
          )}
          ListEmptyComponent={!bodyReady ? (
            <View testID="exercise-browser-loading" style={styles.empty}>
              <ActivityIndicator size="small" color={theme.textSecondary} />
            </View>
          ) : !groups.length ? (
            <View style={styles.empty}>
              <Text style={styles.movementName}>{t('exercises.noneFound')}</Text>
              <Text style={[styles.meta, styles.emptyHint]}>{query && active ? t('exercises.clearSearchOrFilters') : query ? t('exercises.clearSearchHint') : t('exercises.clearFiltersOrCreate')}</Text>
              {(query || active > 0) && (
                  <Button label={active ? t('exercises.clearFilters') : t('exercises.clearSearch')} variant="ghost" onPress={() => (active ? setFilters(emptyCatalogFilters()) : setQuery(''))} />
                )}
            </View>
          ) : null}
        />
        {!customOnly && (
          <ForgeCatalogFilterSheet
          testID="exercise-filter-sheet"
          visible={filtersOpen}
          filters={filters}
          facets={editableFilterFacets}
          onApply={setFilters}
          onClose={() => setFiltersOpen(false)}
        />
        )}
        <ForgeBottomSheet
          visible={formParent !== undefined}
          onClose={closeForm}
          onBeforeClose={discardGuard.onBeforeClose}
          overlay={discardGuard.overlay}
          onBackRequest={() => {
            if (discardGuard.onBackRequest()) return true;
            if (formView === 'details') return false;
            transitionFormView('details');
            return true;
          }}
          accessibilityLabel={t('exercises.closeForm')}
          surfaceTestID="custom-exercise-form-surface"
          keyboardAvoiding
        >
          {(close) => (
            <View style={[
              styles.formSheet,
              formView === 'details'
                ? { maxHeight: detailFormHeight }
                : { maxHeight: activeSelectorMaxHeight },
            ]}>
              <ForgeBottomSheetHandle />
              <ForgeSheetHeader
                title={formView === 'details'
                  ? editing
                    ? t('exercises.editVariation')
                    : formParent
                      ? t('exercises.addVariation')
                      : t('exercises.newExercise')
                    : formView === 'category'
                    ? t('exercises.category')
                    : formView === 'family'
                      ? t('exercises.exerciseGroup')
                        : formView === 'equipment'
                          ? t('exercises.equipment')
                          : formView === 'customEquipment'
                            ? t('exercises.customEquipment')
                        : formView === 'workoutTypes'
                          ? t('exercises.workoutTypes')
                          : formView === 'primaryMuscle'
                            ? t('exercises.primaryMuscle')
                            : t('exercises.secondaryMuscles')}
                onClose={close}
                closeAccessibilityLabel={t('exercises.closeForm')}
                // On the main form the close sits on the left and Save (the
                // success check) on the right, matching the app's edit forms;
                // sub-views keep Back on the left and close on the right.
                closePosition={formView === 'details' ? 'left' : 'right'}
                leading={formView !== 'details' ? (
                  <ForgeBackButton
                    accessibilityLabel={t('exercises.backToForm')}
                    onPress={() => transitionFormView('details')}
                  />
                ) : undefined}
                trailing={formView === 'details' ? (
                  <HeaderAction
                    accessibilityLabel={t('exercises.saveVariation')}
                    icon="check"
                    iconOnly
                    variant="outline"
                    tone="success"
                    disabled={!name.trim()}
                    haptic="none"
                    onPress={() => { if (save()) { discardGuard.release(); close(); } }}
                  />
                ) : undefined}
              />
              {formView === 'details' ? (
                <>
                  <ForgeSheetScrollView
                    style={styles.formScrollDetails}
                    contentContainerStyle={styles.form}
                    keyboardShouldPersistTaps="handled"
                    keyboardDismissMode="on-drag"
                    directionalLockEnabled
                  >
                    <ForgeCard variant="nested" style={styles.formNameCard}>
                      <View style={styles.fieldHeader}>
                        <Text style={styles.fieldLabel}>{t('common.name')}</Text>
                        <Text style={styles.fieldRequired}>{t('exercises.required')}</Text>
                      </View>
                      <TextInput
                        accessibilityLabel={t('exercises.exerciseName')}
                        value={name}
                        onChangeText={(value) => { setName(value); if (saveError) setSaveError(null); }}
                        placeholder={formParent ? t('exercises.variationName') : t('exercises.exerciseName')}
                        placeholderTextColor={theme.muted}
                        style={styles.formNameInput}
                      />
                      {saveError ? (
                        <Text style={[styles.fieldRequired, { color: theme.textDestructive }]}>{saveError}</Text>
                      ) : null}
                    </ForgeCard>
                    <View style={styles.formEssentialsGrid}>
                      <FormLinkCard
                        icon="fitness-outline"
                        label={t('exercises.equipment')}
                        value={equipmentValues.length > 1
                          ? t('exercises.selected', { count: equipmentValues.length })
                          : equipmentValue ? exerciseText.equipment(equipmentValue) : t('exercises.customValue')}
                        accessibilityLabel={t('exercises.equipment')}
                        onPress={() => {
                          setEquipmentDraft(equipmentValues);
                          transitionFormView('equipment');
                        }}
                      />
                      {!formParent ? (
                        <FormLinkCard
                          icon="activity"
                          label={t('exercises.category')}
                          value={categoryText(exerciseCategory)}
                          accessibilityLabel={t('exercises.exerciseCategory')}
                          onPress={() => {
                            if (!showOptionalDetails) setShowOptionalDetails(true);
                            transitionFormView('category');
                          }}
                        />
                      ) : null}
                    </View>
                    <ForgeCard variant="nested" style={styles.formOptionalCard}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('exercises.optionalDetails')}
                        onPress={toggleOptionalDetails}
                        style={({ pressed }) => [styles.optionalTrigger, pressed && pressedFeedback]}
                      >
                        <Icon name="note" size={20} color={theme.textSecondary} />
                        <View style={styles.optionalCopy}>
                          <Text style={styles.optionalTitle}>{t('exercises.optionalDetails')}</Text>
                          {!showOptionalDetails ? (
                            <Text style={styles.optionalSubtitle}>{t('exercises.optionalSummary')}</Text>
                          ) : null}
                        </View>
                        <Icon name={showOptionalDetails ? 'chevron-down' : 'chevron-forward'} size={20} color={theme.textSecondary} />
                      </Pressable>
                      {showOptionalDetails ? (
                        <View style={styles.optionalRows}>
                          {!formParent ? (
                            <>
                              <SettingsRow
                                title={t('exercises.exerciseGroup')}
                                trailing={<Text style={styles.formValue}>{resolvedGroup ? exerciseText.group(resolvedGroup) : t('common.none')}</Text>}
                                disclosure
                                showDivider
                                onPress={() => transitionFormView('family')}
                              />
                            </>
                          ) : null}
                          <SettingsRow
                            title={t('exercises.workoutTypes')}
                            trailing={<Text style={styles.formValue}>{workoutTypeIds.length ? t('exercises.selected', { count: workoutTypeIds.length }) : t('common.none')}</Text>}
                            disclosure
                            showDivider
                            onPress={() => transitionFormView('workoutTypes')}
                          />
                          <SettingsRow
                            title={t('exercises.primaryMuscle')}
                            trailing={<Text style={styles.formValue}>{muscleText(primaryMuscle)}</Text>}
                            disclosure
                            showDivider
                            onPress={() => transitionFormView('primaryMuscle')}
                          />
                          <SettingsRow
                            title={t('exercises.secondaryMuscles')}
                            trailing={<Text style={styles.formValue}>{secondaryMuscles.length ? t('exercises.selected', { count: secondaryMuscles.length }) : t('common.none')}</Text>}
                            disclosure
                            showDivider
                            onPress={() => transitionFormView('secondaryMuscles')}
                          />
                          <SettingsRow
                            title={t('exercises.unilateral')}
                            subtitle={t('exercises.unilateralHint')}
                            accessibilityRole="switch"
                            accessibilityLabel={t('exercises.unilateral')}
                            accessibilityState={{ checked: unilateral }}
                            haptic="none"
                            onPress={() => { selectionHaptic(); setUnilateral((current) => !current); }}
                            trailing={<ForgeSwitch value={unilateral} testID="exercise-form-unilateral-switch" />}
                          />
                        </View>
                      ) : null}
                    </ForgeCard>
                  </ForgeSheetScrollView>
                </>
              ) : (
                <>
                <ForgeSheetScrollView
                  testID={formView === 'equipment' ? 'exercise-equipment-selector-scroll' : undefined}
                  style={styles.formScroll}
                  contentContainerStyle={[
                    styles.formPickerContent,
                    formView === 'equipment' && { paddingBottom: floatingCtaClearance },
                  ]}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="on-drag"
                  directionalLockEnabled
                >
                  {formView === 'family' ? (
                    <>
                      <ForgeSearchField
                        value={categorySource ? exerciseText.group(group) : group}
                        onChangeText={(value) => { setGroup(value); setCategorySource(null); }}
                        accessibilityLabel={t('exercises.searchGroups')}
                        placeholder={t('exercises.searchOrAddGroup')}
                      />
                      <ExerciseFormOptionList
                        options={categoryMatches.length ? categoryMatches : categoryOptions.map((value) => ({ value, source: sourceForCategory(value) }))}
                        selected={resolvedGroup}
                        labelFor={exerciseText.group}
                        accessibilityLabelFor={(name) => t('exercises.useGroup', { name })}
                        onSelect={(value, source) => { setGroup(value); setCategorySource(source); transitionFormView('details'); }}
                        sourceIcon
                        footer={group.trim() && !isExistingCategory ? (
                          <FormChoiceRow
                            label={t('exercises.addGroupLabel', { name: group.trim() })}
                            icon="add"
                            accessibilityLabel={t('exercises.addGroup', { name: group.trim() })}
                            onPress={() => { setCategorySource('custom'); transitionFormView('details'); }}
                          />
                        ) : null}
                      />
                    </>
                  ) : null}
                  {formView === 'category' ? (
                    <>
                      <ForgeSearchField
                        value={selectorQuery}
                        onChangeText={setSelectorQuery}
                        accessibilityLabel={t('exercises.searchCategories')}
                        placeholder={t('exercises.searchCategories')}
                      />
                      <ExerciseFormOptionList
                        options={filteredCategoryOptions.map((value) => ({ value, source: 'forge' as const }))}
                        selected={exerciseCategory}
                        labelFor={categoryText}
                        accessibilityLabelFor={(name) => t('exercises.categoryOption', { name })}
                        onSelect={(value) => { setExerciseCategory(value); transitionFormView('details'); }}
                      />
                    </>
                  ) : null}
                  {formView === 'equipment' ? (
                    <>
                      <ForgeSearchField
                        value={selectorQuery}
                        onChangeText={setSelectorQuery}
                        accessibilityLabel={t('exercises.searchEquipment')}
                        placeholder={t('exercises.searchEquipment')}
                      />
                      <FormChoiceRow
                        label={usesCustomEquipment ? t('exercises.customEquipmentValue', { name: equipmentValue || t('exercises.equipment') }) : t('exercises.customEquipment')}
                        icon="add"
                        role="button"
                        selected={usesCustomEquipment && equipmentDraft.length === 1}
                        accessibilityLabel={usesCustomEquipment ? t('exercises.editCustomEquipment') : t('exercises.addCustomEquipment')}
                        onPress={() => {
                          setEquipmentValues(equipmentDraft);
                          transitionFormView('customEquipment');
                        }}
                      />
                      <ExerciseFormOptionList
                        options={filteredEquipmentOptions.map((value) => ({ value, source: sourceForEquipment(value) }))}
                        selectedValues={equipmentDraft}
                        labelFor={exerciseText.equipment}
                        accessibilityLabelFor={(name) => t('exercises.equipmentOption', { name })}
                        multiple
                        onSelect={(value) => toggleEquipmentDraft(value)}
                        sourceIcon
                      />
                    </>
                  ) : null}
                  {formView === 'customEquipment' ? (
                    <ForgeCard variant="nested" style={styles.customEquipmentCard}>
                      <Text style={styles.customEquipmentLabel}>{t('exercises.equipmentName')}</Text>
                      <TextInput
                        accessibilityLabel={t('exercises.customEquipment')}
                        value={usesCustomEquipment ? equipmentValue : ''}
                        onChangeText={(value) => {
                          const next = value.trim() ? [value] : [];
                          setEquipmentValues(next);
                          setEquipmentDraft(next);
                        }}
                        placeholder={t('exercises.equipmentExample')}
                        placeholderTextColor={theme.muted}
                        style={styles.input}
                      />
                    </ForgeCard>
                  ) : null}
                  {formView === 'workoutTypes' ? (
                    <View accessibilityLabel={t('exercises.workoutTypeChoices')}>
                      <ForgeCard variant="nested" size="compact" style={styles.formChoiceList}>
                        {visibleTypes.map((type, index) => (
                          <FormChoiceRow
                            key={type.id}
                            label={typeText(type.name)}
                            icon={workoutTypeIcon(type)}
                            selected={workoutTypeIds.includes(type.id)}
                            role="checkbox"
                            showDivider={index < visibleTypes.length - 1}
                            accessibilityLabel={t('exercises.workoutTypeOption', { name: typeText(type.name) })}
                            onPress={() => toggleSection(type.id)}
                          />
                        ))}
                      </ForgeCard>
                    </View>
                  ) : null}
                  {formView === 'primaryMuscle' ? (
                    <ExerciseFormOptionList
                      options={sortByLabel(muscles, muscleText, interfaceLanguage).map((value) => ({ value, source: 'forge' as const }))}
                      selected={primaryMuscle}
                      labelFor={muscleText}
                      accessibilityLabelFor={(name) => t('exercises.primaryOption', { name })}
                      onSelect={(value) => { setPrimaryMuscle(value); setSecondaryMuscles((current) => current.filter((item) => item !== value)); transitionFormView('details'); }}
                    />
                  ) : null}
                  {formView === 'secondaryMuscles' ? (
                    <View accessibilityLabel={t('exercises.secondaryChoices')}>
                      <ForgeCard variant="nested" size="compact" style={styles.formChoiceList}>
                        {sortByLabel(muscles, muscleText, interfaceLanguage).filter((muscle) => muscle !== primaryMuscle).map((muscle, index, choices) => (
                          <FormChoiceRow
                            key={muscle}
                            label={muscleText(muscle)}
                            selected={secondaryMuscles.includes(muscle)}
                            role="checkbox"
                            showDivider={index < choices.length - 1}
                            accessibilityLabel={t('exercises.secondaryOption', { name: muscleText(muscle) })}
                            onPress={() => toggleSecondary(muscle)}
                          />
                        ))}
                      </ForgeCard>
                    </View>
                  ) : null}
                </ForgeSheetScrollView>
                {formView === 'equipment' ? (
                  <ForgeFloatingCta
                    label={equipmentDraft.length ? t('exercises.applyCount', { count: equipmentDraft.length }) : t('common.apply')}
                    accessibilityLabel={t('exercises.applyEquipment')}
                    disabled={!equipmentDraft.length}
                    tone="success"
                    onPress={() => {
                      setEquipmentValues(equipmentDraft);
                      transitionFormView('details');
                    }}
                  />
                ) : null}
                </>
              )}
            </View>
          )}
        </ForgeBottomSheet>
      </View>
      <ForgeConfirmationDialog
        visible={pendingDelete !== null}
        title={t('exercises.deleteTitle')}
        message={t('exercises.deleteMessage', { name: pendingDelete ? exerciseText.catalogName(pendingDelete) : '' })}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('exercises.deleteExercise')}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          errorHaptic();
          if (pendingDelete) catalog.removeCustomExercise(pendingDelete.id);
          setPendingDelete(null);
        }}
        testID="exercise-delete-confirm"
      />
    </AppScreen>
  );
}

function FormChoiceRow({
  label,
  accessibilityLabel,
  selected = false,
  onPress,
  icon,
  role = 'radio',
  showDivider = false,
}: {
  label: string;
  accessibilityLabel: string;
  selected?: boolean;
  onPress: () => void;
  icon?: IconName;
  role?: 'checkbox' | 'radio' | 'button';
  showDivider?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const theme = useForgeTheme();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={role === 'button' ? undefined : { checked: selected }}
      aria-checked={role === 'button' ? undefined : selected}
      onPress={() => {
        selectionHaptic();
        onPress();
      }}
      style={({ pressed }) => [
        styles.formChoice,
        showDivider && styles.formChoiceDivider,
        selected && { backgroundColor: theme.successSurface },
        pressed && pressedFeedback,
      ]}
    >
      {icon && <Icon name={icon} size={18} color={theme.textPrimary} />}
      <Text style={styles.formChoiceText}>{label}</Text>
      {selected ? (
        <Icon name="check" size={20} color={theme.selectionIndicator} weight="bold" testID="choice-selection-check" />
      ) : null}
    </Pressable>
  );
}

function FormLinkCard({
  icon,
  label,
  value,
  accessibilityLabel,
  onPress,
}: {
  icon: IconName;
  label: string;
  value: string;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <ForgeCard variant="nested" style={styles.formLinkCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        style={({ pressed }) => [styles.formLinkCardPressable, pressed && pressedFeedback]}
      >
        <View style={styles.formLinkTopRow}>
          <Icon name={icon} size={20} color={theme.textSecondary} />
          <Icon name="chevron-forward" size={18} color={theme.textSecondary} />
        </View>
        <Text style={styles.formLinkLabel}>{label}</Text>
        <Text style={styles.formLinkValue}>{value}</Text>
      </Pressable>
    </ForgeCard>
  );
}

function ExerciseFormOptionList({
  options,
  selected,
  selectedValues,
  labelFor,
  accessibilityLabelFor,
  onSelect,
  sourceIcon = false,
  footer,
  multiple = false,
}: {
  /** `value` is the stored English value; only its label is translated. */
  options: { value: string; source: CatalogSource }[];
  selected?: string;
  selectedValues?: readonly string[];
  labelFor: (value: string) => string;
  accessibilityLabelFor: (label: string) => string;
  onSelect: (value: string, source: CatalogSource) => void;
  sourceIcon?: boolean;
  footer?: React.ReactNode;
  multiple?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  // Render the first screenful synchronously, then the rest after a frame, so
  // opening a long picker (the exercise-group list is 100+ rows) doesn't block
  // the sheet's open animation with one big synchronous render.
  const [limit, setLimit] = useState(FORM_OPTION_INITIAL_RENDER);
  useEffect(() => {
    if (limit >= options.length) return;
    const raf = requestAnimationFrame(() => setLimit(options.length));
    return () => cancelAnimationFrame(raf);
  }, [limit, options.length]);
  const shown = options.length > limit ? options.slice(0, limit) : options;
  return (
    <View accessibilityRole={multiple ? undefined : 'radiogroup'}>
      <ForgeCard variant="nested" size="compact" style={styles.formChoiceList}>
        {shown.map((option, index) => (
          <FormChoiceRow
            key={option.value}
            label={labelFor(option.value)}
            icon={sourceIcon ? (option.source === 'forge' ? 'verified' : 'note') : undefined}
            selected={selectedValues ? selectedValues.includes(option.value) : selected === option.value}
            role={multiple ? 'checkbox' : 'radio'}
            showDivider={index < shown.length - 1 || Boolean(footer)}
            accessibilityLabel={accessibilityLabelFor(labelFor(option.value))}
            onPress={() => onSelect(option.value, option.source)}
          />
        ))}
        {footer}
      </ForgeCard>
    </View>
  );
}

const Movement = React.memo(function Movement({
  group,
  items,
  expanded,
  searching,
  onToggle,
  onOpen,
  onAdd,
  isCustom,
  onRemove,
}: {
  group: string;
  items: ExerciseCatalogItem[];
  expanded: boolean;
  /** A search is active, so a single collapsed result names the matched variation. */
  searching: boolean;
  onToggle: (group: string) => void;
  onOpen: (item: ExerciseCatalogItem) => void;
  onAdd: (group: string) => void;
  isCustom: (item: ExerciseCatalogItem) => boolean;
  onRemove: (item: ExerciseCatalogItem) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const theme = useForgeTheme();
  const t = useT();
  const exerciseText = useExerciseText();
  const groupLabel = exerciseText.group(group);
  const equipment = Object.entries(
    items.reduce<Record<string, ExerciseCatalogItem[]>>((result, item) => {
      (result[item.equipment] ??= []).push(item);
      return result;
    }, {}),
  );
  if (items.length === 1) {
    const item = items[0];
    // When a search narrowed this group to a single variation, lead the subtitle
    // with the matched variation (e.g. "Leaning") so the row says which one it is,
    // rather than only the group name + equipment/category.
    const matchedVariation = searching ? exerciseText.variationDetail(item) : null;
    const equipmentLabel = exerciseText.equipment(item.equipment);
    const facts = `${equipmentLabel} · ${taxonomyText(t, 'categories', item.category)}`;
    // Some variations are named after their equipment; say it once.
    const singleSubtitle = matchedVariation && matchedVariation !== equipmentLabel ? `${matchedVariation} · ${facts}` : facts;
    return (
      <SettingsSection>
        {isCustom(item) ? (
          // Swipe the whole exercise — its row and the Add-variation button —
          // as one unit, using the shared delete reveal so it matches routines.
          <SwipeToDeleteRow
            onDelete={() => onRemove(item)}
            deleteAccessibilityLabel={t('exercises.deleteNamed', { name: groupLabel })}
            contentBackgroundColor={theme.surface}
            borderRadius={24}
            deleteWidth={64}
            deleteIconSize={20}
          >
            {/* Pressing the card (to open it) tints the whole surface; the
                Add-variation button keeps its own opaque fill so it stays a
                distinct control on top of the tint. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('exercises.openNamed', { name: groupLabel })}
              unstable_pressDelay={80}
              onPress={() => { lightHaptic(); onOpen(item); }}
              style={({ pressed }) => pressed && { backgroundColor: theme.pressed }}
            >
              <SettingsRow
                title={groupLabel}
                subtitle={singleSubtitle}
                trailing={
                  <View style={styles.variationIcons}>
                    {item.laterality === 'unilateral' ? (
                      <UnilateralBadge size={18} color={theme.textSecondary} />
                    ) : null}
                    <Icon name="sparkles" size={19} color={theme.textSecondary} />
                  </View>
                }
                disclosure
              />
              <Button
                accessibilityLabel={t('exercises.addVariationTo', { name: groupLabel })}
                label={t('exercises.addVariation')}
                icon="add"
                iconSize={16}
                variant="outline"
                hitSlop={4}
                onPress={() => onAdd(group)}
                style={styles.singleAddVariation}
              />
            </Pressable>
          </SwipeToDeleteRow>
        ) : (
          <>
            <SettingsRow
              title={groupLabel}
              subtitle={singleSubtitle}
              accessibilityLabel={t('exercises.openNamed', { name: groupLabel })}
              onPress={() => onOpen(item)}
              trailing={item.laterality === 'unilateral' ? (
                  <UnilateralBadge size={18} color={theme.textSecondary} />
                ) : undefined}
              disclosure
            />
            <Button
              accessibilityLabel={t('exercises.addVariationTo', { name: groupLabel })}
              label={t('exercises.addVariation')}
              icon="add"
              iconSize={16}
              variant="outline"
              hitSlop={4}
              onPress={() => onAdd(group)}
              style={styles.singleAddVariation}
            />
          </>
        )}
      </SettingsSection>
    );
  }
  return (
    <SettingsSection>
      <SettingsRow
        title={groupLabel}
        subtitle={t('exercises.variationCount', { count: items.length })}
        accessibilityLabel={t('exercises.groupVariations', { name: groupLabel, count: items.length })}
        accessibilityState={{ expanded }}
        onPress={() => onToggle(group)}
        haptic="none"
        trailing={
          <Icon
            name={expanded ? 'chevron-down' : 'chevron-forward'}
            size={18}
            color={theme.textSecondary}
          />
        }
      />
      {expanded && (
        <View testID={`exercise-variations-${group}`} style={styles.variations}>
          {equipment.map(([label, variants]) => (
            <View key={label} style={styles.equipmentGroup}>
              <Text style={styles.equipmentTitle}>{exerciseText.equipment(label)}</Text>
              {variants.map((item) => {
                const label = exerciseText.variationDetail(item) || exerciseText.catalogName(item);
                const variation = (onPress: () => void) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('exercises.openNamed', { name: label })}
                    onPress={onPress}
                    style={({ pressed }) => [
                      styles.variation,
                      pressed && { backgroundColor: theme.pressed },
                    ]}
                  >
                    <ForgeExerciseName presentation="preview" style={styles.variationName}>{label}</ForgeExerciseName>
                    <View style={styles.variationIcons}>
                      {item.laterality === 'unilateral' && (
                        <UnilateralBadge size={18} color={theme.textSecondary} />
                      )}
                      {isCustom(item) && (
                        <Icon name="sparkles" size={18} color={theme.textSecondary} />
                      )}
                      <Icon name="chevron-forward" size={17} color={theme.slate} />
                    </View>
                  </Pressable>
                );
                return isCustom(item) ? (
                  <SwipeToDeleteRow
                    key={item.id}
                    onDelete={() => onRemove(item)}
                    deleteAccessibilityLabel={t('exercises.deleteNamed', { name: label })}
                    contentBackgroundColor={theme.surface}
                    deleteWidth={64}
                    deleteIconSize={20}
                  >
                    {variation(() => { lightHaptic(); onOpen(item); })}
                  </SwipeToDeleteRow>
                ) : (
                  <React.Fragment key={item.id}>
                    {variation(() => {
                      lightHaptic();
                      onOpen(item);
                    })}
                  </React.Fragment>
                );
              })}
            </View>
          ))}
          <Button
            onPress={() => onAdd(group)}
            accessibilityLabel={t('exercises.addVariationTo', { name: groupLabel })}
            label={t('exercises.addVariation')}
            icon="add"
            iconSize={16}
            variant="outline"
            hitSlop={4}
            style={styles.addVariation}
          />
        </View>
      )}
    </SettingsSection>
  );
});

const createStyles = (theme: import('../../types').ForgeTheme) =>
  StyleSheet.create({
    screen: { flex: 1 },
    scroll: { flex: 1 },
    content: {
      padding: settingsLayout.screenPadding,
      paddingTop: settingsLayout.contentTop,
      // Keep the bottom safe area inside the scroll extent so cards can
      // pass behind the home indicator without an opaque clipping band.
      paddingBottom: settingsLayout.contentBottom,
      gap: settingsLayout.listGap,
    },
    searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    searchFlex: { flex: 1 },
    filters: {
      // Matches the adjacent ForgeSearchField silhouette (height/radius) so the
      // search row reads as one control cluster.
      minHeight: 52,
      paddingHorizontal: 14,
      borderRadius: 16,
      gap: 6,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
    },
    filtersActive: { backgroundColor: theme.surfaceMuted },
    movementName: { ...typeScale.cardTitle, color: theme.ink },
    meta: { ...typeScale.supporting, color: theme.slate, marginTop: 2 },
    variations: {
      padding: 14,
      // Keep the expanded hierarchy inside the same opaque card. Using the
      // page-coloured inset here visually broke the card at its first row.
      backgroundColor: theme.surfaceElevated,
      borderTopWidth: 1,
      borderColor: theme.border,
      gap: 12,
    },
    // Owner decision: this variation group keeps its outlined box (design.md exception).
    equipmentGroup: {
      overflow: 'hidden',
      borderRadius: 12,
      backgroundColor: theme.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.divider,
    },
    equipmentTitle: {
      ...typeScale.label,
      color: theme.slate,
      paddingHorizontal: 12,
      paddingTop: 10,
      paddingBottom: 5,
    },
    variation: {
      minHeight: 56,
      paddingHorizontal: 12,
      paddingVertical: scaleUI(8),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: theme.divider,
    },
    variationName: { ...typeScale.cardTitle, color: theme.ink,
      flex: 1,
      minWidth: 0,
      flexShrink: 1,
    },
    variationIcons: { flexDirection: 'row', alignItems: 'center', gap: scaleUI(7),
      flexShrink: 0,
      marginLeft: scaleUI(12),
    },
    addVariation: {
      alignSelf: 'stretch',
      height: 38,
      minHeight: 38,
      width: '100%',
      marginTop: 0,
      borderRadius: 12,
      // Dashed add-outline in both themes (outlined in Dark, so Light matches).
      borderWidth: 1,
      borderStyle: 'dashed',
    },
    empty: { paddingTop: 60, paddingHorizontal: 28, alignItems: 'center' },
    emptyHint: { textAlign: 'center' },
    formSheet: { alignSelf: 'stretch', flexShrink: 1 },
    restTimeDefaultAction: {
      minWidth: 112,
      paddingHorizontal: 12,
    },
    restTimeDefaultActionSelected: { borderColor: theme.success, backgroundColor: theme.successSurface },
    restTimePickerContent: { paddingHorizontal: 20, paddingBottom: 24, gap: 10 },
    restTimeChoiceCard: { overflow: 'hidden', borderRadius: 18 },
    // Hug-then-scroll (ADR 0005): size to content and top-align, only scrolling
    // once the wrapper's maxHeight cap is reached — so a short picker (e.g. a few
    // equipment options) hugs the header instead of filling a tall fixed height
    // and leaving dead space above the docked Apply action.
    formScroll: { flexShrink: 1, minHeight: 0 },
    // Size to content (top-aligned) and only scroll once the sheet hits its cap.
    formScrollDetails: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
    form: { padding: 20, gap: 18 },
    formPickerContent: { padding: 20, gap: 12, paddingBottom: 36 },
    formNameCard: { padding: 14, gap: 8, borderRadius: 18 },
    formNameInput: {
      minHeight: 52,
      paddingHorizontal: 14,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.colorScheme === 'light' ? theme.surfaceElevated : theme.input,
      color: theme.ink,
      ...typeScale.body,
    },
    formEssentialsGrid: { flexDirection: 'row', gap: 12 },
    formLinkCard: { flex: 1, minWidth: 0, overflow: 'hidden', borderRadius: 18 },
    formLinkCardPressable: { minHeight: 112, flexGrow: 1, padding: 14, gap: 4 },
    formLinkTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
    formLinkLabel: { ...typeScale.cardTitle, color: theme.textPrimary, marginTop: 2 },
    formLinkValue: { ...typeScale.supporting, color: theme.textSecondary, paddingRight: 16 },
    formOptionalCard: { overflow: 'hidden', borderRadius: 18 },
    optionalTrigger: { minHeight: 68, paddingVertical: 8, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
    optionalCopy: { flex: 1, minWidth: 0 },
    optionalTitle: { ...typeScale.cardTitle, color: theme.textPrimary },
    optionalSubtitle: { ...typeScale.supporting, color: theme.textSecondary, marginTop: 1 },
    optionalRows: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider },
    formValue: { ...typeScale.supporting, color: theme.textSecondary, textAlign: 'right', maxWidth: 130 },
    formChoiceList: { overflow: 'hidden' },
    formChoice: { minHeight: 56, paddingVertical: 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
    formChoiceDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.divider },
    formChoiceText: { flex: 1, ...typeScale.cardTitle, color: theme.textPrimary },
    optionRow: { minHeight: 56, paddingVertical: 8, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 14 },
    optionDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider },
    optionLabel: { ...typeScale.controlLabel },
    optionsList: { marginHorizontal: 20, marginTop: 4 },
    input: {
      minHeight: 48,
      paddingHorizontal: 14,
      borderRadius: 16,
      backgroundColor: theme.colorScheme === 'light' ? theme.surfaceElevated : theme.input,
      borderWidth: 1,
      borderColor: theme.border,
      color: theme.ink,
      ...typeScale.body,
    },
    customEquipmentCard: { padding: 14, gap: 8, borderRadius: 18 },
    customEquipmentLabel: { ...typeScale.label, color: theme.textSecondary },
    fieldHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 5 },
    fieldLabel: { ...typeScale.label, color: theme.slate },
    fieldRequired: { ...typeScale.supporting, color: theme.textSecondary },
    singleAddVariation: {
      alignSelf: 'stretch',
      height: 38,
      minHeight: 38,
      margin: 12,
      width: 'auto',
      borderRadius: 12,
      // Dashed add-outline in both themes (outlined in Dark, so Light matches).
      borderWidth: 1,
      borderStyle: 'dashed',
    },
  });
