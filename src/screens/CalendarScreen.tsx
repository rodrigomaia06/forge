import { ForgePressable as Pressable, centeredPressFeedback } from '../components/ui/ForgePressable';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { runWhenIdle } from '../utils/idle';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { AppScreen, ForgeText as Text, HeaderAction, Icon, pressedFeedback, selectionHaptic } from '../components/ui';
import { useDayWorkoutOpener } from './useDayWorkoutOpener';
import { SettingsDetailHeader } from './settings/SettingsScreenChrome';
import { useWorkouts } from '../state/WorkoutContext';
import { useT } from '../state/LanguageContext';
import { useSettings } from '../state/SettingsContext';
import { forgeMotion, useForgeReducedMotion } from '../theme/motion';
import { useForgeTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../theme/useThemedStyles';
import { typeScale } from '../theme/tokens';
import { calendarDateKey, calendarNames, workoutDayTime } from '../domain/workouts/calendarDate';
import { getWorkoutTypePresentation } from '../domain/workouts/presentation';
import type { ForgeTheme, RootStackParamList, Workout } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'Calendar'>;
type CalendarView = 'month' | 'year';

// Fallback density colour when a workout has no resolvable type colour.
const HEAT_ACCENT = '#5C8B74';

function dayKeyOf(workout: Workout): string {
  return calendarDateKey(new Date(workoutDayTime(workout)));
}
function monthWeeks(year: number, month: number, weekStart: number): (Date | null)[][] {
  const firstWeekday = (new Date(year, month, 1).getDay() - weekStart + 7) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (Date | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
function weekStartDate(date: Date, weekStart: number): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = (d.getDay() - weekStart + 7) % 7;
  d.setDate(d.getDate() - diff);
  return d;
}

export function CalendarScreen({ navigation, route }: Props) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const { months: monthNames, monthsInline, monthsShort, weekdayLetters } = calendarNames(t);
  const viewLabels: Record<CalendarView, string> = { month: t('history.viewMonth'), year: t('history.viewYear') };
  const reducedMotion = useForgeReducedMotion();
  const { bottom: bottomInset } = useSafeAreaInsets();
  const { completedWorkouts } = useWorkouts();
  const { preferences } = useSettings();
  const weekStart = preferences.weekStartsOn;

  // Keep "today" (marker, month range, year list) current, refreshed each time
  // the calendar is shown — a value frozen at mount goes stale across midnight.
  const [today, setToday] = useState(() => new Date());
  useEffect(() => navigation.addListener('focus', () => setToday(new Date())), [navigation]);
  const todayKey = calendarDateKey(today);
  const [view, setView] = useState<CalendarView>('month');
  const [elevated, setElevated] = useState(false);
  // Defer the (heavy) month/year grid mount until the navigation transition has
  // settled, so opening the Calendar from a tile feels instant.
  const [ready, setReady] = useState(false);
  useEffect(() => runWhenIdle(() => setReady(true)), []);
  // Briefly highlights the month you jumped to from the year view.
  const [flashKey, setFlashKey] = useState<string | null>(null);
  useEffect(() => {
    if (!flashKey) return;
    const timer = setTimeout(() => setFlashKey(null), 1100);
    return () => clearTimeout(timer);
  }, [flashKey]);
  const scrollRef = useRef<ScrollView>(null);
  const scrolledRef = useRef(false);
  // The month the month-view should scroll to on its next layout (defaults to
  // the current month; a tap on a year cell retargets it).
  const scrollTarget = useRef<{ year: number; month: number }>({ year: today.getFullYear(), month: today.getMonth() });

  const goToMonth = (year: number, month: number) => {
    selectionHaptic();
    // Ensure the month list renders far enough back to include this target — the
    // year grid can offer months older than the default render cap.
    const back = (today.getFullYear() - year) * 12 + (today.getMonth() - month);
    if (back > monthsBack) setMonthsBack(back);
    scrollTarget.current = { year, month };
    scrolledRef.current = false;
    setFlashKey(`${year}-${month}`);
    setView('month');
  };
  const colorForDay = (key: string): string | undefined => {
    const workout = byDay.get(key)?.[0];
    return workout ? getWorkoutTypePresentation(workout.type, preferences.workoutTypes, theme, 0.16).color : undefined;
  };

  const byDay = useMemo(() => {
    const map = new Map<string, Workout[]>();
    for (const workout of completedWorkouts) {
      const key = dayKeyOf(workout);
      const list = map.get(key);
      if (list) list.push(workout);
      else map.set(key, [workout]);
    }
    for (const list of map.values()) list.sort((a, b) => workoutDayTime(b) - workoutDayTime(a));
    return map;
  }, [completedWorkouts]);

  const earliest = useMemo(() => {
    let min = Infinity;
    for (const w of completedWorkouts) min = Math.min(min, workoutDayTime(w));
    return Number.isFinite(min) ? new Date(min) : null;
  }, [completedWorkouts]);

  // How many months back the month list renders. Defaults to 35; a year-grid tap
  // on an older month raises it (see goToMonth) so the target is reachable.
  const [monthsBack, setMonthsBack] = useState(35);

  // Chronological month list from the first workout (capped) through next month.
  const months = useMemo(() => {
    const end = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    let start = new Date(today.getFullYear(), today.getMonth() - 11, 1);
    if (earliest) {
      const e = new Date(earliest.getFullYear(), earliest.getMonth(), 1);
      if (e < start) start = e;
    }
    const cap = new Date(today.getFullYear(), today.getMonth() - monthsBack, 1);
    if (start < cap) start = cap;
    const list: { year: number; month: number }[] = [];
    const cur = new Date(start);
    while (cur <= end) {
      list.push({ year: cur.getFullYear(), month: cur.getMonth() });
      cur.setMonth(cur.getMonth() + 1);
    }
    return list;
  }, [earliest, monthsBack, today]);

  const years = useMemo(() => {
    const startYear = earliest ? earliest.getFullYear() : today.getFullYear();
    const list: number[] = [];
    for (let y = startYear; y <= today.getFullYear(); y++) list.push(y);
    return list;
  }, [earliest, today]);

  // An empty past (or today's) day opens the historical-workout editor for that
  // date, which presents its own "Add historical workout" chooser; leaving it
  // returns here.
  const { openDayWorkouts, daySheet } = useDayWorkoutOpener(
    (workoutId, backAccessibilityLabel) => navigation.navigate('WorkoutDetails', { workoutId, backAccessibilityLabel }),
    t('history.backToCalendar'),
  );
  const openDay = (date: Date, dayWorkouts: Workout[]) => {
    selectionHaptic();
    if (dayWorkouts.length) {
      openDayWorkouts(dayWorkouts);
      return;
    }
    navigation.navigate('HistoryWorkoutEditor', { mode: 'create', selectedDate: calendarDateKey(date), returnTo: 'Calendar' });
  };


  return (
    <AppScreen edges={['top']} backgroundColor={theme.background}>
      <View style={styles.screen}>
        <SettingsDetailHeader
          title={t('history.calendar')}
          navigation={navigation}
          backAccessibilityLabel={route.params?.from === 'Dashboard' ? t('dashboard.back') : undefined}
          elevated={elevated}
          rightAction={
            <View collapsable={false}>
              <HeaderAction
                accessibilityLabel={t('history.calendarView', { view: viewLabels[view] })}
                icon="calendar"
                label={viewLabels[view]}
                haptic="none"
                onPress={() => {
                  selectionHaptic();
                  const next: CalendarView = view === 'month' ? 'year' : 'month';
                  if (next === 'month') { scrollTarget.current = { year: today.getFullYear(), month: today.getMonth() }; scrolledRef.current = false; }
                  setView(next);
                }}
              />
            </View>
          }
        />

        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: 24 + bottomInset }]}
          showsVerticalScrollIndicator={false}
          onScroll={(e) => setElevated(e.nativeEvent.contentOffset.y > 1)}
          scrollEventThrottle={16}
        >
          {!ready ? (
            <View style={styles.loading}>
              <ActivityIndicator color={theme.muted} />
            </View>
          ) : (
            <Animated.View key={view} entering={reducedMotion ? undefined : FadeIn.duration(200)}>
          {view === 'month' ? (
            months.map(({ year, month }) => {
              const isTarget = year === scrollTarget.current.year && month === scrollTarget.current.month;
              return (
                <View
                  key={`${year}-${month}`}
                  style={styles.monthSection}
                  onLayout={(e) => {
                    if (isTarget && !scrolledRef.current) {
                      scrolledRef.current = true;
                      const y = e.nativeEvent.layout.y;
                      requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: false }));
                    }
                  }}
                >
                  <View style={styles.monthTitleWrap}>
                    {flashKey === `${year}-${month}` ? <MonthFlash color={theme.selected ?? theme.successSurface} /> : null}
                    <Text style={styles.monthTitle}>{monthNames[month]} {year}</Text>
                  </View>
                  <View style={styles.monthWeekHead}>
                    {Array.from({ length: 7 }, (_, i) => <Text key={i} style={styles.monthWeekHeadText}>{weekdayLetters[(weekStart + i) % 7]}</Text>)}
                  </View>
                  {monthWeeks(year, month, weekStart).map((week, wi) => (
                    <View key={wi} style={styles.weekRow}>
                      {week.map((date, di) => {
                        if (!date) return <View key={di} style={styles.dayCell} />;
                        const key = calendarDateKey(date);
                        const dayWorkouts = byDay.get(key) ?? [];
                        const has = dayWorkouts.length > 0;
                        const isToday = key === todayKey;
                        const isFuture = key > todayKey;
                        return (
                          <Pressable
                            key={di}
                            accessibilityRole="button"
                            accessibilityLabel={has
                              ? t('history.dayWorkout', { day: date.getDate(), month: monthsInline[month], name: dayWorkouts[0].name })
                              : t(isFuture ? 'history.day' : 'history.dayAdd', { day: date.getDate(), month: monthsInline[month] })}
                            disabled={!has && isFuture}
                            onPress={() => openDay(date, dayWorkouts)}
                            style={styles.dayCell}
                            pressFeedbackStyle={styles.dayFeedback}
                          >
                            <View style={[
                              styles.dayCircle,
                              // Today reads as a filled dark chip (the shared selection tone) — a faint
                              // border was nearly invisible on the light page. When today also has a
                              // workout, keep the type segments and add a selection ring around them.
                              isToday && !has ? { backgroundColor: theme.selected } : null,
                              isToday && has ? { borderWidth: 2, borderColor: theme.calendarSelectionRing } : null,
                            ]}>
                              {has ? (
                                // One segment per workout, splitting the circle like the dashboard week
                                // widget; each segment is its workout-type colour. A single workout fills
                                // the whole circle (unchanged look); several split it evenly.
                                <View style={styles.daySegments}>
                                  {dayWorkouts.map((w, i) => (
                                    <View key={i} style={{ flex: 1, backgroundColor: getWorkoutTypePresentation(w.type, preferences.workoutTypes, theme, 1).color }} />
                                  ))}
                                </View>
                              ) : null}
                              <Text style={[styles.dayNum, has ? styles.dayNumOn : null, isToday && !has ? { color: theme.selectedText, fontWeight: '800' } : null]}>{date.getDate()}</Text>
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </View>
              );
            })
          ) : (
            [...years].reverse().map((year) => (
              <View key={year} style={styles.yearSection}>
                <Text style={styles.yearTitle}>{year}</Text>
                <View style={styles.miniGridWrap}>
                  {monthsShort.map((label, m) => (
                    <MiniMonth key={m} label={label} year={year} month={m} weekStart={weekStart} colorFor={colorForDay} onPress={goToMonth} theme={theme} styles={styles} cell={13} />
                  ))}
                </View>
              </View>
            ))
          )}
            </Animated.View>
          )}
        </ScrollView>

      </View>
      {daySheet}
    </AppScreen>
  );
}

function MonthFlash({ color }: { color: string }) {
  const opacity = useSharedValue(0.85);
  useEffect(() => {
    // Long enough to mark where you landed, short enough not to linger; it fades
    // with the shared ease-out instead of easing in.
    opacity.value = withTiming(0, { duration: 600, easing: forgeMotion.easing });
  }, [opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  // Sit just inside the section with breathing room top and bottom, not a tight
  // full-bleed rectangle hugging the title and grid.
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', top: -5, left: -12, right: -12, bottom: -5, backgroundColor: color, borderRadius: 12 }, style]}
    />
  );
}

function MiniMonth({ label, year, month, weekStart, colorFor, onPress, theme, styles, cell }: {
  label: string; year: number; month: number; weekStart: number;
  colorFor: (key: string) => string | undefined; onPress: (year: number, month: number) => void;
  theme: ForgeTheme; styles: ReturnType<typeof createStyles>; cell: number;
}) {
  const weeks = monthWeeks(year, month, weekStart);
  const gap = 2;
  return (
    <Pressable
      style={({ pressed }) => [styles.miniMonth, pressed && pressedFeedback]}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${year}`}
      onPress={() => onPress(year, month)}
    >
      <View style={styles.miniMonthHead}>
        <Text style={styles.miniMonthLabel}>{label}</Text>
        <Icon name="chevron-forward" size={13} color={theme.slate} />
      </View>
      <View style={[styles.miniGrid, { gap }]}>
        {weeks.map((week, wi) => (
          <View key={wi} style={{ gap }}>
            {week.map((date, di) => {
              const color = date ? colorFor(calendarDateKey(date)) : undefined;
              return (
                <View
                  key={di}
                  style={{
                    width: cell,
                    height: cell,
                    borderRadius: 3,
                    backgroundColor: color ?? (date ? theme.surfaceMuted : 'transparent'),
                  }}
                />
              );
            })}
          </View>
        ))}
      </View>
    </Pressable>
  );
}

const createStyles = (theme: ForgeTheme) => StyleSheet.create({
  screen: { flex: 1 },
  dropdownItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 12, height: 44, borderRadius: 12 },
  dropdownText: { ...typeScale.controlLabel, color: theme.textPrimary },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 4 },
  loading: { paddingVertical: 80, alignItems: 'center', justifyContent: 'center' },
  monthSection: { paddingBottom: 14 },
  monthTitleWrap: { alignSelf: 'flex-start', position: 'relative', marginTop: 12, marginBottom: 24 },
  monthTitle: { ...typeScale.sectionTitle, color: theme.textPrimary },
  monthWeekHead: { flexDirection: 'row', marginBottom: 4 },
  monthWeekHeadText: { flex: 1, textAlign: 'center', color: theme.muted, ...typeScale.caption },
  weekRow: { flexDirection: 'row' },
  dayCell: { flex: 1, height: 46, alignItems: 'center', justifyContent: 'center' },
  dayCircle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  dayFeedback: centeredPressFeedback(36, 18),
  dayNum: { ...typeScale.supporting, color: theme.textPrimary, fontVariant: ['tabular-nums'] },
  dayNumOn: { color: theme.selectedText, fontWeight: '700' },
  // Split-circle overlay: equal-width type-colour segments, each carrying the circle's
  // own clip (iOS doesn't reliably clip abs-positioned children to the parent radius).
  daySegments: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row', borderRadius: 18, overflow: 'hidden' },
  yearSection: { paddingTop: 14, alignItems: 'center' },
  yearTitle: { ...typeScale.sectionTitle, color: theme.textPrimary, marginBottom: 12, alignSelf: 'flex-start' },
  miniGridWrap: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 20, width: '100%' },
  miniMonth: { width: '30%', gap: 8, alignItems: 'center', borderRadius: 12, paddingVertical: 4 },
  miniMonthHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%' },
  miniMonthLabel: { ...typeScale.controlLabel, color: theme.textPrimary },
  miniGrid: { flexDirection: 'row' },
});
