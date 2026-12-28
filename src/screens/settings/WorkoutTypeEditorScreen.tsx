import { useForgeDetailHeading } from '../../components/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { usePreventRemove, type NavigationAction } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import {
  AppScreen,
  Button,
  ForgeCard,
  ForgeConfirmationDialog,
  ForgeSwitch,
  ForgeText as Text,
  ForgeTextInput as TextInput,
  HeaderAction,
  HeaderEdge,
  Icon,
  lightHaptic,
  selectionHaptic,
  successHaptic,
} from '../../components/ui';
import { taxonomyText } from '../../i18n/taxonomy';
import { useT } from '../../state/LanguageContext';
import { usePlans } from '../../state/PlansContext';
import { useSettings } from '../../state/SettingsContext';
import { useActiveWorkout, useWorkouts } from '../../state/WorkoutContext';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { typeScale } from '../../theme/tokens';
import type { RootStackParamList, WorkoutTypePreference } from '../../types';
import { SettingsDetailHeader, SettingsSaveError } from './SettingsScreenChrome';
import { SettingsRow, SettingsSection, settingsLayout } from './SettingsRow';
import {
  workoutTypeColorChoices,
  builtInWorkoutTypeColors,
} from '../../domain/workouts/workoutTypeDefaults';
import { WorkoutTypeColorSheet } from './WorkoutTypeColorSheet';
import { WorkoutTypeIconSheet } from './WorkoutTypeIconSheet';
import {
  workoutTypeIcon,
  workoutTypeIconName,
  workoutTypeUsage,
} from '../../domain/workouts/workoutTypeMetadata';

type Props = NativeStackScreenProps<RootStackParamList, 'WorkoutTypeEditor'>;

export function WorkoutTypeEditorScreen({ navigation, route }: Props) {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const dashboardTheme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const { preferences, updatePreferences } = useSettings();
  const t = useT();
  const activeWorkout = useActiveWorkout();
  const { completedWorkouts } = useWorkouts();
  const { plans, standaloneRoutines } = usePlans();
  const creating = 'mode' in route.params && route.params.mode === 'create';
  const initialDraft: WorkoutTypePreference | null = creating
    ? {
        id: route.params.draftId,
        // Saved as typed text if left unchanged.
        name: t('workoutTypeEditor.newTypeName'),
        color: route.params.initialColor,
        source: 'custom' as const,
      }
    : null;
  const storedParams = 'workoutTypeId' in route.params ? route.params : null;
  const storedType = storedParams
    ? preferences.workoutTypes.find((item) => item.id === storedParams.workoutTypeId)
    : undefined;
  // New and existing types both edit a local draft; Save writes it (D9).
  const baseline = creating ? initialDraft : (storedType ?? null);
  const [draft, setDraft] = useState<WorkoutTypePreference | null>(baseline);
  const [canLeave, setCanLeave] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const savingRef = useRef(false);
  const type = draft;
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [headerElevated, setHeaderElevated] = useState(false);
  const [discardConfirmationOpen, setDiscardConfirmationOpen] = useState(false);
  const [removalConfirmationOpen, setRemovalConfirmationOpen] = useState(false);
  const pendingDiscardActionRef = useRef<NavigationAction | null>(null);
  const referenced = useMemo(() => {
    if (!type) return false;
    // Usage is measured against the saved type, not the unsaved draft name.
    const savedName = (baseline ?? type).name;
    const workouts = [activeWorkout, ...completedWorkouts]
      .filter(Boolean)
      .some((workout) => workout?.type === savedName);
    return (
      workouts ||
      [...standaloneRoutines, ...plans.flatMap((plan) => plan.routines)].some(
        (routine) => routine.type === savedName,
      )
    );
  }, [activeWorkout, baseline, completedWorkouts, plans, standaloneRoutines, type]);
  const usage = useMemo(
    () => (baseline ? workoutTypeUsage(baseline, completedWorkouts, plans, standaloneRoutines) : null),
    [baseline, completedWorkouts, plans, standaloneRoutines],
  );

  // Built-in names are read-only and shown translated; the draft keeps the stored English name.
  const typeName = type?.source === 'builtIn' ? taxonomyText(t, 'workoutTypes', type.name) : (type?.name ?? '');
  const { headerTitle: recordHeaderTitle, contentTitle } = useForgeDetailHeading(typeName.trim() || t('common.workoutType'));

  if (!type)
    return (
      <AppScreen backgroundColor={dashboardTheme.background}>
        <SettingsDetailHeader
          title={t('common.workoutType')}
          navigation={navigation}
          backAccessibilityLabel={t('workoutTypeEditor.backToTypes')}
        />
      </AppScreen>
    );
  const builtIn = type.source === 'builtIn';
  const colorChoice = workoutTypeColorChoices.find((choice) => choice.value === type.color.toUpperCase());
  const change = (changes: Partial<WorkoutTypePreference>): void => {
    setSaveFailed(false);
    setDraft((current) => (current ? { ...current, ...changes } : current));
  };
  const draftChanged =
    draft !== null && baseline !== null
      ? draft.name !== baseline.name ||
        draft.color !== baseline.color ||
        draft.icon !== baseline.icon ||
        Boolean(draft.hidden) !== Boolean(baseline.hidden) ||
        Boolean(draft.colorCustomized) !== Boolean(baseline.colorCustomized)
      : false;
  // Defer the actual navigation until after the guard is lifted, matching the
  // routine and history editors' discard flow.
  const leave = (action: () => void): void => {
    setCanLeave(true);
    setTimeout(action, 0);
  };
  const discardDraft = (): void => {
    if (draftChanged) {
      setDiscardConfirmationOpen(true);
      return;
    }
    lightHaptic();
    navigation.goBack();
  };

  usePreventRemove(draftChanged && !canLeave, ({ data }) => {
    pendingDiscardActionRef.current = data.action;
    setDiscardConfirmationOpen(true);
  });
  // Writes the draft (plus overrides) or removes the type, then leaves. A rejected
  // write keeps the editor open with an inline error and the draft intact.
  const commit = async (
    write: (current: { workoutTypes: WorkoutTypePreference[] }) => WorkoutTypePreference[],
  ): Promise<void> => {
    if (savingRef.current) return;
    savingRef.current = true;
    const saved = await updatePreferences((current) => ({ workoutTypes: write(current) }));
    savingRef.current = false;
    setSaveFailed(!saved);
    if (!saved) return;
    successHaptic();
    leave(() => navigation.goBack());
  };
  const saveDraft = (overrides: Partial<WorkoutTypePreference> = {}): void => {
    const name = draft?.name.trim() ?? '';
    if (!draft || !name) return;
    const next = { ...draft, ...overrides, name };
    void commit((current) =>
      creating
        ? [...current.workoutTypes, next]
        : current.workoutTypes.map((item) =>
            item.id === next.id
              ? { ...next, hasReferencedData: item.hasReferencedData || referenced }
              : item,
          ),
    );
  };
  const mustHide = type.source === 'builtIn' || type.hasReferencedData || referenced;
  const destructiveLabel = type.hidden
    ? t('workoutTypeEditor.unhideType')
    : mustHide ? t('workoutTypeEditor.hideType') : t('workoutTypeEditor.deleteType');
  const removeOrHide = (): void => {
    setRemovalConfirmationOpen(true);
  };

  return (
    <AppScreen edges={['top']} backgroundColor={dashboardTheme.background}>
      <View style={styles.screen}>
        {creating ? (
          <View style={styles.createHeader}>
            <HeaderAction
              accessibilityLabel={t('workoutTypeEditor.cancelNew')}
              icon="close"
              iconOnly
              onPress={discardDraft}
              haptic="none"
            />
            <View
              testID="new-workout-type-title-wrap"
              style={[styles.createTitleWrap, styles.pointerEventsNone]}
            >
              <Text numberOfLines={1} style={styles.createTitle}>
                {t('workoutTypeEditor.newTitle')}
              </Text>
            </View>
            <HeaderAction
              accessibilityLabel={t('workoutTypeEditor.save')}
              icon="check"
              iconOnly
              variant="outline"
              tone="success"
              onPress={() => saveDraft()}
              disabled={!draft?.name.trim()}
              haptic="none"
            />
            {headerElevated ? <HeaderEdge /> : null}
          </View>
        ) : (
          <SettingsDetailHeader
            titleContent={recordHeaderTitle}
            title={typeName.trim() || t('common.workoutType')}
            navigation={navigation}
            backAccessibilityLabel={t('workoutTypeEditor.backToTypes')}
            elevated={headerElevated}
            rightAction={
              draftChanged ? (
                <HeaderAction
                  accessibilityLabel={t('workoutTypeEditor.save')}
                  icon="check"
                  iconOnly
                  variant="outline"
                  tone="success"
                  onPress={() => saveDraft()}
                  disabled={!draft?.name.trim()}
                  haptic="none"
                />
              ) : undefined
            }
          />
        )}
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: styles.content.paddingBottom + bottomInset },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          directionalLockEnabled
          onScroll={(event) => setHeaderElevated(event.nativeEvent.contentOffset.y > 1)}
          scrollEventThrottle={16}
        >
          {contentTitle}
          <SettingsSaveError visible={saveFailed} />
          <ForgeCard variant="base" style={styles.identityCard}>
            <View testID="workout-type-name-row" style={styles.nameRow}>
              <Icon
                testID="workout-type-preview-icon"
                name={workoutTypeIcon(type)}
                size={26}
                color={type.color}
              />
              {builtIn ? (
                <Text testID="workout-type-readonly-name" style={styles.name}>
                  {typeName}
                </Text>
              ) : (
                <TextInput
                  accessibilityLabel={t('workoutTypeEditor.nameField')}
                  value={type.name}
                  onChangeText={(name) => change({ name })}
                  placeholder={t('common.workoutType')}
                  placeholderTextColor={dashboardTheme.muted}
                  style={styles.input}
                />
              )}
            </View>
            <View style={styles.divider} />
            <View style={styles.sourceRow}>
              <View style={styles.sourceIcon}>
                <Icon
                  name={type.source === 'builtIn' ? 'verified' : 'note'}
                  size={17}
                  color={dashboardTheme.slate}
                  accessibilityLabel={
                    builtIn ? t('workoutTypeEditor.builtInSource') : t('workoutTypeEditor.customSource')
                  }
                />
              </View>
              <Text style={styles.source}>
                {builtIn ? t('workoutTypeEditor.builtInSource') : t('workoutTypeEditor.customSource')}
              </Text>
            </View>
          </ForgeCard>
          <SettingsSection>
            <SettingsRow
              title={t('common.icon')}
              accessibilityLabel={t('workoutTypeEditor.iconRow')}
              leading={<Icon name={workoutTypeIcon(type)} color={dashboardTheme.textPrimary} />}
              trailing={
                <Text style={styles.source}>
                  {type.icon
                    ? workoutTypeIconName(t, type.icon)
                    : t('workoutTypeEditor.defaultIcon')}
                </Text>
              }
              onPress={() => setIconPickerOpen(true)}
              disclosure
              showDivider
            />
            <SettingsRow
              title={t('common.color')}
              accessibilityLabel={t('workoutTypeEditor.colorRow')}
              onPress={() => setColorPickerOpen(true)}
              disclosure
              leading={
                <View
                  testID="workout-type-editor-swatch"
                  style={[styles.swatch, { backgroundColor: type.color }]}
                />
              }
              trailing={
                <Text style={styles.source}>
                  {builtIn &&
                  !type.colorCustomized &&
                  type.color.toUpperCase() === builtInWorkoutTypeColors[type.id]
                    ? t('workoutTypeEditor.defaultColor')
                    : colorChoice ? t(`common.color${colorChoice.name}`) : t('workoutTypeEditor.customColor')}
                </Text>
              }
              showDivider={!creating}
            />
            {!creating && (
              <SettingsRow
                title={t('workoutTypeEditor.available')}
                accessibilityRole="switch"
                accessibilityLabel={t('workoutTypeEditor.showInPickers', { name: typeName })}
                accessibilityState={{ checked: !type.hidden }}
                onPress={() => {
                  selectionHaptic();
                  change({ hidden: !type.hidden });
                }}
                haptic="none"
                trailing={
                  <ForgeSwitch value={!type.hidden} testID="workout-type-visibility-switch" />
                }
              />
            )}
          </SettingsSection>
          {!creating && usage ? (
            <SettingsSection title={t('workoutTypeEditor.usedIn')}>
              <SettingsRow
                title={t('workoutTypeEditor.savedWorkouts')}
                icon="history"
                trailing={<Text style={styles.source}>{usage.workouts.length}</Text>}
                onPress={() =>
                  navigation.navigate('WorkoutTypeUsage', {
                    workoutTypeId: type.id,
                    kind: 'workouts',
                  })
                }
                disabled={!usage.workouts.length}
                disclosure={usage.workouts.length > 0}
                showDivider
                accessibilityLabel={t('workoutTypeEditor.savedWorkoutsUsing', { name: typeName, count: usage.workouts.length })}
              />
              <SettingsRow
                title={t('common.routines')}
                icon="book"
                trailing={<Text style={styles.source}>{usage.routines.length}</Text>}
                onPress={() =>
                  navigation.navigate('WorkoutTypeUsage', {
                    workoutTypeId: type.id,
                    kind: 'routines',
                  })
                }
                disabled={!usage.routines.length}
                disclosure={usage.routines.length > 0}
                accessibilityLabel={t('workoutTypeEditor.routinesUsing', { name: typeName, count: usage.routines.length })}
              />
            </SettingsSection>
          ) : null}
          {!creating && !builtIn && (
            <Button
              label={destructiveLabel}
              accessibilityLabel={destructiveLabel}
              icon={type.hidden ? 'check' : mustHide ? 'close' : 'trash'}
              variant="outline"
              tone={type.hidden ? 'neutral' : 'destructive'}
              onPress={() => {
                if (type.hidden) {
                  lightHaptic();
                  change({ hidden: false });
                } else removeOrHide();
              }}
              theme={dashboardTheme}
              style={styles.destructive}
            />
          )}
        </ScrollView>
        {colorPickerOpen ? (
          <WorkoutTypeColorSheet
            type={type}
            onChange={change}
            onClose={() => setColorPickerOpen(false)}
          />
        ) : null}
        {iconPickerOpen ? (
          <WorkoutTypeIconSheet
            type={type}
            onChange={change}
            onClose={() => setIconPickerOpen(false)}
          />
        ) : null}
        <ForgeConfirmationDialog
          visible={discardConfirmationOpen}
          title={t('common.discardChangesTitle')}
          message={t('workoutTypeEditor.unsavedLost')}
          cancelLabel={t('common.keepEditing')}
          confirmLabel={t('common.discardChanges')}
          onCancel={() => {
            pendingDiscardActionRef.current = null;
            setDiscardConfirmationOpen(false);
          }}
          onConfirm={() => {
            const pendingAction = pendingDiscardActionRef.current;
            pendingDiscardActionRef.current = null;
            setDiscardConfirmationOpen(false);
            lightHaptic();
            leave(() => {
              if (pendingAction) navigation.dispatch(pendingAction);
              else navigation.goBack();
            });
          }}
          testID="discard-workout-type-confirmation"
        />
        <ForgeConfirmationDialog
          visible={removalConfirmationOpen}
          title={mustHide ? t('workoutTypeEditor.hideTitle') : t('workoutTypeEditor.deleteTitle')}
          message={
            mustHide
              ? t('workoutTypeEditor.hideMessage')
              : t('workoutTypeEditor.cannotUndo')
          }
          cancelLabel={t('common.cancel')}
          confirmLabel={mustHide ? t('workoutTypeEditor.hideType') : t('workoutTypeEditor.deleteType')}
          confirmTone={mustHide ? 'neutral' : 'destructive'}
          onCancel={() => setRemovalConfirmationOpen(false)}
          onConfirm={() => {
            setRemovalConfirmationOpen(false);
            lightHaptic();
            if (mustHide) saveDraft({ hidden: true });
            else void commit((current) => current.workoutTypes.filter((item) => item.id !== type.id));
          }}
          testID="workout-type-editor-removal-confirmation"
        />
      </View>
    </AppScreen>
  );
}

const createStyles = (theme: import('../../types').ForgeTheme) => {
  const dashboardTheme = theme;
  return StyleSheet.create({
    pointerEventsNone: { pointerEvents: 'none' },
    screen: { flex: 1 },
    scroll: { flex: 1 },
    createHeader: {
      height: 70,
      paddingHorizontal: 20,
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      backgroundColor: dashboardTheme.background,
    },
    createTitleWrap: {
      position: 'absolute',
      top: 0,
      right: 76,
      bottom: 0,
      left: 76,
      alignItems: 'center',
      justifyContent: 'center',
    },
    createTitle: { textAlign: 'center', color: dashboardTheme.ink, ...typeScale.headerTitle },
    content: {
      padding: settingsLayout.screenPadding,
      paddingTop: settingsLayout.contentTop,
      paddingBottom: settingsLayout.contentBottom,
      gap: settingsLayout.sectionGap,
    },
    identityCard: { paddingHorizontal: 16, paddingVertical: 10, gap: 3 },
    nameRow: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 12 },
    name: { flex: 1, color: dashboardTheme.ink, ...typeScale.cardTitle },
    input: {
      flex: 1,
      minHeight: 38,
      paddingVertical: 0,
      color: dashboardTheme.ink,
      ...typeScale.cardTitle,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      marginVertical: 4,
      backgroundColor: dashboardTheme.divider,
    },
    sourceRow: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 7 },
    sourceIcon: { width: 20, alignItems: 'center' },
    source: { color: dashboardTheme.slate, ...typeScale.supporting },
    swatch: { width: 12, height: 12, borderRadius: 6 },
    destructive: { minHeight: 48 },
  });
};
