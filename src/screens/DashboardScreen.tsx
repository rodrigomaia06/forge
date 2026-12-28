import { moveListItem, reorderAccessibility } from '../components/ui/forgeReorder';
import { scaleUI } from '../theme/scale';
import { centeredPressFeedback, ForgePressable as Pressable } from '../components/ui/ForgePressable';
import React, { useEffect, useMemo, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { animateNextLayout } from '../theme/layoutMotion';
import { useNavigation } from '@react-navigation/native';
import DraggableFlatList from 'react-native-draggable-flatlist';

import {
  AppScreen,
  Button,
  ForgeCard,
  ForgeText as Text,
  HeaderEdge,
  Icon,
  lightHaptic,
  selectionHaptic,
} from '../components/ui';
import { useForgeReducedMotion } from '../theme/motion';
import type { Translate } from '../i18n/translate';
import { useT } from '../state/LanguageContext';
import { DashboardHeader } from '../components/DashboardHeader';
import {
  DashboardLastWorkoutTile,
  DashboardStartCard,
  DashboardTrainingTimeCard,
  DashboardWeekCard,
} from './dashboard/DashboardSummaryParts';
import {
  DashboardCalendarTile,
  DashboardConsistencyTile,
  DashboardMeasurementTile,
  DashboardMeasurementsTile,
  DashboardMuscleBalanceTile,
  DashboardMuscleHeatmapTile,
  DashboardNoteTile,
  DashboardRestStatsTile,
  DashboardStreakTile,
  DashboardVolumeChartTile,
} from './dashboard/DashboardWidgetTiles';
import { DashboardTileSettingsSheet } from './dashboard/DashboardTileSettingsSheet';
import { EmptyState, DashboardArt } from '../components/EmptyState';
import {
  consistency as consistencyMetric,
  measurementSeries,
  muscleBalance,
  muscleBalanceByMuscle,
  muscleHeatBySlug,
  restStats,
  streakStats,
  volumeSeries,
} from '../domain/dashboard/widgetMetrics';
import { useDayWorkoutOpener } from './useDayWorkoutOpener';
import { useWorkoutStarter } from './dashboard/workoutStarter';
import { TILE_DRAG_RAIL_WIDTH, TILE_PADDING, TileChromeContext } from './dashboard/tileChrome';
import {
  lastCompletedWorkout,
  msUntilNextMidnight,
  trainingTimeThisWeek,
  weekStrip,
  weekVolume,
} from './dashboard/dashboardSummary';
import { suggestNextWorkout } from '../domain/workouts/suggestNextWorkout';
import { calendarDateKey, workoutDayTime } from '../domain/workouts/calendarDate';
import type { WeekStripDay } from './dashboard/dashboardSummary';
import {
  DASHBOARD_TILE_DEFAULT_SETTINGS,
  dashboardTileTitle,
  DASHBOARD_TILE_ICON,
  newMeasurementsTileId,
  OPTIONAL_SINGLETON_KINDS,
  tileHasSettings,
  tileSettings,
  useDashboardLayout,
  type DashboardTileConfig,
  type DashboardTileKind,
  type DashboardTileSettings,
} from '../state/dashboardLayout';
import { useWorkouts } from '../state/WorkoutContext';
import { usePlans } from '../state/PlansContext';
import { upsertDailyMeasurement } from '../domain/workouts/dailyMeasurements';
import { useSettings } from '../state/SettingsContext';
import { useForgeDockScrollInset } from '../components/DockChrome';
import { useForgeTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../theme/useThemedStyles';
import { typeScale } from '../theme/tokens';
import type { ForgeTheme, IconName, RootNavigationProp } from '../types';

const TILE_TEST_ID: Record<DashboardTileKind, string> = {
  start: 'dashboard-start-card',
  week: 'dashboard-week-card',
  'training-time': 'dashboard-training-time',
  'last-workout': 'dashboard-last-workout',
  volume: 'dashboard-volume',
  'rest-stats': 'dashboard-rest-stats',
  'muscle-balance': 'dashboard-muscle-balance',
  consistency: 'dashboard-consistency',
  streak: 'dashboard-streak',
  'muscle-heatmap': 'dashboard-muscle-heatmap',
  measurement: 'dashboard-measurement',
  measurements: 'dashboard-measurements',
  note: 'dashboard-note',
  calendar: 'dashboard-calendar',
};

function tileTestId(config: DashboardTileConfig): string {
  if (config.kind === 'measurement') return `dashboard-measurement-${config.settings?.measurementId ?? 'x'}`;
  if (config.kind === 'measurements') return `dashboard-measurements-${config.id}`;
  return TILE_TEST_ID[config.kind];
}
function tileName(t: Translate, config: DashboardTileConfig): string {
  return config.title ?? dashboardTileTitle(t, config.kind);
}

function localDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function DashboardScreen() {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const navigation = useNavigation<RootNavigationProp>();
  const dockScrollInset = useForgeDockScrollInset();
  const { completedWorkouts } = useWorkouts();
  const { plans, standaloneRoutines } = usePlans();
  const { preferences, updatePreferences } = useSettings();
  const { layout, setLayout } = useDashboardLayout();
  const [editing, setEditing] = useState(false);
  // Height of the More tiles list, kept out of the drag range so a tile can
  // only be dropped among the other tiles.
  const [footerHeight, setFooterHeight] = useState(0);
  const [settingsTileId, setSettingsTileId] = useState<string | null>(null);
  const [headerElevated, setHeaderElevated] = useState(false);
  const reducedMotion = useForgeReducedMotion();
  // Smoothly reflow the tile list when a tile is added/removed or edit mode
  // reveals its affordances, instead of letting the remaining tiles jump.
  const reflowTiles = () => animateNextLayout(reducedMotion);

  const measurementDefById = useMemo(
    () => new Map(preferences.dailyMeasurementDefinitions.map((def) => [def.id, def])),
    [preferences.dailyMeasurementDefinitions],
  );

  // The workout-derived metric each tile needs, computed once per data change
  // (not on every render). Toggling edit mode no longer recomputes them, so the
  // charts they feed neither stutter nor rebuild.
  // Anchor the trailing-window metrics (last 7/30/90 days, etc.) to the current
  // time, refreshed each time the dashboard is shown. A value frozen at mount
  // drifts as the screen stays mounted, so the effective window keeps growing and
  // the numbers read like all-time.
  const [dashboardNow, setDashboardNow] = useState(() => new Date());
  useEffect(() => navigation.addListener('focus', () => setDashboardNow(new Date())), [navigation]);
  // Also refresh on return to the foreground and when the day changes while open.
  useEffect(() => {
    const refresh = () => setDashboardNow(new Date());
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    const timer = setTimeout(refresh, msUntilNextMidnight(dashboardNow) + 1000);
    return () => {
      subscription.remove();
      clearTimeout(timer);
    };
  }, [dashboardNow]);
  const tileData = useMemo(() => {
    const map: Record<string, unknown> = {};
    for (const tile of layout) {
      if (!tile.visible) continue;
      const s = tileSettings(tile);
      switch (tile.kind) {
        case 'volume':
          map[tile.id] = volumeSeries(completedWorkouts, s.windowWeeks ?? 12, dashboardNow, preferences.weekStartsOn);
          break;
        case 'rest-stats':
          map[tile.id] = restStats(completedWorkouts, s.windowDays ?? 30, dashboardNow);
          break;
        case 'muscle-balance': {
          const weeks = s.windowWeeks ?? 4;
          const filter = s.muscleFilter ?? [];
          map[tile.id] = filter.length
            ? muscleBalanceByMuscle(completedWorkouts, weeks * 7, dashboardNow, filter)
            : muscleBalance(completedWorkouts, weeks * 7, dashboardNow);
          break;
        }
        case 'consistency':
          map[tile.id] = consistencyMetric(completedWorkouts, s.windowWeeks ?? 16, dashboardNow, preferences.weekStartsOn);
          break;
        case 'streak':
          map[tile.id] = streakStats(completedWorkouts, s.weeklyTargetDefault ?? 3, s.weeklyTargets ?? {}, dashboardNow, preferences.weekStartsOn);
          break;
        case 'muscle-heatmap':
          map[tile.id] = muscleHeatBySlug(completedWorkouts, s.windowDays ?? 30, dashboardNow);
          break;
      }
    }
    return map;
  }, [layout, completedWorkouts, preferences, dashboardNow]);

  const logMeasurement = (definitionId: string, value: number) => {
    const date = localDateKey();
    return updatePreferences((current) => ({
      dailyMeasurementEntries: upsertDailyMeasurement(current.dailyMeasurementEntries, definitionId, date, value),
    }));
  };

  const summary = useMemo(() => {
    const now = dashboardNow;
    const { days, workoutCount } = weekStrip(completedWorkouts, now, preferences.weekStartsOn);
    const { totalSeconds, perDaySeconds } = trainingTimeThisWeek(completedWorkouts, now, preferences.weekStartsOn);
    const { thisWeekKg, lastWeekKg, deltaPct } = weekVolume(completedWorkouts, now, preferences.weekStartsOn);
    const suggestion = suggestNextWorkout({ completedWorkouts, plans, standaloneRoutines, now });
    return {
      days,
      workoutCount,
      totalSeconds,
      perDaySeconds,
      thisWeekKg,
      lastWeekKg,
      deltaPct,
      suggestion,
      lastWorkout: lastCompletedWorkout(completedWorkouts),
    };
  }, [completedWorkouts, plans, standaloneRoutines, preferences.weekStartsOn, dashboardNow, t]);
  const starter = useWorkoutStarter(summary.suggestion);

  const startSuggested = () => {
    if (summary.suggestion) starter.startRoutine(summary.suggestion.routine, summary.suggestion.plan);
    else starter.openChooser();
  };

  const { openDayWorkouts, daySheet } = useDayWorkoutOpener(
    (workoutId, backAccessibilityLabel) => navigation.navigate('WorkoutDetails', { workoutId, backAccessibilityLabel }),
    t('dashboard.back'),
  );
  const openDayWorkout = (day: WeekStripDay) => {
    const key = calendarDateKey(day.date);
    const dayWorkouts = completedWorkouts.filter(
      (workout) => calendarDateKey(workoutDayTime(workout)) === key,
    );
    openDayWorkouts(dayWorkouts);
  };

  const visibleTiles = layout.filter((tile) => tile.visible);
  const hiddenTiles = layout.filter((tile) => !tile.visible);

  const persistOrder = (nextVisible: DashboardTileConfig[]) =>
    setLayout([...nextVisible, ...layout.filter((tile) => !tile.visible)]);
  // Built-in tiles are hidden and stay listed under Hidden tiles; Measurements
  // cards can exist more than once, so hiding one removes that instance (a new
  // one is added from the same list).
  const hideTile = (id: string) => {
    selectionHaptic();
    reflowTiles();
    setLayout(layout.flatMap((tile) => {
      if (tile.id !== id) return [tile];
      return tile.kind === 'measurement' || tile.kind === 'measurements' ? [] : [{ ...tile, visible: false }];
    }));
  };
  // Upserts a tile by id: re-shows a hidden one, or appends a brand-new one
  // (e.g. a measurement tile that has no prior layout entry).
  const addTile = (config: DashboardTileConfig) => {
    selectionHaptic();
    reflowTiles();
    setLayout([
      ...layout.filter((tile) => tile.id !== config.id),
      { ...config, visible: true },
    ]);
    // A brand-new card with settings (e.g. Measurements) opens them straight
    // away so you pick its metric(s) rather than staring at an empty tile; a
    // re-shown tile keeps the settings it already had.
    const isNew = !layout.some((tile) => tile.id === config.id);
    if (isNew && tileHasSettings(config.kind)) setSettingsTileId(config.id);
  };

  const updateTileSettings = (id: string, settings: DashboardTileSettings) =>
    setLayout(layout.map((tile) => (tile.id === id ? { ...tile, settings } : tile)));

  // Tiles you can add: any hidden built-in, plus the singleton cards
  // (Measurements, Note). Individual metrics aren't listed here — you add the
  // Measurements card and choose which metrics it shows in its settings.
  const measurementsCardCount = layout.filter((tile) => tile.kind === 'measurements' && tile.visible).length;
  const canAddMeasurements = preferences.dailyMeasurementDefinitions.length > measurementsCardCount;
  const addableTiles: { key: string; label: string; icon: IconName; isNew?: boolean; onPress: () => void }[] = [
    ...hiddenTiles
      .filter((tile) => tile.kind !== 'measurement' && tile.kind !== 'measurements')
      .map((tile) => ({
        key: tile.id,
        label: tileName(t, tile),
        icon: DASHBOARD_TILE_ICON[tile.kind],
        onPress: () => addTile({ ...tile, visible: true }),
      })),
    // A Measurements card — addable more than once, capped at how many metrics
    // exist so you never stack more empty cards than you have data for.
    ...(canAddMeasurements
      ? [{
          key: 'add-measurements',
          label: dashboardTileTitle(t, 'measurements'),
          icon: DASHBOARD_TILE_ICON.measurements,
          isNew: true,
          onPress: () => addTile({ id: newMeasurementsTileId(), kind: 'measurements' as const, visible: true, settings: { ...DASHBOARD_TILE_DEFAULT_SETTINGS.measurements } }),
        }]
      : []),
    // Singleton cards (Note), each if not already placed.
    ...OPTIONAL_SINGLETON_KINDS.filter((kind) => !layout.some((tile) => tile.id === kind)).map((kind) => ({
      key: kind,
      label: dashboardTileTitle(t, kind),
      icon: DASHBOARD_TILE_ICON[kind],
      isNew: true,
      onPress: () => addTile({ id: kind, kind, visible: true, settings: { ...DASHBOARD_TILE_DEFAULT_SETTINGS[kind] } }),
    })),
  ];

  const renderTileContent = (config: DashboardTileConfig) => {
    const kind = config.kind;
    const s = tileSettings(config);
    switch (kind) {
      case 'start':
        return (
          <DashboardStartCard
            suggestion={summary.suggestion}
            workoutTypes={preferences.workoutTypes}
            onStart={startSuggested}
          />
        );
      case 'week':
        return (
          <DashboardWeekCard
            days={summary.days}
            workoutCount={summary.workoutCount}
            workoutTypes={preferences.workoutTypes}
            onSelectDay={editing ? undefined : openDayWorkout}
          />
        );
      case 'training-time':
        return (
          <DashboardTrainingTimeCard
            totalSeconds={summary.totalSeconds}
            perDaySeconds={summary.perDaySeconds}
            days={summary.days}
          />
        );
      case 'last-workout':
        return (
          <DashboardLastWorkoutTile
            lastWorkout={summary.lastWorkout}
            workoutTypes={preferences.workoutTypes}
            onOpen={(workoutId) => navigation.navigate('WorkoutDetails', { workoutId, backAccessibilityLabel: t('dashboard.back') })}
          />
        );
      case 'volume':
        return <DashboardVolumeChartTile series={tileData[config.id] as ReturnType<typeof volumeSeries>} windowWeeks={s.windowWeeks ?? 12} />;
      case 'rest-stats':
        return <DashboardRestStatsTile stats={tileData[config.id] as ReturnType<typeof restStats>} windowDays={s.windowDays ?? 30} />;
      case 'muscle-balance':
        return <DashboardMuscleBalanceTile data={tileData[config.id] as ReturnType<typeof muscleBalance>} windowWeeks={s.windowWeeks ?? 4} />;
      case 'consistency':
        return <DashboardConsistencyTile data={tileData[config.id] as ReturnType<typeof consistencyMetric>} />;
      case 'streak':
        return <DashboardStreakTile stats={tileData[config.id] as ReturnType<typeof streakStats>} />;
      case 'muscle-heatmap':
        return (
          <DashboardMuscleHeatmapTile
            heat={tileData[config.id] as ReturnType<typeof muscleHeatBySlug>}
            windowDays={s.windowDays ?? 30}
            gender={s.gender ?? 'male'}
            onOpen={editing ? undefined : () => navigation.navigate('MuscleHeatmapDetail', { from: 'Dashboard' })}
          />
        );
      case 'measurement': {
        const definition = s.measurementId ? measurementDefById.get(s.measurementId) : undefined;
        if (!definition) return <Text style={styles.tileMissing}>{t('dashboard.measurementRemoved')}</Text>;
        const windowDays = s.windowDays ?? 90;
        return (
          <DashboardMeasurementTile
            definition={definition}
            series={measurementSeries(preferences.dailyMeasurementEntries, definition.id, windowDays, new Date())}
            windowDays={windowDays}
            onLog={(value) => logMeasurement(definition.id, value)}
          />
        );
      }
      case 'calendar':
        return (
          <DashboardCalendarTile
            workouts={completedWorkouts}
            workoutTypes={preferences.workoutTypes}
            weekStart={preferences.weekStartsOn}
            now={dashboardNow}
            onOpen={editing ? undefined : () => navigation.navigate('Calendar', { from: 'Dashboard' })}
          />
        );
      case 'note':
        return (
          <DashboardNoteTile
            text={s.noteText ?? ''}
            onChange={(next) => updateTileSettings(config.id, { ...(config.settings ?? {}), noteText: next })}
          />
        );
      case 'measurements': {
        const windowDays = s.windowDays ?? 90;
        const chosen = (s.measurementIds ?? [])
          .map((id) => measurementDefById.get(id))
          .filter((def): def is NonNullable<typeof def> => Boolean(def));
        return (
          <DashboardMeasurementsTile
            definitions={chosen}
            entries={preferences.dailyMeasurementEntries}
            windowDays={windowDays}
            onOpen={editing ? undefined : (metricId) => navigation.navigate('DailyMeasurements', metricId ? { metricId } : undefined)}
          />
        );
      }
      default:
        return null;
    }
  };

  return (
    <AppScreen testID="dashboard-app-screen" backgroundColor={theme.background} edges={['top']}>
      <View testID="dashboard-shell" style={styles.appShell}>
        <View style={styles.headerWrap}>
          <DashboardHeader
            theme={theme}
            variant={theme.headerVariant}
            onStart={starter.openChooser}
            editing={editing}
            onToggleEdit={() => {
              lightHaptic();
              reflowTiles();
              setEditing((current) => !current);
            }}
          />
          {headerElevated ? <HeaderEdge /> : null}
        </View>
        <DraggableFlatList
          testID="dashboard-scroll"
          data={visibleTiles}
          keyExtractor={(tile) => tile.id}
          extraData={{ summary, editing }}
          activationDistance={editing ? 12 : 100000}
          dragEndInset={(editing && addableTiles.length ? footerHeight : 0) + dockScrollInset}
          showsVerticalScrollIndicator={false}
          // The list's wrapper must be flex-bounded (minHeight: 0) or it grows to
          // content height on web and the tiles below the fold become unreachable.
          containerStyle={styles.dashScrollContainer}
          // paddingBottom (not contentInset, which is iOS-only) keeps the last
          // tile clear of the dock on every platform, web included.
          contentContainerStyle={[styles.listContent, { paddingBottom: dockScrollInset }]}
          onScrollOffsetChange={(offset) => setHeaderElevated(offset > 1)}
          ListEmptyComponent={
            editing ? null : (
              <EmptyState
                rootTab
                testID="dashboard-empty"
                illustrationTestID="dashboard-empty-illustration"
                illustration={<DashboardArt />}
                title={t('dashboard.buildTitle')}
                subtitle={t('dashboard.buildHint')}
                action={(
                  <Button
                    label={t('dashboard.addWidgets')}
                    icon="add"
                    accessibilityLabel={t('dashboard.addWidgets')}
                    onPress={() => {
                      reflowTiles();
                      setEditing(true);
                    }}
                    haptic="light"
                  />
                )}
              />
            )
          }
          ListFooterComponent={
            editing && addableTiles.length ? (
              // Every tile not on the dashboard, in one list: tap a row to show it.
              <View
                style={styles.hiddenSection}
                testID="dashboard-hidden-tiles"
                onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height + styles.hiddenSection.marginTop + styles.hiddenSection.marginBottom)}
              >
                <Text accessibilityRole="header" style={styles.hiddenTitle}>{t('dashboard.moreTiles')}</Text>
                <ForgeCard style={styles.hiddenCard}>
                  {addableTiles.map((tile, index) => (
                    <Pressable
                      key={tile.key}
                      accessibilityRole="button"
                      accessibilityLabel={t(tile.isNew ? 'dashboard.addTile' : 'dashboard.showTile', { name: tile.label })}
                      onPress={tile.onPress}
                      style={[styles.hiddenRow, index > 0 && styles.hiddenRowDivider]}
                    >
                      <Icon name={tile.icon} size={20} color={theme.textPrimary} />
                      <Text style={styles.hiddenLabel}>{tile.label}</Text>
                      <Icon name={tile.isNew ? 'add' : 'eye'} size={20} color={theme.slate} />
                    </Pressable>
                  ))}
                </ForgeCard>
              </View>
            ) : null
          }
          onDragEnd={({ data }) => persistOrder(data)}
          renderItem={({ item, drag, isActive }) => (
            <DashboardTileFrame
              testID={tileTestId(item)}
              name={tileName(t, item)}
              editing={editing}
              isActive={isActive}
              onDrag={drag}
              reorderActions={reorderAccessibility(
                visibleTiles.findIndex(({ id }) => id === item.id),
                visibleTiles.length,
                editing && !isActive ? (direction) => {
                  const from = visibleTiles.findIndex(({ id }) => id === item.id);
                  persistOrder(moveListItem(visibleTiles, from, from + direction));
                } : undefined,
              )}
              onHide={() => hideTile(item.id)}
              onOpenSettings={tileHasSettings(item.kind) ? () => { selectionHaptic(); setSettingsTileId(item.id); } : undefined}
            >
              {renderTileContent(item)}
            </DashboardTileFrame>
          )}
        />
        {starter.sheet}
        <DashboardTileSettingsSheet
          config={settingsTileId ? (layout.find((tile) => tile.id === settingsTileId) ?? null) : null}
          workoutTypes={preferences.workoutTypes}
          measurements={preferences.dailyMeasurementDefinitions}
          onChange={(next) => settingsTileId && updateTileSettings(settingsTileId, next)}
          onClose={() => setSettingsTileId(null)}
        />
      </View>
      {daySheet}
    </AppScreen>
  );
}

function DashboardTileFrame({
  testID,
  name,
  editing,
  isActive,
  onDrag,
  reorderActions,
  onHide,
  onOpenSettings,
  children,
}: {
  testID: string;
  name: string;
  editing: boolean;
  isActive: boolean;
  onDrag: () => void;
  reorderActions: ReturnType<typeof reorderAccessibility>;
  onHide: () => void;
  onOpenSettings?: () => void;
  children: React.ReactNode;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const chrome = { editing, hasSettings: Boolean(onOpenSettings) };
  const editOnly = { opacity: editing ? 1 : 0, pointerEvents: editing ? 'auto' : 'none' } as const;
  const editA11y = {
    accessibilityElementsHidden: !editing,
    importantForAccessibility: editing ? 'auto' : 'no-hide-descendants',
  } as const;
  // The tile body (and its charts) stays mounted when edit mode toggles: the
  // reorder rail only enables, and the Hide/settings controls are siblings.
  return (
    <View style={styles.tileWrap}>
      <ForgeCard testID={testID} style={[styles.tileCard, isActive && styles.tileCardActive]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('dashboard.reorderTile', { name })}
          pressFeedbackStyle={centeredPressFeedback(scaleUI(28), scaleUI(14), scaleUI(40))}
          {...editA11y}
          {...reorderActions}
          onLongPress={editing ? onDrag : undefined}
          delayLongPress={140}
          style={[styles.dragRail, editOnly]}
        >
          <Icon name="drag" size={18} color={theme.muted} />
        </Pressable>
        <View style={[styles.tileBody, { paddingLeft: editing ? DRAG_RAIL_WIDTH : TILE_PADDING }]}>
          <TileChromeContext.Provider value={chrome}>{children}</TileChromeContext.Provider>
        </View>
        {/* Rendered only while editing; a sibling of the body, so toggling it
            never remounts the tile content. */}
        {editing ? (
          <View style={styles.tileControls}>
            {onOpenSettings ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('dashboard.tileSettings', { name })}
                onPress={onOpenSettings}
                hitSlop={8}
                style={({ pressed }) => [styles.tileControl, pressed && styles.tileControlPressed]}
              >
                <Icon name="settings" size={16} color={theme.slate} />
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('dashboard.hideTile', { name })}
              onPress={onHide}
              hitSlop={8}
              style={({ pressed }) => [styles.tileControl, pressed && styles.tileControlPressed]}
            >
              <Icon name="eye-off" size={16} color={theme.slate} />
            </Pressable>
          </View>
        ) : null}
      </ForgeCard>
    </View>
  );
}

const DRAG_RAIL_WIDTH = TILE_DRAG_RAIL_WIDTH;

const createStyles = (theme: ForgeTheme) => StyleSheet.create({
  appShell: { flex: 1, minHeight: 0 },
  headerWrap: { position: 'relative', zIndex: 2 },
  // Horizontal padding lives on the items (and the header owns its own), so the
  // header title lines up with the other tabs' titles at the screen inset.
  dashScrollContainer: { flex: 1, minHeight: 0 },
  listContent: { paddingTop: 0 },
  tileWrap: { marginBottom: 14, paddingHorizontal: 20 },
  tileCard: { position: 'relative' },
  tileCardActive: { opacity: 0.97 },
  dragRail: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: DRAG_RAIL_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  // Content is inset past the rail on the left and clear of the X on the right.
  tileBody: {
    paddingLeft: DRAG_RAIL_WIDTH,
    paddingRight: TILE_PADDING,
    paddingVertical: TILE_PADDING,
    minHeight: 44,
  },
  // Edit-mode controls in the top-right corner: settings (when the tile has
  // any) then Hide. Tile headers reserve this width via tileHeaderRightInset.
  tileControls: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    gap: 4,
    zIndex: 3,
  },
  tileControl: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.surfaceMuted,
  },
  tileControlPressed: { backgroundColor: theme.pressed },
  hiddenSection: { marginTop: 6, marginBottom: 14, paddingHorizontal: 20, gap: 10 },
  hiddenTitle: { ...typeScale.sectionTitle, color: theme.textPrimary },
  hiddenCard: { padding: 0, overflow: 'hidden' },
  hiddenRow: {
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  hiddenRowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider },
  hiddenLabel: { flex: 1, minWidth: 0, color: theme.textPrimary, ...typeScale.body },
  tileMissing: { color: theme.muted, ...typeScale.body },
});
