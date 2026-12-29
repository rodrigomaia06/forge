import { formatDay, formattingLocale } from '../../utils/dateFormatters';
import { formatPercent } from '../../utils/numberFormat';
import { EmptyState, HistoryArt } from '../EmptyState';
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ForgeCard, ForgeText as Text, Button } from '../ui';
import { ForgeDropdown } from '../ui/ForgeDropdown';
import { ForgeLineChart } from '../charts/ForgeLineChart';
import {
  type ExerciseSession,
  type ProgressMetric,
  type ProgressPoint,
  metricLabel,
} from '../../domain/exercises/progress';
import {
  estimatedOneRepMax,
  progressChange,
  progressRecord,
} from '../../domain/exercises/progressStats';
import {
  formatProgressValue,
  progressAxisScale,
} from '../../domain/exercises/progressPresentation';
import { formatDuration } from '../../domain/exercises/tracking';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useT } from '../../state/LanguageContext';
import { scaleUI } from '../../theme/scale';
import { typeScale } from '../../theme/tokens';
import type { TrackingType, UnitsPreference } from '../../types';

const ranges = ['7', '30', '90', 'all'];
const dateLabel = (date: number) =>
  formatDay(new Date(date));
const signed = (value: number, formatted: string) =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatted}`;

export function ExerciseProgressPanel({
  points,
  sessions,
  metric,
  metrics,
  mode,
  range,
  units,
  shortDistance = false,
  hasHistory,
  onMetricChange,
  onRangeChange,
}: {
  points: ProgressPoint[];
  sessions: ExerciseSession[];
  metric: ProgressMetric;
  metrics: ProgressMetric[];
  mode: TrackingType;
  range: string;
  units: UnitsPreference;
  shortDistance?: boolean;
  hasHistory: boolean;
  onMetricChange: (metric: ProgressMetric) => void;
  onRangeChange: (range: string) => void;
}) {
  const theme = useForgeTheme();
  const t = useT();
  const rangeLabel = (value: string) =>
    value === 'all' ? t('exercises.rangeAll') : t('exercises.rangeDays', { count: Number(value) });
  const included = useMemo(() => points.filter((point) => !point.excluded), [points]);
  const [index, setIndex] = useState(included.length - 1);
  const selectedIndex = Math.max(0, Math.min(index, included.length - 1));
  const selected = included[selectedIndex];
  const excluded = points.length - included.length;
  const record = useMemo(
    () =>
      mode === 'weight-reps'
        ? estimatedOneRepMax(sessions, range === 'all' ? 'all' : Number(range))
        : progressRecord(points, metric, mode),
    [sessions, range, points, metric, mode],
  );
  const change = useMemo(() => progressChange(points), [points]);
  const [width, setWidth] = useState(0);
  const [labelWidth, setLabelWidth] = useState(0);
  const stacked =
    width > 0 && Math.max(scaleUI(150), labelWidth + scaleUI(32)) * 2 + scaleUI(12) > width;
  const format = (value: number) => formatProgressValue(metric, value, units, shortDistance);
  // The chart axis has no unit label, so it plots in the displayed unit (lb, mi, m, yd) like the point labels.
  const chartScale = progressAxisScale(metric, units, shortDistance);
  const color = { color: theme.textPrimary };
  const secondary = { color: theme.textSecondary };
  const toolbar = (
    <ForgeCard style={styles.toolbar} testID="exercise-progress-toolbar">
      <View style={styles.selectors}>
        <ForgeDropdown
          label={metricLabel(metric, mode)}
          accessibilityLabel={t('exercises.progressMetric')}
          value={metric}
          options={metrics.map((value) => ({ value, label: metricLabel(value, mode) }))}
          onChange={onMetricChange}
        />
        <ForgeDropdown
          label={rangeLabel(range)}
          accessibilityLabel={t('exercises.progressRange')}
          value={range}
          options={ranges.map((value) => ({ value, label: rangeLabel(value) }))}
          onChange={onRangeChange}
        />
      </View>
      <View style={styles.navigation}>
        <Button
          icon="chevron-back"
          accessibilityLabel={t('exercises.previousPoint')}
          variant="secondary"
          style={styles.sessionAction}
          disabled={!selected || selectedIndex === 0}
          onPress={() => setIndex(selectedIndex - 1)}
        />
        <Button
          icon="chevron-forward"
          accessibilityLabel={t('exercises.nextPoint')}
          variant="secondary"
          style={styles.sessionAction}
          disabled={!selected || selectedIndex === included.length - 1}
          onPress={() => setIndex(selectedIndex + 1)}
        />
      </View>
    </ForgeCard>
  );
  if (!included.length)
    return (
      <View style={[styles.panel, styles.emptyPanel]}>
        {hasHistory ? toolbar : null}
        <EmptyState
          testID="exercise-progress-empty"
          illustration={<HistoryArt />}
          title={hasHistory ? t('exercises.noProgressPeriod') : t('exercises.noProgressYet')}
          subtitle={
            hasHistory
              ? t('exercises.noIncludedInRange')
              : t('exercises.completeSets')
          }
          style={styles.emptyState}
        />
      </View>
    );
  return (
    <View style={styles.panel}>
      {toolbar}
      <ForgeCard style={styles.chartCard} testID="exercise-progress-card">
        {selected ? (
          <>
            <View
              testID="exercise-progress-selection"
              accessibilityLiveRegion="polite"
              style={styles.readout}
            >
              <Text style={[typeScale.metricLarge, color]}>{format(selected.value)}</Text>
              <Text style={[typeScale.supporting, secondary]}>
                {new Date(selected.date).toLocaleString(formattingLocale(), {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>
            </View>
            <ForgeLineChart
              selectionPlacement="none"
              showAxes
              height={250}
              selectedIndex={selectedIndex}
              onSelectionChange={setIndex}
              formatValue={(value) => format(value / chartScale)}
              formatTick={/duration|pace/.test(metric) ? (value) => formatDuration(Math.round(value)) : undefined}
              data={included.map((point) => ({
                value: point.value * chartScale,
                date: point.date,
                trend: point.trend === undefined ? undefined : point.trend * chartScale,
                label: new Date(point.date).toLocaleDateString(formattingLocale(), {
                  month: 'short',
                  day: 'numeric',
                }),
              }))}
            />
          </>
        ) : (
          <Text style={[typeScale.supporting, secondary]}>
            {hasHistory
              ? t('exercises.noIncludedInRange')
              : t('exercises.completeSets')}
          </Text>
        )}
        {excluded ? (
          <Text style={[typeScale.supporting, secondary]}>{t('exercises.excluded', { count: excluded })}</Text>
        ) : null}
      </ForgeCard>
      <View
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={[styles.statistics, stacked && styles.stacked]}
      >
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
          style={styles.probe}
        >
          <Text
            style={typeScale.body}
            onLayout={(event) => setLabelWidth(event.nativeEvent.layout.width)}
          >
            {t('exercises.estimatedOneRepMax')}
          </Text>
        </View>
        <ForgeCard
          testID="exercise-progress-record"
          style={[styles.statCard, stacked && styles.stackedCard]}
        >
          <Text style={[typeScale.body, secondary]}>
            {mode === 'weight-reps' ? t('exercises.estimatedOneRepMax') : t('exercises.periodRecord')}
          </Text>
          <Text style={[typeScale.metricMedium, color]}>
            {record
              ? formatProgressValue(
                  mode === 'weight-reps' ? 'load' : metric,
                  record.value,
                  units,
                  shortDistance,
                )
              : '—'}
          </Text>
          <Text style={[typeScale.label, secondary]}>
            {record
              ? dateLabel(record.date)
              : mode === 'weight-reps'
                ? t('exercises.noEligibleSets')
                : t('exercises.noIncludedSessions')}
          </Text>
        </ForgeCard>
        <ForgeCard
          testID="exercise-progress-change"
          style={[styles.statCard, stacked && styles.stackedCard]}
        >
          <Text style={[typeScale.body, secondary]}>{t('exercises.metricChange')}</Text>
          <Text style={[typeScale.metricMedium, color]}>
            {change ? signed(change.absolute, format(Math.abs(change.absolute))) : '—'}
          </Text>
          <Text style={[typeScale.label, secondary]}>
            {change
              ? change.percent === undefined
                ? t('exercises.firstToLast')
                : signed(change.percent, formatPercent(Math.abs(change.percent)))
              : t('exercises.needsSessions')}
          </Text>
        </ForgeCard>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyPanel: { flex: 1, minHeight: scaleUI(320) },
  emptyState: { flex: 1, justifyContent: 'center', paddingVertical: scaleUI(24) },
  panel: { gap: scaleUI(16) },
  toolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: scaleUI(8),
    gap: scaleUI(8),
  },
  selectors: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: scaleUI(8),
    flexShrink: 1,
  },
  navigation: { flexDirection: 'row', gap: scaleUI(4), marginLeft: 'auto' },
  sessionAction: { width: 44, minWidth: 44, paddingHorizontal: 0 },
  chartCard: { padding: scaleUI(16), gap: scaleUI(16) },
  readout: { gap: scaleUI(4) },
  statistics: { flexDirection: 'row', gap: scaleUI(12) },
  stacked: { flexDirection: 'column' },
  statCard: { flex: 1, minWidth: 0, padding: scaleUI(16), gap: scaleUI(8) },
  stackedCard: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  probe: { position: 'absolute', opacity: 0, alignItems: 'flex-start' },
});
