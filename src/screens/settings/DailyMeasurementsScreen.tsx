import { midSentence } from '../../i18n/translate';
import { ForgeSheetScrollView } from '../../components/ui/ForgeSheetScrollView';
import { ForgeEntityName, ForgeSegmentedSwitch } from '../../components/ui';
import { ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import {
  Button,
  AppScreen,
  ForgeConfirmationDialog,
  ForgeBottomSheet,
  useSheetDiscardGuard,
  ForgeBottomSheetHandle,
  ForgeCard,
  ForgeFloatingCta,
  ForgeSheetHeader,
  ForgeText as Text,
  ForgeTextInput as TextInput,
  HeaderAction,
  HeaderEditActions,
  Icon,
  SwipeToDeleteRow,
  errorHaptic,
  lightHaptic,
  pressedFeedback,
  selectionHaptic,
  successHaptic,
} from '../../components/ui';
import { ForgeLineChart } from '../../components/charts/ForgeLineChart';
import { upsertDailyMeasurement } from '../../domain/workouts/dailyMeasurements';
import { parseDecimalEntry } from '../../domain/exercises/tracking';
import { useT } from '../../state/LanguageContext';
import { iconName } from '../../components/ui/iconNames';
import { useSettings } from '../../state/SettingsContext';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { typeScale } from '../../theme/tokens';
import { forgeMotion, useForgeReducedMotion } from '../../theme/motion';
import { TREND_DAY_OPTIONS, trendDayLabel, trendWindow, type TrendDays } from '../../domain/trends';
import type { DailyMeasurementDefinition, DailyMeasurementEntry, IconName, RootStackParamList } from '../../types';
import { dateFormatter, formatDay, monthHeading } from '../../utils/dateFormatters';
import { formatNumber, inputText, withUnit } from '../../utils/numberFormat';
import { EmptyState, MeasurementsArt } from '../../components/EmptyState';
import { SettingsDetailHeader } from './SettingsScreenChrome';
import { settingsLayout } from './SettingsRow';
import { useForgeFloatingCtaClearance } from '../../components/ui/ForgeFloatingCta';

type Props = NativeStackScreenProps<RootStackParamList, 'DailyMeasurements'>;
type Range = TrendDays;

const metricColorChoices = [
  { name: 'Green', value: '#4D7B67' },
  { name: 'Blue', value: '#5478D8' },
  { name: 'Violet', value: '#8A64C8' },
  { name: 'Amber', value: '#C98A3D' },
] as const;
const metricIcons: readonly IconName[] = [
  'weight', 'measure', 'heart', 'hydration', 'energy', 'sleep', 'recovery', 'activity',
  'goal', 'running', 'fitness', 'time', 'temperature', 'nutrition', 'mood', 'focus',
];

function localDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function displayDate(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  return dateFormatter({ month: 'short', day: 'numeric' })
    .format(new Date(year, month - 1, day));
}

function displayHistoryDate(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  return formatDay(new Date(year, month - 1, day));
}

function historyMonthLabel(key: string): string {
  const [year, month] = key.split('-').map(Number);
  return monthHeading(new Date(year, month - 1, 1));
}

function formatValue(value: number, unit: string): string {
  const rounded = Math.round(value * 10) / 10;
  const number = formatNumber(rounded, 1);
  return unit ? withUnit(number, unit) : number;
}

/** In a third of the card the unit may go under its number rather than break inside itself. */
const unitMayWrap = (value: string) => value.replace(/\u00a0(?=\D*$)/, ' ');

export function DailyMeasurementsScreen({ navigation, route }: Props) {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const theme = useForgeTheme();
  const reducedMotion = useForgeReducedMotion();
  const styles = useThemedStyles(createStyles);
  const floatingCtaClearance = useForgeFloatingCtaClearance();
  const { preferences, updatePreferences } = useSettings();
  const t = useT();
  const [range, setRange] = useState<Range>(30);
  const [headerElevated, setHeaderElevated] = useState(false);
  const [selectedId, setSelectedId] = useState<string | undefined>(() => {
    const requested = route.params?.metricId;
    if (requested && preferences.dailyMeasurementDefinitions.some((def) => def.id === requested)) return requested;
    return preferences.dailyMeasurementDefinitions[0]?.id;
  });
  // The page itself must arrive settled. Only a deliberate metric change
  // inside Measurements should replace this content with a lateral motion.
  const [animateMetricChange, setAnimateMetricChange] = useState(false);
  const [recordSaving, setRecordSaving] = useState(false);
  const savingRef = useRef(false);
  const recordInitial = useRef('');
  const [recordError, setRecordError] = useState(false);
  const [recordOpen, setRecordOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [metricMenu, setMetricMenu] = useState<DailyMeasurementDefinition | null>(null);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [recordDateKey, setRecordDateKey] = useState<string>(() => localDateKey());
  const [metricOpen, setMetricOpen] = useState(false);
  const [recordValue, setRecordValue] = useState('');
  const [metricName, setMetricName] = useState('');
  const [metricUnit, setMetricUnit] = useState('');
  const unitInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [metricIcon, setMetricIcon] = useState<IconName>('measure');
  const [metricColor, setMetricColor] = useState<(typeof metricColorChoices)[number]['value']>(metricColorChoices[0].value);

  const selected = preferences.dailyMeasurementDefinitions.find((item) => item.id === selectedId)
    ?? preferences.dailyMeasurementDefinitions[0];

  // Centre the active metric in the horizontal picker so it never sits half-off
  // an edge — especially when arriving from a dashboard tap on a specific one.
  const pickerRef = useRef<ScrollView>(null);
  const [pickerWidth, setPickerWidth] = useState(0);
  useEffect(() => {
    const index = preferences.dailyMeasurementDefinitions.findIndex((def) => def.id === selected?.id);
    if (index < 0 || pickerWidth === 0) return;
    const STEP = 168; // tile width 158 + gap 10
    const x = Math.max(0, index * STEP + 158 / 2 - pickerWidth / 2);
    pickerRef.current?.scrollTo({ x, animated: false });
  }, [selected?.id, pickerWidth, preferences.dailyMeasurementDefinitions]);
  const displayUnit = selected?.unit ?? '';
  const { entries, chartEntries, latest } = useMemo(() => {
    if (!selected) return { entries: [], chartEntries: [], latest: undefined };
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - (range - 1));
    const all = preferences.dailyMeasurementEntries
      .filter((item) => item.definitionId === selected.id)
      .sort((a, b) => a.date.localeCompare(b.date));
    const { inWindow, series } = trendWindow(all, localDateKey(cutoff));
    // The latest value is the newest overall, so a window with no entries keeps the
    // summary and the range selector on screen.
    return { entries: inWindow, chartEntries: series, latest: all.at(-1) };
  }, [preferences.dailyMeasurementEntries, range, selected]);
  const periodStart = chartEntries[0];
  const historyEntries = useMemo(() => {
    if (!selected) return [];
    return preferences.dailyMeasurementEntries
      .filter((entry) => entry.definitionId === selected.id)
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((entry) => ({
        ...entry,
        value: entry.value,
      }));
  }, [preferences.dailyMeasurementEntries, selected]);
  const HISTORY_PREVIEW = 5;
  const historyRows = useMemo(() => {
    const shown = historyExpanded ? historyEntries : historyEntries.slice(0, HISTORY_PREVIEW);
    return shown.map((entry, index) => {
      const month = entry.date.slice(0, 7);
      return { entry, month,
        first: index === 0 || shown[index - 1].date.slice(0, 7) !== month,
        last: index === shown.length - 1 || shown[index + 1].date.slice(0, 7) !== month,
      };
    });
  }, [historyEntries, historyExpanded]);
  const trendDelta = latest && periodStart && periodStart !== latest
    ? `${latest.value >= periodStart.value ? '+' : ''}${formatValue(latest.value - periodStart.value, displayUnit)}`
    : '—';
  const summaryStats = useMemo(() => {
    // Weekly rate: least-squares slope over the selected window, scaled to /week.
    const pts = entries.map((entry) => ({
      x: Math.round(new Date(`${entry.date}T00:00:00`).getTime() / 86_400_000),
      y: entry.value,
    }));
    let weeklyRate: string | null = null;
    if (pts.length >= 2) {
      const n = pts.length;
      const sx = pts.reduce((sum, p) => sum + p.x, 0);
      const sy = pts.reduce((sum, p) => sum + p.y, 0);
      const sxy = pts.reduce((sum, p) => sum + p.x * p.y, 0);
      const sxx = pts.reduce((sum, p) => sum + p.x * p.x, 0);
      const denom = n * sxx - sx * sx;
      if (denom !== 0) {
        const perWeek = ((n * sxy - sx * sy) / denom) * 7;
        weeklyRate = t('measurements.perWeek', { value: `${perWeek >= 0 ? '+' : ''}${formatValue(perWeek, displayUnit)}` });
      }
    }
    // 7-day average across the metric's entries logged in the last 7 days.
    let weekAverage: string | null = null;
    if (selected) {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 6);
      const cutoffKey = localDateKey(cutoff);
      const recent = preferences.dailyMeasurementEntries.filter(
        (entry) => entry.definitionId === selected.id && entry.date >= cutoffKey,
      );
      if (recent.length) {
        weekAverage = formatValue(recent.reduce((sum, entry) => sum + entry.value, 0) / recent.length, displayUnit);
      }
    }
    return { weeklyRate, weekAverage };
  }, [entries, preferences.dailyMeasurementEntries, selected, displayUnit, t]);

  const openRecordFor = (dateKey: string) => {
    if (!selected) return;
    const existing = preferences.dailyMeasurementEntries.find(
      (entry) => entry.definitionId === selected.id && entry.date === dateKey,
    );
    const value = existing?.value;
    const shown = value === undefined ? '' : inputText(String(value));
    setRecordDateKey(dateKey);
    setRecordValue(shown);
    recordInitial.current = shown;
    setRecordError(false);
    setRecordOpen(true);
  };
  const openRecord = () => openRecordFor(localDateKey());
  const editRecord = (entry: DailyMeasurementEntry) => openRecordFor(entry.date);

  const deleteEntry = (id: string) => {
    errorHaptic();
    updatePreferences({
      dailyMeasurementEntries: preferences.dailyMeasurementEntries.filter((entry) => entry.id !== id),
    });
  };

  const deleteMetric = (id: string) => {
    errorHaptic();
    const remaining = preferences.dailyMeasurementDefinitions.filter((def) => def.id !== id);
    updatePreferences({
      dailyMeasurementDefinitions: remaining,
      dailyMeasurementEntries: preferences.dailyMeasurementEntries.filter((entry) => entry.definitionId !== id),
    });
    setMetricMenu(null);
    if (selectedId === id) setSelectedId(remaining[0]?.id);
  };

  const saveRecord = async () => {
    if (!selected || recordSaving || savingRef.current) return;
    const value = parseDecimalEntry(recordValue);
    if (!Number.isFinite(value)) return;
    const date = recordDateKey;
    savingRef.current = true;
    setRecordSaving(true);
    const saved = await updatePreferences((current) => ({
      dailyMeasurementEntries: upsertDailyMeasurement(current.dailyMeasurementEntries, selected.id, date, value),
    }));
    savingRef.current = false;
    setRecordSaving(false);
    setRecordError(!saved);
    if (saved) {
      successHaptic();
      setRecordOpen(false);
    }
  };

  const resetMetricForm = () => {
    setMetricName('');
    setMetricUnit('');
    setMetricIcon('measure');
    setMetricColor(metricColorChoices[0].value);
  };
  // D3: both form sheets ask before closing with edits.
  const recordGuard = useSheetDiscardGuard(() => recordValue !== recordInitial.current, () => setRecordOpen(false));
  const metricGuard = useSheetDiscardGuard(
    () => Boolean(metricName.trim() || metricUnit.trim()) || metricIcon !== 'measure' || metricColor !== metricColorChoices[0].value,
    () => { resetMetricForm(); setMetricOpen(false); },
  );
  const saveMetric = () => {
    const name = metricName.trim();
    if (!name) return;
    const definition: DailyMeasurementDefinition = {
      id: `metric-${Date.now()}`,
      name,
      unit: metricUnit.trim(),
      icon: metricIcon,
      color: metricColor,
    };
    updatePreferences({
      dailyMeasurementDefinitions: [...preferences.dailyMeasurementDefinitions, definition],
    });
    successHaptic();
    setAnimateMetricChange(true);
    setSelectedId(definition.id);
    resetMetricForm();
    setMetricOpen(false);
  };

  return (
    <AppScreen edges={['top']} backgroundColor={theme.background}>
      <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <SettingsDetailHeader
        title={t('measurements.title')}
        navigation={navigation}
        elevated={headerElevated}
        rightAction={
          preferences.dailyMeasurementDefinitions.length ? (
            <HeaderEditActions
              editing={editing}
              onToggleEdit={() => { lightHaptic(); setEditing(!editing); }}
              onAdd={selected ? openRecord : () => setMetricOpen(true)}
              editLabel={t('measurements.edit')}
              doneLabel={t('measurements.doneEditing')}
              addLabel={selected ? t('measurements.record') : t('measurements.addMeasure')}
            />
          ) : (
            <HeaderAction
              accessibilityLabel={t('measurements.addMeasure')}
              icon="add"
              iconSize={22}
              iconOnly
              variant="ghost"
              onPress={() => setMetricOpen(true)}
            />
          )
        }
      />
      <FlatList
        testID="measurement-history-list"
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: styles.content.paddingBottom + bottomInset }]}
        data={historyRows}
        keyExtractor={({ entry }) => entry.id}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        showsVerticalScrollIndicator={false}
        directionalLockEnabled
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        onScroll={(event) => setHeaderElevated(event.nativeEvent.contentOffset.y > 1)}
        scrollEventThrottle={16}
        ListHeaderComponent={<View style={styles.listHeader}>
        {preferences.dailyMeasurementDefinitions.length ? (
          <View style={styles.metricPickerSection}>
            <View style={styles.metricPickerHeading}>
              <Text style={styles.historyTitle}>{t('measurements.measures')}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('measurements.addMeasure')}
                onPress={() => setMetricOpen(true)}
                style={({ pressed }) => [styles.addMetricInline, pressed && pressedFeedback]}
              >
                <Icon name="add" size={16} color={theme.textPrimary} />
                <Text style={styles.addMetricInlineText}>{t('common.add')}</Text>
              </Pressable>
            </View>
            <ScrollView
              ref={pickerRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.metricPickerContent}
              onLayout={(e) => setPickerWidth(e.nativeEvent.layout.width)}
              accessibilityRole="radiogroup"
              accessibilityLabel={t('measurements.measure')}
            >
              {preferences.dailyMeasurementDefinitions.map((definition) => (
                <Pressable
                  key={definition.id}
                  accessibilityRole="radio"
                  accessibilityLabel={`${definition.name}${definition.unit ? `, ${definition.unit}` : ''}`}
                  accessibilityState={{ checked: definition.id === selected?.id }}
                  aria-checked={definition.id === selected?.id}
                  onPress={() => {
                    if (definition.id === selected?.id) return;
                    selectionHaptic();
                    setAnimateMetricChange(true);
                    setSelectedId(definition.id);
                  }}
                  style={({ pressed }) => [
                    styles.metricPickerCard,
                    definition.id === selected?.id && { borderColor: definition.color, backgroundColor: `${definition.color}18` },
                    pressed && pressedFeedback,
                  ]}
                >
                  <View style={styles.metricPickerCopy}>
                    <ForgeEntityName style={styles.metricPickerName}>{definition.name}</ForgeEntityName>
                    {definition.unit ? <Text numberOfLines={1} style={styles.metricPickerUnit}>{definition.unit}</Text> : null}
                  </View>
                  {editing ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('measurements.deleteNamed', { name: definition.name })}
                      hitSlop={8}
                      onPress={() => { selectionHaptic(); setMetricMenu(definition); }}
                      style={({ pressed }) => [styles.metricPickerDelete, pressed && pressedFeedback]}
                    >
                      <Icon name="trash" size={16} color={theme.textDestructive} />
                    </Pressable>
                  ) : (
                    <View style={[styles.metricPickerIcon, { backgroundColor: `${definition.color}24` }]}>
                      <Icon name={definition.icon} size={20} color={definition.color} />
                    </View>
                  )}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : (
          <EmptyState
            testID="measurements-empty"
            illustration={<MeasurementsArt />}
            title={t('measurements.emptyTitle')}
            subtitle={t('measurements.emptySubtitle')}
            action={(
              <Button
                label={t('measurements.addMeasure')}
                icon="add"
                onPress={() => setMetricOpen(true)}
              />
            )}
          />
        )}
        {selected ? (
          <Animated.View
            key={selected.id}
            testID="measurements-active-metric"
            entering={animateMetricChange && !reducedMotion ? FadeIn.duration(forgeMotion.transition) : undefined}
            exiting={animateMetricChange && !reducedMotion ? FadeOut.duration(forgeMotion.feedback) : undefined}
            style={styles.selectedMetricContent}
          >
            {latest ? (
              <View style={styles.summaryRow}>
                <ForgeCard variant="base" style={styles.metricCard}>
                  {/* Name left, latest value top-right; the value wraps beneath the name
                      only when a long name or large text size cannot share the row. */}
                  <View style={styles.metricCardTop}>
                    <View style={styles.metricCardIdentity}>
                      <View style={[styles.metricIcon, { backgroundColor: `${selected.color}24` }]}>
                        <Icon name={selected.icon} size={22} color={selected.color} />
                      </View>
                      <ForgeEntityName style={styles.metricCardName} presentation="full">{selected.name}</ForgeEntityName>
                    </View>
                    <View style={styles.metricCardLatest}>
                      <Text style={styles.metricCardStatLabel}>{t('measurements.latest')}</Text>
                      <Text style={styles.metricCardValue}>{formatValue(latest.value, displayUnit)}</Text>
                    </View>
                  </View>
                  <View style={styles.metricCardDivider} />
                  {/* Stats sit side by side and wrap onto further rows when values or text size grow. */}
                  <View style={styles.metricStatList}>
                    {summaryStats.weekAverage ? (
                      <View style={styles.metricStat}>
                        <Text style={styles.metricStatKey}>{t('measurements.weekAverage')}</Text>
                        <Text style={styles.metricStatVal}>{unitMayWrap(summaryStats.weekAverage)}</Text>
                      </View>
                    ) : null}
                    <View style={styles.metricStat}>
                      <Text style={styles.metricStatKey}>{t('measurements.rangeChange', { days: range })}</Text>
                      <Text style={styles.metricStatVal}>{unitMayWrap(trendDelta)}</Text>
                    </View>
                    {summaryStats.weeklyRate ? (
                      <View style={styles.metricStat}>
                        <Text style={styles.metricStatKey}>{t('measurements.rate')}</Text>
                        <Text style={styles.metricStatVal}>{unitMayWrap(summaryStats.weeklyRate)}</Text>
                      </View>
                    ) : null}
                  </View>
                </ForgeCard>
                <ForgeCard variant="base" style={styles.trendCard}>
                  <View style={styles.trendHeader}>
                    <Text style={styles.chartEyebrow}>{t('measurements.trend')}</Text>
                    <ForgeSegmentedSwitch
                      showLabels
                      size="compact"
                      accessibilityLabel={t('measurements.chartRange')}
                      options={TREND_DAY_OPTIONS.map((days) => ({ value: days, label: trendDayLabel(days) }))}
                      value={range}
                      onChange={setRange}
                    />
                  </View>
                  {chartEntries.length >= 2 ? (
                    <>
                      <ForgeLineChart
                        data={chartEntries.map((entry) => ({ value: entry.value }))}
                        height={116}
                        color={selected.color}
                        showMarkers={chartEntries.length <= 12}
                        showTrendLine={chartEntries.length >= 3}
                      />
                      <View style={styles.chartFooter}>
                        <Text style={styles.chartAxis}>
                          {t('measurements.low')} <Text style={styles.chartAxisValue}>{formatValue(Math.min(...chartEntries.map((e) => e.value)), displayUnit)}</Text>
                        </Text>
                        <Text style={styles.chartAxis}>
                          {t('measurements.high')} <Text style={styles.chartAxisValue}>{formatValue(Math.max(...chartEntries.map((e) => e.value)), displayUnit)}</Text>
                        </Text>
                      </View>
                    </>
                  ) : (
                    <View style={styles.trendEmpty}>
                      <View style={[styles.trendEmptyGlyph, { backgroundColor: `${selected.color}1F` }]}>
                        <Icon name="chart-line" size={22} color={selected.color} />
                      </View>
                      <Text style={styles.trendEmptyTitle}>{t('measurements.noTrend')}</Text>
                      <Text style={styles.trendEmptyBody}>
                        {t('measurements.noTrendBody')}
                      </Text>
                    </View>
                  )}
                </ForgeCard>
              </View>
            ) : (
              <ForgeCard variant="base" style={styles.summaryCard}>
                <View style={styles.metricHeading}>
                  <View style={[styles.metricIcon, { backgroundColor: `${selected.color}24` }]}>
                    <Icon name={selected.icon} size={22} color={selected.color} />
                  </View>
                  <View style={styles.metricHeadingCopy}>
                    <Text style={styles.metricTitle}>{selected.name}</Text>
                    <Text style={styles.metricSubtitle}>{t('measurements.emptyTitle')}</Text>
                  </View>
                </View>
                <Button
                  label={t('measurements.recordValue')}
                  accessibilityLabel={t('measurements.recordNamed', { name: midSentence(selected.name) })}
                  icon="add"
                  variant="outline"
                  onPress={openRecord}
                  style={styles.recordEmpty}
                />
              </ForgeCard>
            )}
          </Animated.View>
        ) : null}
        {historyRows.length ? (
          <View style={styles.historyHeaderRow}>
            <Text style={styles.historyTitle}>{t('common.history')}</Text>
            {editing ? <Text style={styles.historyHint}>{t('measurements.tapHint')}</Text> : null}
          </View>
        ) : null}
        </View>}
        renderItem={({ item }) => <MeasurementRecordRow
          row={item} editing={editing} unit={displayUnit} onDelete={deleteEntry} onEdit={editRecord}
        />}
        ListFooterComponent={
        historyEntries.length > HISTORY_PREVIEW ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={historyExpanded ? t('measurements.showFewerRecords') : t('measurements.showAllRecords', { count: historyEntries.length })}
            onPress={() => { selectionHaptic(); setHistoryExpanded((current) => !current); }}
            style={({ pressed }) => [styles.showMore, pressed && pressedFeedback]}
          >
            <Text style={styles.showMoreText}>
              {historyExpanded ? t('measurements.showLess') : t('measurements.showMore', { count: historyEntries.length - HISTORY_PREVIEW })}
            </Text>
            <View style={{ transform: [{ rotate: historyExpanded ? '180deg' : '0deg' }] }}>
              <Icon name="chevron-down" size={16} color={theme.textSecondary} />
            </View>
          </Pressable>
        ) : null
        }
      />
      <ForgeConfirmationDialog
        visible={metricMenu !== null}
        title={t('measurements.deleteTitle')}
        message={`${metricMenu?.name ?? t('measurements.measure')}\n\n${t('measurements.deleteMessage', { count: metricMenu ? preferences.dailyMeasurementEntries.filter((e) => e.definitionId === metricMenu.id).length : 0 })}`}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('measurements.deleteConfirm')}
        confirmTone="destructive"
        onCancel={() => setMetricMenu(null)}
        onConfirm={() => { if (metricMenu) deleteMetric(metricMenu.id); }}
      />
      <ForgeBottomSheet
        visible={recordOpen}
        onClose={() => { if (!recordSaving) setRecordOpen(false); }}
        onBeforeClose={() => !recordSaving && recordGuard.onBeforeClose()}
        onBackRequest={recordGuard.onBackRequest}
        overlay={recordGuard.overlay}
        accessibilityLabel={t('measurements.closeRecord')}
        keyboardAvoiding
      >
        {(close) => (
          <View style={styles.recordSheet}>
            <ForgeBottomSheetHandle />
            <ForgeSheetHeader title={t('measurements.recordValue')} onClose={recordSaving ? undefined : close} closePosition="left" />
            <ForgeSheetScrollView contentContainerStyle={{ paddingBottom: floatingCtaClearance }} keyboardShouldPersistTaps="handled">
              <ForgeEntityName style={[typeScale.sectionTitle, { color: theme.textPrimary, marginHorizontal: 20, textAlign: 'center' }]}>{selected?.name}</ForgeEntityName>
              <Text style={styles.recordDate}>
                {recordDateKey === localDateKey() ? t('measurements.todayDate', { date: displayDate(recordDateKey) }) : displayDate(recordDateKey)}
              </Text>
              <ForgeCard variant="nested" style={styles.valueField}>
                <TextInput
                  autoFocus
                  accessibilityLabel={selected ? t('measurements.valueOf', { name: selected.name }) : t('measurements.value')}
                  value={inputText(recordValue)}
                  onChangeText={setRecordValue}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={theme.textDisabled}
                  style={styles.valueInput}
                />
                {displayUnit ? <Text style={styles.valueUnit}>{displayUnit}</Text> : null}
              </ForgeCard>
              {recordError ? (
                <View accessibilityRole="alert" accessibilityLiveRegion="polite">
                  <ForgeCard variant="nested" style={styles.recordError} testID="measurement-save-error">
                    <Icon name="alert-triangle" size={22} color={theme.textDestructive} />
                    <View style={styles.recordErrorCopy}>
                      <Text style={styles.recordErrorTitle}>{t('measurements.notSaved')}</Text>
                      <Text style={styles.recordErrorBody}>{t('measurements.notSavedBody')}</Text>
                    </View>
                  </ForgeCard>
                </View>
              ) : null}
            </ForgeSheetScrollView>
            <ForgeFloatingCta
              label={recordSaving ? t('measurements.saving') : t('measurements.save')}
              accessibilityLabel={t('measurements.save')}
              disabled={recordSaving || !Number.isFinite(parseDecimalEntry(recordValue))}
              tone="success"
              onPress={saveRecord}
            />
          </View>
        )}
      </ForgeBottomSheet>
      <ForgeBottomSheet
        visible={metricOpen}
        onClose={() => setMetricOpen(false)}
        onBeforeClose={metricGuard.onBeforeClose}
        onBackRequest={metricGuard.onBackRequest}
        overlay={metricGuard.overlay}
        accessibilityLabel={t('measurements.closeAddMeasure')}
        keyboardAvoiding
      >
        {(close) => (
          <View style={styles.metricSheet}>
            <ForgeBottomSheetHandle />
            <ForgeSheetHeader title={t('measurements.addMeasure')} onClose={close} closePosition="left" />
            <ScrollView
              style={styles.metricFormScroll}
              contentContainerStyle={[styles.metricForm, { paddingBottom: floatingCtaClearance }]}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.fieldLabel}>{t('common.name')}</Text>
              <ForgeCard variant="nested" style={styles.fieldCard}>
                <TextInput
                  autoFocus
                  accessibilityLabel={t('measurements.measureName')}
                  value={metricName}
                  onChangeText={setMetricName}
                  returnKeyType="next"
                  onSubmitEditing={() => unitInputRef.current?.focus()}
                  placeholder={t('measurements.namePlaceholder')}
                  placeholderTextColor={theme.textDisabled}
                  style={styles.fieldInput}
                />
              </ForgeCard>
              <Text style={styles.fieldLabel}>{t('measurements.unit')}</Text>
              <ForgeCard variant="nested" style={styles.fieldCard}>
                <TextInput
                  ref={unitInputRef}
                  accessibilityLabel={t('measurements.measureUnit')}
                  value={metricUnit}
                  onChangeText={setMetricUnit}
                  placeholder={t('measurements.unitPlaceholder')}
                  placeholderTextColor={theme.textDisabled}
                  style={styles.fieldInput}
                />
              </ForgeCard>
              <Text style={styles.fieldLabel}>{t('common.icon')}</Text>
              <View style={styles.iconChoices} accessibilityRole="radiogroup" accessibilityLabel={t('measurements.measureIcon')}>
                {metricIcons.map((icon) => (
                  <Pressable
                    key={icon}
                    accessibilityRole="radio"
                    accessibilityLabel={t('common.useIcon', { icon: iconName(t, icon) })}
                    accessibilityState={{ checked: metricIcon === icon }}
                    onPress={() => { selectionHaptic(); setMetricIcon(icon); }}
                    style={({ pressed }) => [
                      styles.iconChoice,
                      metricIcon === icon && { backgroundColor: theme.successSurface, borderColor: theme.success },
                      pressed && pressedFeedback,
                    ]}
                  >
                    <Icon name={icon} size={20} color={theme.textPrimary} />
                  </Pressable>
                ))}
              </View>
              <Text style={styles.fieldLabel}>{t('common.color')}</Text>
              <View style={styles.colorChoices} accessibilityRole="radiogroup" accessibilityLabel={t('measurements.measureColor')}>
                {metricColorChoices.map((choice) => (
                  <Pressable
                    key={choice.value}
                    accessibilityRole="radio"
                    accessibilityLabel={t('common.useColor', { color: t(`common.color${choice.name}`) })}
                    accessibilityState={{ checked: metricColor === choice.value }}
                    aria-checked={metricColor === choice.value}
                    onPress={() => { selectionHaptic(); setMetricColor(choice.value); }}
                    style={({ pressed }) => [styles.colorChoice, metricColor === choice.value && { borderColor: choice.value }, pressed && pressedFeedback]}
                  >
                    <View style={[styles.colorSwatch, { backgroundColor: choice.value }]} />
                    {metricColor === choice.value ? <Icon name="check" size={15} color={theme.textPrimary} weight="bold" /> : null}
                  </Pressable>
                ))}
              </View>
            </ScrollView>
            <ForgeFloatingCta
              label={t('measurements.addMeasure')}
              accessibilityLabel={t('measurements.addMeasure')}
              disabled={!metricName.trim()}
              tone="success"
              onPress={saveMetric}
            />
          </View>
        )}
      </ForgeBottomSheet>
      </View>
    </AppScreen>
  );
}

function MeasurementRecordRow({
  row,
  editing,
  unit,
  onDelete,
  onEdit,
}: {
  row: { entry: DailyMeasurementEntry; month: string; first: boolean; last: boolean };
  editing: boolean;
  unit: string;
  onDelete: (id: string) => void;
  onEdit: (entry: DailyMeasurementEntry) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const { entry, month, first, last } = row;
  const swipeIsOpen = useRef(false);
  const onRevealChange = useCallback((revealed: boolean) => {
    swipeIsOpen.current = revealed;
  }, []);
  return (
    <View style={last && styles.historyGroupEnd}>
      {first ? <Text style={styles.historyGroupLabel}>{historyMonthLabel(month)}</Text> : null}
      <ForgeCard
        testID={`measurement-history-${entry.id}`}
        style={[
          styles.historyCard,
          styles.historyCardSegment,
          first && styles.historyCardFirst,
          last && styles.historyCardLast,
        ]}
      >
        <SwipeToDeleteRow
          enabled={editing}
          deleteAccessibilityLabel={t('measurements.deleteRecord', { date: displayHistoryDate(entry.date) })}
          onRevealChange={onRevealChange}
          onDelete={() => onDelete(entry.id)}
          showDivider={!last}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('measurements.editRecord', { date: displayHistoryDate(entry.date), value: formatValue(entry.value, unit) })}
            onPress={() => {
              if (swipeIsOpen.current) return;
              selectionHaptic();
              onEdit(entry);
            }}
            style={({ pressed }) => [styles.historyRow, pressed && pressedFeedback]}
          >
            <Text style={styles.historyDate} numberOfLines={1}>
              {displayHistoryDate(entry.date)}
            </Text>
            <Text style={styles.historyValue} numberOfLines={1}>
              {formatValue(entry.value, unit)}
            </Text>
          </Pressable>
        </SwipeToDeleteRow>
      </ForgeCard>
    </View>
  );
}

const createStyles = (theme: import('../../types').ForgeTheme) => {
  return StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flex: 1 },
  content: {
    padding: settingsLayout.screenPadding,
    paddingTop: settingsLayout.contentTop,
    paddingBottom: settingsLayout.contentBottom,
  },
  listHeader: { gap: 20, paddingBottom: 20 },
  summaryCard: { padding: 16, gap: 16 },
  metricHeading: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 12 },
  metricIcon: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  metricHeadingCopy: { flex: 1, minWidth: 0 },
  metricTitle: { ...typeScale.headerTitle, color: theme.textPrimary },
  metricSubtitle: { ...typeScale.supporting, color: theme.textSecondary, marginTop: 1 },
  chartEyebrow: { ...typeScale.label, color: theme.textSecondary },
  chartFooter: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 4, marginTop: 6 },
  chartAxis: { ...typeScale.label, color: theme.textSecondary },
  chartAxisValue: { color: theme.textPrimary, fontVariant: ['tabular-nums'] },
  trendEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 9, paddingVertical: 24 },
  trendEmptyGlyph: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  trendEmptyTitle: { ...typeScale.controlLabel, color: theme.textPrimary },
  trendEmptyBody: { ...typeScale.caption, color: theme.textSecondary, textAlign: 'center', maxWidth: 210, lineHeight: 17 },
  summaryRow: { gap: 12 },
  metricCard: { padding: 16, gap: 12 },
  metricCardTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 8 },
  // Content-sized, so the latest value drops to its own line before the name has to break.
  metricCardIdentity: { flexDirection: 'row', alignItems: 'center', gap: 12, flexGrow: 1, flexShrink: 1, minWidth: 0 },
  metricCardLatest: { alignItems: 'flex-end', flexShrink: 0, marginLeft: 'auto' },
  // Name and latest value share one row, so the name uses the header scale rather than a small card title.
  metricCardName: { ...typeScale.headerTitle, color: theme.textPrimary, flexShrink: 1, minWidth: 0 },
  metricCardValue: { ...typeScale.metricLarge, color: theme.textPrimary, fontVariant: ['tabular-nums'] },
  metricCardDivider: { height: 1, backgroundColor: theme.divider },
  metricStatList: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 12 },
  // Equal columns, their values level when one label takes two lines.
    metricStat: { flexGrow: 1, flexBasis: 0, minWidth: 80, justifyContent: 'space-between', gap: 2 },
  metricStatKey: { ...typeScale.label, color: theme.textSecondary },
  metricStatVal: { ...typeScale.controlLabel, fontWeight: '700', color: theme.textPrimary, fontVariant: ['tabular-nums'] },
  metricCardStatLabel: { ...typeScale.label, color: theme.textSecondary },
  trendCard: { padding: 16, gap: 8 },
  trendHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  showMore: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, marginTop: 2 },
  showMoreText: { ...typeScale.controlLabel, color: theme.textSecondary },
  historyHeaderRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginTop: 4 },
  historyTitle: { ...typeScale.sectionTitle, color: theme.textPrimary },
  historyHint: { ...typeScale.caption, color: theme.textSecondary },
  historyGroupEnd: { marginBottom: 20 },
  historyCardSegment: { borderRadius: 0, shadowOpacity: 0, elevation: 0 },
  historyCardFirst: { borderTopLeftRadius: theme.cardRadius, borderTopRightRadius: theme.cardRadius },
  historyCardLast: { borderBottomLeftRadius: theme.cardRadius, borderBottomRightRadius: theme.cardRadius },
  historyGroupLabel: { marginBottom: 8, ...typeScale.caption, color: theme.textSecondary, letterSpacing: 0.5, marginLeft: 4 },
  historyCard: { backgroundColor: theme.surface, borderRadius: theme.cardRadius, overflow: 'hidden' },
  historyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 56, paddingHorizontal: 16 },
  historyDate: { flexShrink: 0, ...typeScale.label, color: theme.textPrimary },
  historyValue: { flex: 1, textAlign: 'right', ...typeScale.cardTitle, color: theme.textPrimary },
  metricPickerSection: { gap: 9 },
  metricPickerHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  addMetricInline: { minHeight: 44, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 9 },
  addMetricInlineText: { ...typeScale.label, color: theme.textPrimary },
  metricPickerContent: { gap: 10, paddingRight: settingsLayout.screenPadding },
  metricPickerCard: { width: 158, flexDirection: 'row', alignItems: 'center', padding: 11, borderRadius: 16, backgroundColor: theme.surface, gap: 10 },
  metricPickerIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  metricPickerCopy: { flex: 1, minWidth: 0, gap: 1 },
  metricPickerName: { ...typeScale.label, color: theme.textPrimary },
  metricPickerUnit: { ...typeScale.caption, color: theme.textSecondary },
  metricPickerDelete: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.destructiveSurface,
  },
  selectedMetricContent: { gap: 14 },
  recordEmpty: { minHeight: 50, borderRadius: 16 },
  recordSheet: { flexShrink: 1 },
  recordError: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, marginHorizontal: 20, marginTop: 16 },
  recordErrorCopy: { flex: 1, minWidth: 0, gap: 4 },
  recordErrorTitle: { ...typeScale.controlLabel, color: theme.textDestructive },
  recordErrorBody: { ...typeScale.supporting, color: theme.textSecondary },
  metricSheet: { flexShrink: 1 },
  metricFormScroll: { flexShrink: 1 },
  metricForm: { paddingHorizontal: 20 },
  recordDate: { ...typeScale.supporting, color: theme.textSecondary, textAlign: 'center', marginBottom: 22 },
  valueField: { marginHorizontal: 20, minHeight: 72, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 10 },
  valueInput: { flex: 1, minWidth: 0, ...typeScale.metricLarge, color: theme.textPrimary, paddingVertical: 0 },
  valueUnit: { ...typeScale.cardTitle, color: theme.textSecondary },
  fieldLabel: { ...typeScale.caption, color: theme.textSecondary, marginTop: 14, marginBottom: 7 },
  fieldCard: { minHeight: 52, paddingHorizontal: 14, justifyContent: 'center' },
  fieldInput: { ...typeScale.body, color: theme.textPrimary, paddingVertical: 0 },
  iconChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  iconChoice: { width: 44, height: 44, borderRadius: 13, borderWidth: 1, borderColor: theme.border, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.surface },
  colorChoices: { flexDirection: 'row', gap: 10 },
  colorChoice: { width: 44, height: 44, borderRadius: 13, borderWidth: 1, borderColor: theme.border, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.surface },
  colorSwatch: { width: 20, height: 20, borderRadius: 10 },
});
};
