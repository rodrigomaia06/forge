import { inputText } from '../../utils/numberFormat';
import { searchable } from '../../utils/searchable';
import { canonicalMeasurementText, displayMeasurementText, parseDecimalEntry } from '../../domain/exercises/tracking';
import { ForgeTextInput as TextInput } from '../../components/ui/ForgeText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { startTransition } from 'react';
import {
  Linking,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  AppScreen,
  Button,
  ForgeRestDurationSheet,
  ForgeSearchField,
  ForgeSegmentedSwitch,
  ForgeSelectionSheet,
  ForgeSwitch,
  ForgeText as Text,
  Icon,
  selectionHaptic,
  formatDurationValue,
} from '../../components/ui';
import type { ForgeSegmentedOption, ForgeSingleSelectOption } from '../../components/ui';
import {
  EXERCISE_LANGUAGES,
  INTERFACE_LANGUAGES,
  LANGUAGE_NAMES,
  type ExerciseLanguagePreference,
  type InterfaceLanguagePreference,
} from '../../i18n/languages';
import { translator, type Translate } from '../../i18n/translate';
import { useT } from '../../state/LanguageContext';
import { useSettings } from '../../state/SettingsContext';
import { useRestTimer } from '../../state/RestTimerContext';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { typeScale } from '../../theme/tokens';
import type {
  AppearancePreference,
  RootStackParamList,
  SettingsPreferences,
  UnitsPreference,
  WeekStartsOn,
} from '../../types';
import { SettingsDetailHeader, SettingsSaveError } from './SettingsScreenChrome';
import { SettingsRow, SettingsSection, settingsLayout } from './SettingsRow';

type Props = NativeStackScreenProps<RootStackParamList, 'GeneralSettings'>;

const appearanceSegments = (t: Translate): readonly ForgeSegmentedOption<AppearancePreference>[] => [
  { value: 'system', label: t('settings.appearanceSystem'), icon: 'theme-system' },
  { value: 'light', label: t('settings.appearanceLight'), icon: 'theme-light' },
  { value: 'dark', label: t('settings.appearanceDark'), icon: 'theme-dark' },
];
const reminderOptions = (t: Translate): readonly ForgeSingleSelectOption<number>[] => [
  { value: 900, label: t('common.minuteCount', { count: 15 }) },
  { value: 1800, label: t('common.minuteCount', { count: 30 }) },
  { value: 3600, label: t('common.hourCount', { count: 1 }) },
  { value: 7200, label: t('common.hourCount', { count: 2 }) },
];
type SearchKey =
  | 'settings.languageSearchTerms'
  | 'settings.searchAppearance'
  | 'settings.searchUnits'
  | 'settings.searchBodyweight'
  | 'settings.searchCalendar'
  | 'settings.searchRestTimer'
  | 'settings.searchRestAlert'
  | 'settings.searchReminders';
export function GeneralSettingsScreen({ navigation }: Props) {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const { preferences, updatePreferences } = useSettings();
  const { alertStatus, alertSchedulingFailed, enableAlerts } = useRestTimer();
  const theme = useForgeTheme();
  const t = useT();
  const interfaceOptions: ForgeSingleSelectOption<InterfaceLanguagePreference>[] = [
    { value: 'system', label: t('settings.languageSystem') },
    ...INTERFACE_LANGUAGES.map((value) => ({ value, label: LANGUAGE_NAMES[value] })),
  ];
  const exerciseOptions: ForgeSingleSelectOption<ExerciseLanguagePreference>[] = [
    { value: 'interface', label: t('settings.languageSameAsInterface') },
    ...EXERCISE_LANGUAGES.map((value) => ({ value, label: LANGUAGE_NAMES[value] })),
  ];
  const [languageSheet, setLanguageSheet] = React.useState<'interface' | 'exercises' | null>(null);
  const [restSheetOpen, setRestSheetOpen] = React.useState(false);
  const [unilateralRestSheetOpen, setUnilateralRestSheetOpen] = React.useState(false);
  const [reminderSheetOpen, setReminderSheetOpen] = React.useState(false);
  const [headerElevated, setHeaderElevated] = React.useState(false);
  const [query, setQuery] = React.useState('');
  // Lightweight in-screen filter: a section shows when one of its keywords, in the
  // interface language or in English, contains the query, so the whole (self-consistent)
  // section stays intact rather than hiding dependent sub-rows.
  const q = searchable(query.trim());
  const matches = (key: SearchKey): boolean =>
    !q || [translator('en')(key), t(key)].some((terms) => searchable(terms).split(', ').some((term) => term.includes(q)));
  const shown = {
    appearance: matches('settings.searchAppearance'),
    language: matches('settings.languageSearchTerms'),
    units: matches('settings.searchUnits'),
    bodyweight: matches('settings.searchBodyweight'),
    calendar: matches('settings.searchCalendar'),
    restTimer: matches('settings.searchRestTimer'),
    restAlert: matches('settings.searchRestAlert'),
    reminders: matches('settings.searchReminders'),
  };
  const anyMatch = Object.values(shown).some(Boolean);
  const displayedWeight = Number(displayMeasurementText(String(preferences.bodyweightKg), 'weight', preferences.units));
  const roundedWeight = preferences.units === 'imperial' ? Math.round(displayedWeight * 10) / 10 : displayedWeight;
  const [saveFailed, setSaveFailed] = React.useState(false);
  const write = async (changes: Partial<SettingsPreferences>) => setSaveFailed(!(await updatePreferences(changes)));
  const choose = (changes: Partial<SettingsPreferences>) => {
    selectionHaptic();
    // An appearance switch re-renders every themed consumer at once. Mark it as a
    // non-urgent transition so React schedules that cascade cooperatively instead of
    // blocking one frame (the "lag spike"); the app stays responsive during the swap.
    if ('appearance' in changes) {
      startTransition(() => { void write(changes); });
    } else {
      void write(changes);
    }
  };
  // A local draft holds the raw text while the field is focused, so a trailing
  // decimal point (e.g. "70.") survives instead of being stripped by the
  // controlled value re-deriving from the committed number every keystroke.
  const [weightDraft, setWeightDraft] = React.useState<string | null>(null);
  const commitWeight = (value: string) => {
    const number = parseDecimalEntry(canonicalMeasurementText(value, 'weight', preferences.units));
    if (value.trim() && (!Number.isFinite(number) || number < 0)) return;
    void write({ bodyweightKg: value.trim() ? number : 0 });
  };
  const onChangeWeight = (value: string) => {
    setWeightDraft(value);
    commitWeight(value);
  };
  return (
    <AppScreen edges={['top']} backgroundColor={theme.background}>
      <View style={[styles.screen, { backgroundColor: theme.background }]}>
        <SettingsDetailHeader title={t('settings.general')} navigation={navigation} elevated={headerElevated} />
        <ScrollView
          testID="general-settings-scroll"
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: styles.content.padding + bottomInset }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          directionalLockEnabled
          onScroll={(event) => setHeaderElevated(event.nativeEvent.contentOffset.y > 1)}
          scrollEventThrottle={16}
        >
          <SettingsSaveError visible={saveFailed} />
          <ForgeSearchField
            value={query}
            onChangeText={setQuery}
            accessibilityLabel={t('settings.searchSettings')}
            placeholder={t('settings.searchSettings')}
          />
          {shown.appearance && (
          <SettingsSection
            title={t('settings.appearance')}
            icon="contrast"
          >
            <SettingsRow
              title={t('settings.appearance')}
              trailing={
                <ForgeSegmentedSwitch
                  options={appearanceSegments(t)}
                  value={preferences.appearance}
                  onChange={(value) => choose({ appearance: value })}
                  accessibilityLabel={t('settings.appearance')}
                  size="compact"
                />
              }
            />
          </SettingsSection>
          )}
          {shown.language && (
          <SettingsSection title={t('settings.language')} icon="language" info={t('settings.languageInfo')}>
            <SettingsRow
              title={t('settings.interfaceLanguage')}
              trailing={
                <Text style={[styles.value, { color: theme.textSecondary }]}>
                  {interfaceOptions.find(({ value }) => value === preferences.interfaceLanguage)?.label}
                </Text>
              }
              disclosure
              onPress={() => setLanguageSheet('interface')}
              testID="interface-language-row"
              showDivider
            />
            <SettingsRow
              title={t('settings.exerciseLanguage')}
              trailing={
                <Text style={[styles.value, { color: theme.textSecondary }]}>
                  {exerciseOptions.find(({ value }) => value === preferences.exerciseLanguage)?.label}
                </Text>
              }
              disclosure
              onPress={() => setLanguageSheet('exercises')}
              testID="exercise-language-row"
            />
          </SettingsSection>
          )}
          {shown.units && (
          <SettingsSection
            title={t('settings.units')}
            icon="measure"
            info={t('settings.unitsInfo')}
          >
            <Choice
              title={t('settings.unitsMetric')}
              selected={preferences.units === 'metric'}
              onPress={() => choose({ units: 'metric' as UnitsPreference })}
              divider
            />
            <Choice
              title={t('settings.unitsImperial')}
              selected={preferences.units === 'imperial'}
              onPress={() => choose({ units: 'imperial' as UnitsPreference })}
            />
          </SettingsSection>
          )}
          {shown.bodyweight && (
          <SettingsSection
            title={t('settings.bodyweight')}
            icon="weight"
            info={t('settings.bodyweightInfo')}
          >
            <SettingsRow
              title={t('settings.bodyweight')}
              trailing={
                <View style={styles.inputAction}>
                  <TextInput
                    accessibilityLabel={t('settings.bodyweight')}
                    value={inputText(weightDraft ?? (displayedWeight ? String(roundedWeight) : ''))}
                    onChangeText={onChangeWeight}
                    onBlur={() => setWeightDraft(null)}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    placeholderTextColor={theme.textDisabled}
                    style={[styles.weightInput, { color: theme.textPrimary }]}
                  />
                  <Text style={[styles.unit, { color: theme.textSecondary }]}>
                    {preferences.units === 'imperial' ? 'lb' : 'kg'}
                  </Text>
                </View>
              }
            />
          </SettingsSection>
          )}
          {shown.calendar && (
          <SettingsSection title={t('settings.weekStartsOn')} icon="calendar">
            <Choice
              title={t('settings.monday')}
              selected={preferences.weekStartsOn === 1}
              onPress={() => choose({ weekStartsOn: 1 as WeekStartsOn })}
              divider
            />
            <Choice
              title={t('settings.sunday')}
              selected={preferences.weekStartsOn === 0}
              onPress={() => choose({ weekStartsOn: 0 as WeekStartsOn })}
            />
          </SettingsSection>
          )}
          {shown.restTimer && (
          <SettingsSection title={t('settings.restTimer')} icon="stopwatch">
            <Toggle
              id="rest-timer"
              title={t('settings.restTimer')}
              value={preferences.showRestTimer}
              onPress={() => choose({ showRestTimer: !preferences.showRestTimer })}
              divider={preferences.showRestTimer}
            />
            {preferences.showRestTimer && (
              <>
                <SettingsRow
                  title={t('settings.defaultRestTime')}
                  subtitle={t('settings.defaultRestTimeHint')}
                  trailing={
                    <Text style={[styles.value, { color: theme.textSecondary }]}>
                      {formatDurationValue(preferences.defaultRestSeconds)}
                    </Text>
                  }
                  disclosure
                  onPress={() => setRestSheetOpen(true)}
                  showDivider
                />
                {!preferences.disableUnilateralBetweenSidesRest && (
                  <SettingsRow
                    title={t('settings.restBetweenSides')}
                    subtitle={t('settings.restBetweenSidesHint')}
                    trailing={
                      <Text style={[styles.value, { color: theme.textSecondary }]}>
                        {formatDurationValue(preferences.defaultUnilateralRestSeconds)}
                      </Text>
                    }
                    disclosure
                    onPress={() => setUnilateralRestSheetOpen(true)}
                    showDivider
                  />
                )}
                <Toggle
                  id="skip-rest-between-sides"
                  title={t('settings.skipSideRest')}
                  subtitle={t('settings.skipSideRestHint')}
                  value={preferences.disableUnilateralBetweenSidesRest}
                  onPress={() =>
                    choose({ disableUnilateralBetweenSidesRest: !preferences.disableUnilateralBetweenSidesRest })
                  }
                  divider
                />
                <Toggle
                  id="keep-rest-timer-running"
                  title={t('settings.keepRestTimer')}
                  subtitle={t('settings.keepRestTimerHint')}
                  value={preferences.keepRestTimerRunning}
                  onPress={() =>
                    choose({ keepRestTimerRunning: !preferences.keepRestTimerRunning })
                  }
                />
              </>
            )}
          </SettingsSection>
          )}
          {shown.restAlert && (
          <SettingsSection title={t('settings.restAlert')} icon="bell" info={t('settings.restAlertInfo')}>
            {alertStatus === 'needs-permission' ? (
              <SettingsRow
                title={t('settings.allowAlerts')}
                subtitle={t('settings.allowAlertsHint')}
                onPress={enableAlerts}
                disclosure
                showDivider
              />
            ) : alertStatus === 'denied' || alertSchedulingFailed ? (
              <SettingsRow
                title={alertStatus === 'denied' ? t('settings.alertsOff') : t('settings.alertFailed')}
                subtitle={t('settings.alertsCheck')}
                onPress={() => { void Linking.openSettings().catch(() => undefined); }}
                disclosure
                showDivider
              />
            ) : null}
            <Toggle
              id="sound"
              title={t('settings.sound')}
              value={preferences.restTimerSound}
              onPress={() => choose({ restTimerSound: !preferences.restTimerSound })}
              divider
            />
            <Toggle
              id="haptic"
              title={t('settings.haptic')}
              value={preferences.restTimerHaptic}
              onPress={() => choose({ restTimerHaptic: !preferences.restTimerHaptic })}
            />
          </SettingsSection>
          )}
          {shown.reminders && (
          <SettingsSection
            title={t('settings.reminders')}
            icon="bell-ringing"
            info={t('settings.remindersInfo')}
          >
            <Toggle
              id="unfinished-workout-reminder"
              title={t('settings.unfinishedReminder')}
              value={preferences.unfinishedWorkoutReminderEnabled}
              onPress={() =>
                choose({
                  unfinishedWorkoutReminderEnabled: !preferences.unfinishedWorkoutReminderEnabled,
                })
              }
              divider={preferences.unfinishedWorkoutReminderEnabled}
            />
            {preferences.unfinishedWorkoutReminderEnabled && (
              <SettingsRow
                title={t('settings.remindAfter')}
                subtitle={t('settings.remindAfterHint')}
                trailing={
                  <Text style={[styles.value, { color: theme.textSecondary }]}>
                    {formatSeconds(t, preferences.unfinishedWorkoutReminderDelay)}
                  </Text>
                }
                disclosure
                onPress={() => setReminderSheetOpen(true)}
              />
            )}
          </SettingsSection>
          )}
          {!anyMatch ? (
            <>
              <Text style={[styles.noResults, { color: theme.textSecondary }]}>
                {t('settings.noResults', { query: query.trim() })}
              </Text>
              <Button label={t('common.clearSearch')} variant="ghost" onPress={() => setQuery('')} />
            </>
          ) : null}
        </ScrollView>
        <ForgeSelectionSheet
          visible={languageSheet === 'interface'}
          onClose={() => setLanguageSheet(null)}
          accessibilityLabel={t('settings.closeInterfaceLanguage')}
          title={t('settings.interfaceLanguage')}
          options={interfaceOptions}
          maxVisibleRows={interfaceOptions.length}
          selectedValue={preferences.interfaceLanguage}
          onSelect={(value) => startTransition(() => { void write({ interfaceLanguage: value }); })}
          testID="interface-language-sheet"
        />
        <ForgeSelectionSheet
          visible={languageSheet === 'exercises'}
          onClose={() => setLanguageSheet(null)}
          accessibilityLabel={t('settings.closeExerciseLanguage')}
          title={t('settings.exerciseLanguage')}
          options={exerciseOptions}
          maxVisibleRows={exerciseOptions.length}
          selectedValue={preferences.exerciseLanguage}
          onSelect={(value) => startTransition(() => { void write({ exerciseLanguage: value }); })}
          testID="exercise-language-sheet"
        />
        <ForgeRestDurationSheet
          visible={restSheetOpen}
          onClose={() => setRestSheetOpen(false)}
          title={t('settings.defaultRestTime')}
          selectedDuration={preferences.defaultRestSeconds}
          onSelect={(value) => void write({ defaultRestSeconds: value })}
          testID="default-rest-sheet"
        />
        <ForgeRestDurationSheet
          visible={unilateralRestSheetOpen}
          onClose={() => setUnilateralRestSheetOpen(false)}
          title={t('settings.sideRest')}
          selectedDuration={preferences.defaultUnilateralRestSeconds}
          onSelect={(value) => void write({ defaultUnilateralRestSeconds: value })}
          testID="unilateral-rest-sheet"
        />
        <ForgeSelectionSheet
          visible={reminderSheetOpen}
          onClose={() => setReminderSheetOpen(false)}
          accessibilityLabel={t('settings.closeRemindAfter')}
          title={t('settings.remindAfter')}
          options={reminderOptions(t)}
          selectedValue={preferences.unfinishedWorkoutReminderDelay}
          onSelect={(value) => void write({ unfinishedWorkoutReminderDelay: value })}
          testID="reminder-sheet"
        />
      </View>
    </AppScreen>
  );
}

function Choice({
  title,
  selected,
  onPress,
  divider = false,
}: {
  title: string;
  selected: boolean;
  onPress: () => void;
  divider?: boolean;
}) {
  return (
    <SettingsRow
      title={title}
      accessibilityRole="radio"
      accessibilityLabel={title}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      haptic="none"
      trailing={selected ? <ChoiceCheck /> : undefined}
      showDivider={divider}
    />
  );
}
function ChoiceCheck() {
  const theme = useForgeTheme();
  return <Icon name="check" size={20} color={theme.selectionIndicator} weight="bold" />;
}
function Toggle({
  id,
  title,
  subtitle,
  value,
  onPress,
  divider = false,
}: {
  /** Language-independent testID suffix. */
  id: string;
  title: string;
  subtitle?: string;
  value: boolean;
  onPress: () => void;
  divider?: boolean;
}) {
  return (
    <SettingsRow
      title={title}
      subtitle={subtitle}
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityState={{ checked: value }}
      onPress={onPress}
      haptic="none"
      trailing={
        <ForgeSwitch
          value={value}
          testID={`general-switch-${id}`}
        />
      }
      showDivider={divider}
    />
  );
}
function formatSeconds(t: Translate, seconds: number) {
  return seconds >= 3600
    ? t('common.hourCount', { count: seconds / 3600 })
    : t('common.minutesShort', { count: Math.round(seconds / 60) });
}
const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flex: 1 },
  content: {
    padding: settingsLayout.screenPadding,
    paddingTop: settingsLayout.contentTop,
    gap: settingsLayout.sectionGap,
  },
  value: { ...typeScale.supporting },
  noResults: { ...typeScale.supporting, textAlign: 'center', paddingVertical: 24 },
  inputAction: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  weightInput: { width: 76, minHeight: 40, textAlign: 'right', ...typeScale.body },
  unit: { ...typeScale.supporting },
});
