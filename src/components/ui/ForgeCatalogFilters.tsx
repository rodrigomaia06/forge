import { searchable } from '../../utils/searchable';
import { taxonomyText } from '../../i18n/taxonomy';
import { translator } from '../../i18n/translate';
import { useT } from '../../state/LanguageContext';
import { ForgePressable as Pressable } from './ForgePressable';
import { ForgeSheetScrollView } from './ForgeSheetScrollView';
import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { IconName } from '../../types';
import { typeScale } from '../../theme/tokens';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { scaleUI } from '../../theme/scale';
import { Button } from './Button';
import { ForgeBackButton } from './HeaderAction';
import { ForgeBottomSheet, ForgeBottomSheetHandle } from './ForgeBottomSheet';
import { ForgeFloatingCta, useForgeFloatingCtaClearance } from './ForgeFloatingCta';
import { ForgeSearchField } from './ForgeSearchField';
import { ForgeSheetHeader } from './ForgeSheetHeader';
import { ForgeText as Text } from './ForgeText';
import { Icon } from './Icon';
import { pressedFeedback } from './pressFeedback';
import { selectionHaptic } from './haptics';

export type CatalogFilterKey = 'types' | 'equipment' | 'exerciseCategories';
export type CatalogFilterState = Record<CatalogFilterKey, string[]>;
export type CatalogFilterOption = { value: string; label: string };
export type CatalogFilterFacet = {
  key: CatalogFilterKey;
  title: string;
  icon: IconName;
  options: CatalogFilterOption[];
  /** Choices may narrow as earlier draft facets are selected. */
  optionsFor?: (draft: CatalogFilterState) => CatalogFilterOption[];
  readOnly?: boolean;
};

export const emptyCatalogFilters = (): CatalogFilterState => ({
  types: [],
  equipment: [],
  exerciseCategories: [],
});

export function catalogFilterCount(filters: CatalogFilterState): number {
  return filters.types.length + filters.equipment.length + filters.exerciseCategories.length;
}

/** English name of an option whose label is translated, so English search terms keep working. */
function englishOptionName(key: CatalogFilterKey, value: string): string {
  if (key !== 'types') return value;
  // Workout type values are ids; a custom type's id is not a name.
  const name = taxonomyText(translator('en'), 'workoutTypes', value);
  return name === value ? '' : name;
}

const searchKeys = {
  types: 'common.searchTypes',
  equipment: 'common.searchEquipment',
  exerciseCategories: 'common.searchCategory',
} as const;

const noMatchingKeys = {
  types: 'common.noMatchingTypes',
  equipment: 'common.noMatchingEquipment',
  exerciseCategories: 'common.noMatchingCategories',
} as const;

export function ForgeCatalogFilterSheet({
  visible,
  filters,
  facets,
  onApply,
  onClose,
  testID,
  title,
  closeAccessibilityLabel,
  backdropAccessibilityLabel,
}: {
  visible: boolean;
  filters: CatalogFilterState;
  facets: CatalogFilterFacet[];
  onApply: (filters: CatalogFilterState) => void;
  onClose: () => void;
  testID?: string;
  /** Name the sheet for another Forge catalogue-like collection. */
  title?: string;
  closeAccessibilityLabel?: string;
  backdropAccessibilityLabel?: string;
}) {
  const t = useT();
  return (
    <ForgeBottomSheet
      testID={testID}
      surfaceTestID={testID ? `${testID}-surface` : undefined}
      visible={visible}
      onClose={onClose}
      accessibilityLabel={backdropAccessibilityLabel ?? t('common.closeExerciseFilters')}
      initialOffset={620}
      closeDistance={620}
      dismissThreshold={220}
    >
      {(close) => (
        <ForgeCatalogFilterContent
          filters={filters}
          facets={facets}
          title={title}
          closeAccessibilityLabel={closeAccessibilityLabel}
          headerWithDragHandle
          onApply={(next) => { onApply(next); close(); }}
          onCancel={close}
        />
      )}
    </ForgeBottomSheet>
  );
}

/** Reused inside another Forge sheet when opening a second native modal is unsafe. */
export function ForgeCatalogFilterContent({
  filters,
  facets,
  onApply,
  onCancel,
  onBack,
  fill = false,
  headerWithDragHandle = false,
  title,
  closeAccessibilityLabel,
}: {
  filters: CatalogFilterState;
  facets: CatalogFilterFacet[];
  onApply: (filters: CatalogFilterState) => void;
  onCancel: () => void;
  /**
   * Embedded (in-place) use: the filter is a sub-view of a parent sheet rather
   * than its own modal. When set, the header leads with a Back button (returning
   * to the parent view) instead of the close X, and Clear moves to the trailing
   * slot — the affordance users expect from the catalogue's other in-place swaps.
   */
  onBack?: () => void;
  /** Fill a parent sheet instead of creating a second sheet-sized region. */
  fill?: boolean;
  /** Make the handle and header one safe downward-drag target. */
  headerWithDragHandle?: boolean;
  /** Name the root of this reusable staged-filter flow. */
  title?: string;
  closeAccessibilityLabel?: string;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const { height: viewportHeight } = useWindowDimensions();
  const floatingCtaClearance = useForgeFloatingCtaClearance();
  const [draft, setDraft] = useState<CatalogFilterState>(filters);
  const [activeFacetKey, setActiveFacetKey] = useState<CatalogFilterKey | null>(null);
  const [choiceQuery, setChoiceQuery] = useState('');
  // Keep the native input responsive while a longer option list catches up.
  // This is local in-memory filtering, so it remains live rather than waiting
  // for an arbitrary debounce delay.
  const deferredChoiceQuery = useDeferredValue(choiceQuery);
  const count = catalogFilterCount(draft);
  const hasDraftChanges = (['types', 'equipment', 'exerciseCategories'] as const).some(
    (key) => draft[key].length !== filters[key].length || draft[key].some((value) => !filters[key].includes(value)),
  );
  useEffect(() => {
    setDraft(filters);
    setActiveFacetKey(null);
    setChoiceQuery('');
  }, [filters]);
  const choicesFor = (facet: CatalogFilterFacet, next: CatalogFilterState) =>
    facet.optionsFor?.(next) ?? facet.options;
  const reconcileDependentChoices = (next: CatalogFilterState): CatalogFilterState => {
    // A changed type can make an already selected equipment/category impossible.
    // Remove only those stale draft selections, retaining every compatible choice.
    const equipmentFacet = facets.find((facet) => facet.key === 'equipment');
    const permittedEquipment = new Set(equipmentFacet ? choicesFor(equipmentFacet, next).map((option) => option.value) : next.equipment);
    const withEquipment = { ...next, equipment: next.equipment.filter((value) => permittedEquipment.has(value)) };
    const categoryFacet = facets.find((facet) => facet.key === 'exerciseCategories');
    const permittedCategories = new Set(categoryFacet ? choicesFor(categoryFacet, withEquipment).map((option) => option.value) : withEquipment.exerciseCategories);
    return { ...withEquipment, exerciseCategories: withEquipment.exerciseCategories.filter((value) => permittedCategories.has(value)) };
  };
  const toggle = (key: CatalogFilterKey, value: string): void => {
    selectionHaptic();
    setDraft((current) => {
      const next = {
        ...current,
        [key]: current[key].includes(value) ? current[key].filter((item) => item !== value) : [...current[key], value],
      };
      return key === 'types' || key === 'equipment' ? reconcileDependentChoices(next) : next;
    });
  };
  const activeFacet = activeFacetKey
    ? facets.find((facet) => facet.key === activeFacetKey) ?? null
    : null;
  const visibleChoices = useMemo(() => {
    if (!activeFacet) return [];
    const normalizedQuery = searchable(deferredChoiceQuery.trim());
    return choicesFor(activeFacet, draft).filter((option) =>
      [option.label, englishOptionName(activeFacet.key, option.value)].some((name) =>
        searchable(name).includes(normalizedQuery),
      ),
    );
  }, [activeFacet, deferredChoiceQuery, draft]);
  const clearButton = count > 0 ? (
    <Button
      accessibilityLabel={t('common.clearFilters')}
      label={t('common.clear')}
      variant="outline"
      tone="destructive"
      onPress={() => setDraft(emptyCatalogFilters())}
      style={styles.headerClearAction}
    />
  ) : undefined;
  const header = (
    <ForgeSheetHeader
      title={activeFacet?.title ?? title ?? t('common.filters')}
      // Embedded (onBack): the leading Back button is the dismissal, so there is no
      // close X; Clear moves to the trailing slot. As its own sheet, keep the X.
      onClose={onBack ? undefined : onCancel}
      closeAccessibilityLabel={closeAccessibilityLabel ?? t('common.cancelExerciseFilters')}
      leading={activeFacet ? (
        <ForgeBackButton
          accessibilityLabel={t('common.backToFilters')}
          onPress={() => { setChoiceQuery(''); setActiveFacetKey(null); }}
        />
      ) : onBack ? (
        <ForgeBackButton accessibilityLabel={t('common.backToExercises')} onPress={onBack} />
      ) : clearButton}
      trailing={onBack && !activeFacet ? clearButton : undefined}
    />
  );
  return (
    <View testID="catalog-filter-content" style={[
      fill ? styles.sheetFill : activeFacet ? styles.sheetTall : styles.sheetCompact,
      // Size an open facet to its rows and only cap when they overflow (ADR
      // 0005), so a short facet list hugs the header instead of filling a fixed
      // height and leaving dead space above the docked Apply action.
      !fill && activeFacet ? { maxHeight: Math.min(viewportHeight * 0.82, 640) } : undefined,
      // Size the summary to its rows; only constrain it when space runs out.
      !fill && !activeFacet ? { maxHeight: Math.min(viewportHeight * 0.82, 640) } : undefined,
    ]}>
      {headerWithDragHandle ? (
        <>
          <ForgeBottomSheetHandle />
          {header}
        </>
      ) : header}
      {activeFacet ? (
        <ForgeSheetScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: floatingCtaClearance }]}
          showsVerticalScrollIndicator={false}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          directionalLockEnabled
        >
          <>
            <ForgeSearchField
              value={choiceQuery}
              onChangeText={setChoiceQuery}
              accessibilityLabel={t('common.searchNamedFilters', { name: activeFacet.title })}
              placeholder={t(searchKeys[activeFacet.key])}
              autoFocus
            />
            <View style={styles.choiceCard} accessibilityLabel={t('common.namedFilterChoices', { name: activeFacet.title })}>
            {visibleChoices.map((option, index, options) => {
              const selected = draft[activeFacet.key].includes(option.value);
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="checkbox"
                  accessibilityLabel={t('common.filterOption', { name: activeFacet.title, option: option.label })}
                  accessibilityState={{ checked: selected }}
                  unstable_pressDelay={80}
                  onPress={() => toggle(activeFacet.key, option.value)}
                  style={({ pressed }) => [styles.choice, pressed && pressedFeedback]}
                >
                  {/* An inset, self-rounded highlight so a selected row looks the
                      same wherever it sits — the full-bleed fill otherwise clipped
                      to the card's rounded corners only on the first/last rows. */}
                  {selected ? <View pointerEvents="none" style={[styles.choiceSelected, { backgroundColor: theme.successSurface }]} /> : null}
                  <Text style={styles.choiceText}>{option.label}</Text>
                  {selected ? <Icon name="check" size={scaleUI(20)} color={theme.selectionIndicator} weight="bold" /> : null}
                  {index < options.length - 1 && !selected ? <View style={[styles.separator, { backgroundColor: theme.divider }]} /> : null}
                </Pressable>
              );
            })}
            {!visibleChoices.length ? (
              <Text style={styles.emptyChoices}>{t(noMatchingKeys[activeFacet.key])}</Text>
            ) : null}
          </View>
          </>
        </ForgeSheetScrollView>
      ) : (
        <ForgeSheetScrollView
          testID="catalog-filter-summary-scroll"
          style={fill ? styles.summaryFill : styles.summaryScroll}
          contentContainerStyle={[styles.rootSummary, { paddingBottom: floatingCtaClearance }]}
          showsVerticalScrollIndicator={false}
          directionalLockEnabled
        >
          <FilterFacetSummary
            filters={draft}
            facets={facets}
            onOpen={(key) => { selectionHaptic(); setChoiceQuery(''); setActiveFacetKey(key); }}
          />
        </ForgeSheetScrollView>
      )}
      <ForgeFloatingCta
        label={count ? t('common.applyCount', { count }) : t('common.apply')}
        accessibilityLabel={count ? t('common.applyCount', { count }) : t('common.applyFilters')}
        disabled={!hasDraftChanges}
        tone="success"
        onPress={() => onApply(draft)}
      />
    </View>
  );
}

function FilterFacetSummary({
  filters,
  facets,
  onOpen,
}: {
  filters: CatalogFilterState;
  facets: CatalogFilterFacet[];
  onOpen: (key: CatalogFilterKey) => void;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  return (
    <View style={styles.facetCard}>
        {facets.map((facet, index) => {
          const selected = filters[facet.key];
          const summary = selected.length
            ? selected.length === 1
              ? facet.options.find((option) => option.value === selected[0])?.label ?? t('common.selectedCount', { count: 1 })
              : t('common.selectedCount', { count: selected.length })
            : t('common.any');
          return (
            <Pressable
              key={facet.key}
              accessibilityRole="button"
              accessibilityLabel={t('common.editFilter', { name: facet.title, summary })}
              onPress={() => onOpen(facet.key)}
              style={({ pressed }) => [styles.facetRow, pressed && pressedFeedback]}
            >
              <View style={[styles.facetIcon, { backgroundColor: theme.surfaceMuted }]}>
                <Icon name={facet.icon} size={scaleUI(19)} color={theme.textPrimary} />
              </View>
              <View style={styles.facetCopy}>
                <Text style={styles.facetTitle}>{facet.title}</Text>
                <Text style={styles.facetSummary}>{summary}</Text>
              </View>
              <Icon name="chevron-forward" size={scaleUI(19)} color={theme.textSecondary} />
              {index < facets.length - 1 ? <View style={[styles.separator, styles.facetSeparator, { backgroundColor: theme.divider }]} /> : null}
            </Pressable>
          );
        })}
    </View>
  );
}

export function ForgeCatalogFilterTokens({
  filters,
  facets,
  onRemove,
  onClear,
}: {
  filters: CatalogFilterState;
  facets: CatalogFilterFacet[];
  onRemove: (key: CatalogFilterKey, value: string) => void;
  onClear: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const tokens = useMemo(
    () => facets.flatMap((facet) => filters[facet.key].flatMap((value) => {
      const label = facet.options.find((option) => option.value === value)?.label;
      return label ? [{ key: facet.key, value, label, readOnly: facet.readOnly === true }] : [];
    })),
    [facets, filters],
  );
  if (!tokens.length) return null;
  return (
    <View style={styles.tokenBar}>
      <ScrollView
        horizontal
        style={styles.tokenScroll}
        accessibilityRole="toolbar"
        accessibilityLabel={t('common.appliedExerciseFilters')}
        contentContainerStyle={styles.tokens}
        showsHorizontalScrollIndicator={false}
      >
        {tokens.map((token) => token.readOnly ? (
          <View key={`${token.key}-${token.value}`} accessibilityLabel={t('common.fixedFilter', { name: token.label })} style={styles.lockedToken}>
            <Text style={styles.lockedTokenText}>{token.label}</Text>
          </View>
        ) : (
          <Button
            key={`${token.key}-${token.value}`}
            accessibilityLabel={t('common.removeFilter', { name: token.label })}
            label={token.label}
            icon="close"
            iconSize={scaleUI(14)}
            variant="ghost"
            onPress={() => onRemove(token.key, token.value)}
            style={styles.token}
          />
        ))}
      </ScrollView>
      <Button
        accessibilityLabel={t('common.clearAllFilters')}
        label={t('common.clearAll')}
        variant="secondary"
        onPress={onClear}
        style={styles.clearAll}
      />
    </View>
  );
}

const createStyles = (theme: ReturnType<typeof useForgeTheme>) => StyleSheet.create({
  sheetTall: { alignSelf: 'stretch' },
  // The root has a little presentation room; only an open choice list owns a
  // tall capped scroll region.
  sheetCompact: { alignSelf: 'stretch', flexShrink: 1 },
  // This is intentionally a separate style, rather than an override of `sheet`.
  // React Native retains percentage dimensions in some native style merges.
  sheetFill: { flex: 1, alignSelf: 'stretch' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { paddingHorizontal: scaleUI(20), paddingTop: scaleUI(8), gap: scaleUI(10) },
  summaryScroll: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
  summaryFill: { flex: 1, minHeight: 0 },
  // A root summary is normally compact, but remains a real bounded scroll
  // container when text scaling or future facets exceed that compact sheet.
  rootSummary: { paddingHorizontal: scaleUI(20), paddingTop: scaleUI(8) },
  facetCard: { overflow: 'hidden', borderRadius: scaleUI(20), backgroundColor: theme.surface },
  facetRow: { minHeight: Math.max(44, scaleUI(68)), paddingVertical: scaleUI(8), paddingHorizontal: scaleUI(14), flexDirection: 'row', alignItems: 'center', gap: scaleUI(12) },
  facetIcon: { width: scaleUI(38), height: scaleUI(38), borderRadius: scaleUI(12), alignItems: 'center', justifyContent: 'center' },
  facetCopy: { flex: 1, minWidth: 0 },
  facetTitle: { ...typeScale.cardTitle, color: theme.textPrimary },
  facetSummary: { ...typeScale.supporting, color: theme.textSecondary, marginTop: 1 },
  choiceCard: { overflow: 'hidden', borderRadius: scaleUI(20), backgroundColor: theme.surface },
  choice: { minHeight: Math.max(44, scaleUI(56)), paddingVertical: scaleUI(8), paddingHorizontal: scaleUI(16), flexDirection: 'row', alignItems: 'center', gap: scaleUI(12) },
  // Inset highlight for a selected row: uniform rounded rectangle, position-independent.
  choiceSelected: { position: 'absolute', top: scaleUI(4), bottom: scaleUI(4), left: scaleUI(8), right: scaleUI(8), borderRadius: scaleUI(14) },
  choiceText: { flex: 1, ...typeScale.cardTitle, color: theme.textPrimary },
  separator: { position: 'absolute', right: scaleUI(16), bottom: 0, left: scaleUI(16), height: StyleSheet.hairlineWidth, pointerEvents: 'none' },
  facetSeparator: { left: scaleUI(64) },
  emptyChoices: { padding: scaleUI(20), ...typeScale.supporting, color: theme.textSecondary },
  headerClearAction: { minHeight: scaleUI(38), paddingHorizontal: scaleUI(12), borderRadius: scaleUI(14) },
  tokenBar: { flexDirection: 'row', alignItems: 'center', gap: scaleUI(8) },
  tokenScroll: { flex: 1 },
  tokens: { gap: scaleUI(8), alignItems: 'center', paddingVertical: scaleUI(2) },
  token: { borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surfaceMuted },
  lockedToken: { minHeight: 44, justifyContent: 'center', paddingHorizontal: scaleUI(14), borderWidth: 1, borderColor: theme.border, borderRadius: scaleUI(18), backgroundColor: theme.surfaceMuted },
  lockedTokenText: { ...typeScale.label, color: theme.slate },
  clearAll: { flexShrink: 0, minHeight: scaleUI(40), paddingHorizontal: scaleUI(12), borderRadius: scaleUI(20) },
});
