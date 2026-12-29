import { ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import { CompletionCheck } from '../activeWorkout/CompletionCheck';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  ForgeBottomSheet,
  ForgeBottomSheetHandle,
  ForgeSheetHeader,
  ForgeText as Text,
  pressedFeedback,
  selectionHaptic,
} from '../../components/ui';
import { taxonomyText } from '../../i18n/taxonomy';
import { useT } from '../../state/LanguageContext';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { ForgeCard } from '../../components/ui/ForgeCard';
import {
  resolveForgeControlFill,
  useForgeControlSurface,
} from '../../components/ui/ForgeControlSurface';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { typeScale } from '../../theme/tokens';
import { ForgeSegmentedSwitch, Icon } from '../../components/ui';
import { MUSCLES_BY_GROUP, muscleGroupText, muscleText } from '../../domain/dashboard/widgetMetrics';
import { TREND_DAY_OPTIONS } from '../../domain/trends';
import { MUSCLE_GROUP_COLORS } from './DashboardWidgetTiles';
import type { DailyMeasurementDefinition, ForgeTheme, WorkoutTypePreference } from '../../types';
import {
  dashboardTileTitle,
  tileSettings,
  type DashboardTileConfig,
  type DashboardTileKind,
  type DashboardTileSettings,
} from '../../state/dashboardLayout';

/** A row of exclusive chips (e.g. a trend window). */
/** A window choice: the shared labelled switch, whose pill slides between options. */
function Segmented<T extends number>({
  options, value, format, onSelect, accessibilityLabel,
}: { options: T[]; value: T; format: (v: T) => string; onSelect: (v: T) => void; accessibilityLabel: string;
}) {
  return (
    <ForgeSegmentedSwitch
      showLabels
      accessibilityLabel={accessibilityLabel}
      options={options.map((option) => ({ value: option, label: format(option) }))}
      value={value}
      onChange={onSelect}
    />
  );
}

function Stepper({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (v: number) => void; label: string;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const controlFill = resolveForgeControlFill(theme, useForgeControlSurface());
  const step = (delta: number) => {
    const next = Math.min(max, Math.max(min, value + delta));
    if (next !== value) { selectionHaptic(); onChange(next); }
  };
  return (
    <View style={styles.stepperRow}>
      <Text style={styles.stepperLabel}>{label}</Text>
      <View style={[styles.stepper, { backgroundColor: controlFill }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('dashboard.decrease', { label })} accessibilityState={{ disabled: value <= min }} disabled={value <= min} onPress={() => step(-1)} style={({ pressed }) => [styles.stepBtn, pressed && pressedFeedback]}>
          <Text style={[styles.stepGlyph, { color: value <= min ? theme.textDisabled : theme.ink }]}>−</Text>
        </Pressable>
        <Text style={styles.stepValue}>{value === 0 ? '—' : value}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('dashboard.increase', { label })} accessibilityState={{ disabled: value >= max }} disabled={value >= max} onPress={() => step(1)} style={({ pressed }) => [styles.stepBtn, pressed && pressedFeedback]}>
          <Text style={[styles.stepGlyph, { color: value >= max ? theme.textDisabled : theme.ink }]}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

const WINDOW_DAYS: Partial<Record<DashboardTileKind, number[]>> = {
  'rest-stats': [...TREND_DAY_OPTIONS],
  'muscle-heatmap': [...TREND_DAY_OPTIONS],
  measurement: [...TREND_DAY_OPTIONS],
  measurements: [...TREND_DAY_OPTIONS],
};

const WINDOW_WEEKS: Partial<Record<DashboardTileKind, number[]>> = {
  volume: [8, 12, 26],
  'muscle-balance': [4, 8, 12],
  consistency: [8, 16, 26],
};

/** A titled card that groups one setting, giving the sheet clear structure. */
function GroupCard({ title, hint, accent, trailing, children }: { title: string; hint?: string; accent?: string; trailing?: React.ReactNode; children: React.ReactNode;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <ForgeCard variant="nested" size="compact" style={styles.card}>
      <View style={styles.cardHead}>
        {accent ? <View style={[styles.cardDot, { backgroundColor: accent }]} /> : null}
        <Text style={styles.cardTitle}>{title}</Text>
        {trailing ? <View style={styles.cardHeadTrailing}>{trailing}</View> : null}
      </View>
      {hint ? <Text style={styles.cardHint}>{hint}</Text> : null}
      {children}
    </ForgeCard>
  );
}

/** A tappable toggle row (check for multi, dot for single) used inside a card. */
function ToggleRow({
  label, color, selected, onToggle, showDivider,
}: { label: string; color?: string; selected: boolean; onToggle: () => void; showDivider?: boolean;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      onPress={() => { selectionHaptic(); onToggle(); }}
      style={({ pressed }) => [styles.toggleRow, showDivider && styles.rowDivider, pressed && pressedFeedback]}
    >
      {color ? <View style={[styles.metricDot, { backgroundColor: color }]} /> : null}
      <Text style={[styles.metricName, selected && styles.metricNameSelected]}>{label}</Text>
      {selected ? (
        <Icon name="check" size={19} color={theme.selectionIndicator} weight="bold" />
      ) : null}
    </Pressable>
  );
}

export function DashboardTileSettingsSheet({
  config,
  workoutTypes,
  measurements,
  onChange,
  onClose,
}: {
  config: DashboardTileConfig | null;
  workoutTypes: WorkoutTypePreference[];
  measurements: DailyMeasurementDefinition[];
  onChange: (settings: DashboardTileSettings) => void;
  onClose: () => void;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const kind = config?.kind;
  const settings = config ? tileSettings(config) : {};
  const patch = (next: Partial<DashboardTileSettings>) => onChange({ ...settings, ...next });

  const dayOptions = kind ? WINDOW_DAYS[kind] : undefined;
  const weekOptions = kind ? WINDOW_WEEKS[kind] : undefined;
  const selectedIds = settings.measurementIds ?? [];
  // Only show the header hairline once content has scrolled under it.
  const [elevated, setElevated] = useState(false);

  return (
    <ForgeBottomSheet
      visible={config !== null}
      onClose={onClose}
      accessibilityLabel={t('dashboard.closeSettings')}
      initialOffset={360}
      waitForContentLayoutBeforeEnter
    >
      <ForgeBottomSheetHandle />
      <ForgeSheetHeader
        title={config?.title ?? (kind ? dashboardTileTitle(t, kind) : t('common.settings'))}
        onClose={onClose}
      />
      {elevated ? <View style={styles.headerDivider} /> : null}
      {/* Direct child ScrollView (not wrapped in an extra flex View) so the sheet
          surface caps it and it hugs-then-scrolls without dead space. See ADR 0005
          and PreviousSessionsContent. */}
      <ScrollView
        style={styles.bodyScroll}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onScroll={(event) => setElevated(event.nativeEvent.contentOffset.y > 1)}
        scrollEventThrottle={16}
      >
            {kind === 'muscle-heatmap' && dayOptions ? (
              <GroupCard title={t('dashboard.display')}>
                <Text style={styles.subLabel}>{t('dashboard.trendWindow')}</Text>
                <Segmented accessibilityLabel={t('dashboard.trendWindow')} options={dayOptions} value={settings.windowDays ?? dayOptions[0]} format={(v) => t('common.dayCount', { count: v })} onSelect={(v) => patch({ windowDays: v })} />
                <Text style={styles.subLabel}>{t('dashboard.bodyModel')}</Text>
                <ForgeSegmentedSwitch
                  showLabels
                  accessibilityLabel={t('dashboard.bodyModel')}
                  options={[{ value: 'male', label: t('dashboard.male') }, { value: 'female', label: t('dashboard.female') }] as const}
                  value={settings.gender ?? 'male'}
                  onChange={(gender) => patch({ gender })}
                />
              </GroupCard>
            ) : dayOptions ? (
              <GroupCard title={t('dashboard.trendWindow')}>
                <Segmented accessibilityLabel={t('dashboard.trendWindow')} options={dayOptions} value={settings.windowDays ?? dayOptions[0]} format={(v) => t('common.dayCount', { count: v })} onSelect={(v) => patch({ windowDays: v })} />
              </GroupCard>
            ) : null}
            {weekOptions ? (
              <GroupCard title={t('dashboard.window')}>
                <Segmented accessibilityLabel={t('dashboard.window')} options={weekOptions} value={settings.windowWeeks ?? weekOptions[0]} format={(v) => t('dashboard.weeksOption', { count: v })} onSelect={(v) => patch({ windowWeeks: v })} />
              </GroupCard>
            ) : null}
            {kind === 'measurement' ? (
              <GroupCard title={t('dashboard.metric')} hint={measurements.length ? undefined : t('dashboard.addMeasurementsFirst')}>
                {measurements.map((def, i) => (
                  <ToggleRow
                    key={def.id}
                    label={def.name}
                    color={def.color || theme.slate}
                    selected={settings.measurementId === def.id}
                    onToggle={() => patch({ measurementId: def.id })}
                    showDivider={i > 0}
                  />
                ))}
              </GroupCard>
            ) : null}
            {kind === 'measurements' ? (
              <GroupCard title={t('dashboard.metricsToShow')} hint={t(measurements.length ? 'dashboard.metricsHint' : 'dashboard.addMeasurementsFirst')}>
                {measurements.map((def, i) => (
                  <ToggleRow
                    key={def.id}
                    label={def.name}
                    color={def.color || theme.slate}
                    selected={selectedIds.includes(def.id)}
                    onToggle={() => {
                      const next = selectedIds.includes(def.id)
                        ? selectedIds.filter((id) => id !== def.id)
                        : [...selectedIds, def.id];
                      patch({ measurementIds: next });
                    }}
                    showDivider={i > 0}
                  />
                ))}
              </GroupCard>
            ) : null}
            {kind === 'muscle-balance' ? (
              <>
                <Text style={styles.sectionIntro}>{t('dashboard.musclesIntro')}</Text>
                {MUSCLES_BY_GROUP.map((section) => {
                  const filter = settings.muscleFilter ?? [];
                  const groupColor = MUSCLE_GROUP_COLORS[section.group];
                  const toggle = (slug: string) => {
                    selectionHaptic();
                    patch({ muscleFilter: filter.includes(slug) ? filter.filter((s) => s !== slug) : [...filter, slug] });
                  };
                  // A group that is a single muscle (e.g. Chest) toggles as one
                  // card — no chip that just repeats the group name.
                  if (section.slugs.length === 1) {
                    const slug = section.slugs[0];
                    const selected = filter.includes(slug);
                    return (
                      <ForgeCard key={section.group} variant="nested" size="compact">
                    <Pressable
                      accessibilityRole="checkbox"
                        accessibilityState={{ checked: selected }}
                        accessibilityLabel={muscleGroupText(t, section.group)}
                        onPress={() => toggle(slug)}
                        style={({ pressed }) => [styles.card, styles.soloCard, pressed && pressedFeedback]}
                      >
                        <View style={[styles.cardDot, { backgroundColor: groupColor }]} />
                        <Text style={[styles.cardTitle, { flex: 1 }]}>{muscleGroupText(t, section.group)}</Text>
                        <CompletionCheck selected={selected} tone="interactive" />
                      </Pressable>
                  </ForgeCard>
                    );
                  }
                  const count = section.slugs.filter((slug) => filter.includes(slug)).length;
                  return (
                    <GroupCard
                      key={section.group}
                      title={muscleGroupText(t, section.group)}
                      accent={groupColor}
                      trailing={count ? (
                      <Text style={[styles.groupCount, { color: groupColor }]}>{count}</Text>
                    ) : null}
                    >
                      <View style={styles.chipWrap}>
                        {section.slugs.map((slug) => {
                          const selected = filter.includes(slug);
                          return (
                            <Pressable
                              key={slug}
                              accessibilityRole="checkbox"
                              accessibilityState={{ checked: selected }}
                              accessibilityLabel={muscleText(t, slug)}
                              onPress={() => toggle(slug)}
                              style={({ pressed }) => [
                                styles.chip,
                                selected ? { backgroundColor: groupColor, borderColor: groupColor } : { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
                                pressed && pressedFeedback,
                              ]}
                            >
                              <Text style={[styles.chipText, { color: selected ? theme.selectedText : theme.slate }]}>{muscleText(t, slug)}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </GroupCard>
                  );
                })}
              </>
            ) : null}
            {kind === 'streak' ? (
              <>
                <GroupCard title={t('dashboard.weeklyGoal')} hint={t('dashboard.weeklyGoalHint')}>
                  <Stepper label={t('dashboard.workoutsPerWeek')} value={settings.weeklyTargetDefault ?? 3} min={1} max={7} onChange={(v) => patch({ weeklyTargetDefault: v })} />
                </GroupCard>
                {workoutTypes.length ? (
                  <GroupCard title={t('dashboard.perType')}>
                    {workoutTypes.map((type, i) => (
                      <View key={type.id} style={i > 0 ? styles.rowDivider : undefined}>
                        <Stepper
                          label={taxonomyText(t, 'workoutTypes', type.name)}
                          value={settings.weeklyTargets?.[type.name] ?? 0}
                          min={0}
                          max={7}
                          onChange={(v) => {
                            const nextTargets = { ...(settings.weeklyTargets ?? {}) };
                            if (v <= 0) delete nextTargets[type.name];
                            else nextTargets[type.name] = v;
                            patch({ weeklyTargets: nextTargets });
                          }}
                        />
                      </View>
                    ))}
                  </GroupCard>
                ) : null}
              </>
            ) : null}
      </ScrollView>
    </ForgeBottomSheet>
  );
}

const createStyles = (theme: ForgeTheme) => StyleSheet.create({
  headerDivider: { height: 1, backgroundColor: theme.divider },
  bodyScroll: { flexShrink: 1 },
  body: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 40, gap: 12 },
  soloCard: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12,
      minHeight: 44, borderRadius: 999, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  chipText: { ...typeScale.caption, fontWeight: '600' },
  card: { padding: 14, gap: 10 },
  subLabel: { ...typeScale.caption, color: theme.textSecondary },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardDot: { width: 10, height: 10, borderRadius: 5 },
  cardTitle: { color: theme.ink, ...typeScale.controlLabel, flex: 1 },
  cardHeadTrailing: { flexShrink: 0 },
  groupCount: { ...typeScale.caption, fontWeight: '800', fontVariant: ['tabular-nums'] },
  cardHint: { color: theme.muted, ...typeScale.caption },
  sectionIntro: { color: theme.muted, paddingHorizontal: 2, ...typeScale.caption },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  stepperLabel: { flex: 1, color: theme.ink, ...typeScale.label },
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, overflow: 'hidden' },
  stepBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  stepGlyph: { fontFamily: typeScale.cardTitle.fontFamily, fontSize: 20, fontWeight: '700', lineHeight: 22 },
  stepValue: { minWidth: 26, textAlign: 'center', color: theme.ink, fontVariant: ['tabular-nums'], ...typeScale.controlLabel },
  metricDot: { width: 10, height: 10, borderRadius: 5 },
  metricName: { flex: 1, color: theme.ink, ...typeScale.label },
  metricNameSelected: { fontWeight: '700' },
});
