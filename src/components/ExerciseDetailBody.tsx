import { midSentence } from '../i18n/translate';
import { ForgePressable as Pressable } from './ui/ForgePressable';
import { trackingModeLabel } from '../domain/exercises/tracking';
import { useExerciseText, useT } from '../state/LanguageContext';
import { taxonomyText } from '../i18n/taxonomy';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { ExerciseCatalogItem } from '../data/exerciseCatalog';
import type { ForgeTheme, IconName, WorkoutSide } from '../types';
import type { WorkoutTypePreference } from '../types/settings';
import { useForgeTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../theme/useThemedStyles';
import { typeScale } from '../theme/tokens';
import { scaleUI } from '../theme/scale';
import { workoutTypeIcon } from '../screens/settings/workoutTypeIcon';
import { ForgeCard, ForgeSegmentedSwitch, ForgeText as Text, Icon, lightHaptic, pressedFeedback } from './ui';

/** Human tracking label, e.g. "Weight + reps". Shared with the exercise library. */
export function formatTrackingType(type: ExerciseCatalogItem['trackingType']): string {
  return trackingModeLabel((type ?? 'weight-reps'));
}

/** Exercise facts and settings shared by catalogue and workout details. */
export function ExerciseDetailBody({
  detail,
  workoutTypes,
  restLabel,
  onPressRest,
  secondaryRest,
  footer,
  settingsFooter,
  bottomPadding,
  presentation = 'sheet',
}: {
  presentation?: 'sheet' | 'screen';
  detail: ExerciseCatalogItem;
  workoutTypes: readonly WorkoutTypePreference[];
  restLabel: string;
  onPressRest?: () => void;
  /** A second rest row grouped with the primary one (e.g. unilateral between-sides). */
  secondaryRest?: { title: string; value: string; onPress?: () => void };
  /** Extra content appended after the profile card (e.g. the unilateral section). */
  footer?: React.ReactNode;
  settingsFooter?: React.ReactNode;
  /** Override the content's own bottom padding — a hosting sheet may already
   * provide clearance, so the default 30 would otherwise stack into dead space. */
  bottomPadding?: number;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const exerciseText = useExerciseText();
  const muscle = (value: string) =>
    value === 'Accessories' ? t('exercises.accessories') : taxonomyText(t, 'muscles', value);
  const essentials: DetailFact[] = [
    { id: 'category', label: t('exercises.category'), value: taxonomyText(t, 'categories', detail.category), icon: 'tag' },
    { id: 'equipment', label: t('exercises.equipment'), value: exerciseText.equipment(detail.equipment), icon: 'weight' },
    { id: 'tracking', label: t('exercises.tracking'), value: formatTrackingType(detail.trackingType), icon: 'task-list' },
    { id: 'movement-family', label: t('exercises.movementFamily'), value: exerciseText.group(detail.group), icon: 'layers' },
  ];
  const types = detail.workoutTypeIds.map((id) => {
    const type = workoutTypes.find((item) => item.id === id);
    return { id, name: taxonomyText(t, 'workoutTypes', type?.name ?? id), icon: type ? workoutTypeIcon(type) : 'layers' as const };
  });
  const muscles: DetailFact[] = [
    { id: 'primary-muscle', label: t('exercises.primaryMuscle'), value: muscle(detail.primaryMuscle), icon: 'goal' },
    { id: 'secondary-muscles', label: t('exercises.secondaryMuscles'), value: detail.secondaryMuscles.map(muscle).join(', '), icon: 'fitness-outline' },
  ];
  if (presentation === 'screen') {
    return (
      <View style={[styles.detailContent, styles.screenContent, bottomPadding !== undefined && { paddingBottom: bottomPadding }]}>
        <DetailFactSection title={t('exercises.essentialsTitle')} facts={essentials} />
        <DetailFactSection title={t('exercises.muscleProfile')} facts={[
          ...muscles,
          { id: 'workout-types', label: t('exercises.workoutTypes'), value: types.map(({ name }) => name).join(', '), icon: 'clipboard' },
        ]} />
        <View style={styles.screenSection}>
          <Text accessibilityRole="header" style={styles.screenSectionLabel}>{t('exercises.settingsTitle')}</Text>
          <ForgeCard testID="exercise-settings-group">
            <RestRow title={t('exercises.restTime')} value={restLabel} onPress={onPressRest} presentation="screen" />
            {secondaryRest ? <><View style={styles.screenDivider} /><RestRow title={secondaryRest.title} value={secondaryRest.value} onPress={secondaryRest.onPress} presentation="screen" /></> : null}
            {settingsFooter ? <><View style={styles.screenDivider} />{settingsFooter}</> : null}
          </ForgeCard>
        </View>
        {footer}
      </View>
    );
  }
  return (
    <View style={[styles.detailContent, bottomPadding !== undefined && { paddingBottom: bottomPadding }]}>
      <Text style={styles.detailSectionLabel}>{t('exercises.rest')}</Text>
      <ForgeCard variant="nested" style={styles.restTimeCard}>
        <RestRow title={t('exercises.restTime')} value={restLabel} onPress={onPressRest} />
        {secondaryRest ? (
          <>
            <View style={styles.restRowDivider} />
            <RestRow title={secondaryRest.title} value={secondaryRest.value} onPress={secondaryRest.onPress} />
          </>
        ) : null}
      </ForgeCard>

      <Text style={styles.detailSectionLabel}>{t('exercises.essentials')}</Text>
      <ForgeCard variant="nested" size="compact" style={styles.detailFactGrid}>
        {essentials.map(({ id, label, value }) => <Fact key={id} label={label} value={value} />)}
      </ForgeCard>

      <Text style={styles.detailSectionLabel}>{t('exercises.trainingProfile')}</Text>
      <ForgeCard variant="nested" size="compact" style={styles.detailProfileCard}>
        {types.length > 0 ? (
          <View style={styles.detailProfileRow}>
            <Text style={styles.detailProfileLabel}>{t('exercises.workoutTypes')}</Text>
            <View style={styles.sectionTypes}>
              {types.map(({ id, name, icon }) => (
                <View key={id} testID={`exercise-section-type-${id}`} style={styles.sectionType}>
                  <Icon name={icon} size={scaleUI(17)} color={theme.textSecondary} />
                  <Text style={styles.sectionTypeName}>{name}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}
        {muscles.filter(({ value }) => value).map(({ id, label, value }) => (
          <View key={id} style={styles.detailProfileRow}>
            <Text style={styles.detailProfileLabel}>{label}</Text>
            <Text style={styles.detailProfileValue}>{value}</Text>
          </View>
        ))}
      </ForgeCard>

      {footer}
    </View>
  );
}

type DetailFact = { id: string; label: string; value: string; icon: IconName };

function DetailFactSection({ title, facts }: { title: string; facts: DetailFact[] }) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const available = facts.filter(({ value }) => value.trim().length > 0);
  if (!available.length) return null;
  return (
    <View style={styles.screenSection}>
      <Text accessibilityRole="header" style={styles.screenSectionLabel}>{title}</Text>
      <ForgeCard>
        {available.map(({ id, label, value, icon }, index) => (
          <React.Fragment key={id}>
            {index > 0 ? <View style={styles.screenDivider} /> : null}
            <View testID={`exercise-fact-${id}`} style={styles.screenFact}>
              <View style={styles.screenFactCopy}>
                <Icon name={icon} size={scaleUI(20)} color={theme.textSecondary} />
                <Text style={styles.screenFactLabel}>{label}</Text>
              </View>
              <Text style={styles.screenFactValue}>{value}</Text>
            </View>
          </React.Fragment>
        ))}
      </ForgeCard>
    </View>
  );
}

function RestRow({ title, value, onPress, presentation = 'sheet' }: { title: string; value: string; onPress?: () => void; presentation?: 'sheet' | 'screen' }) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('exercises.changeSetting', { setting: midSentence(title), value })}
      accessibilityHint={t('exercises.durationPickerHint')}
      disabled={!onPress}
      onPress={() => {
        if (!onPress) return;
        lightHaptic();
        onPress();
      }}
      style={({ pressed }) => [styles.restTimeCardPressable, presentation === 'screen' && styles.screenSetting, pressed && onPress && pressedFeedback]}
    >
      <View style={[styles.restTimeCardIcon, presentation === 'screen' && styles.screenSettingIcon]}>
        <Icon name="stopwatch-outline" size={scaleUI(20)} color={theme.textSecondary} />
      </View>
      <View style={styles.restTimeCardCopy}>
        <Text style={[styles.restTimeCardTitle, presentation === 'screen' && styles.screenSettingTitle]}>{title}</Text>
      </View>
      <View style={styles.detailAction}>
        <Text style={styles.detailSelectableValue}>{value}</Text>
        {onPress ? <Icon name="chevron-forward" size={scaleUI(21)} color={theme.textSecondary} /> : null}
      </View>
    </Pressable>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.detailFact}>
      <Text style={styles.detailFactLabel}>{label}</Text>
      <Text style={styles.detailFactValue}>
        {value}
      </Text>
    </View>
  );
}

/**
 * The shared unilateral section appended to a unilateral exercise's detail — the
 * `UnilateralBadge`, a "complete one side at a time" note, and a leading-side
 * choice. Rendered identically by the Exercise Library detail and the live-workout
 * "Exercise info" so the two read the same. Pass `onToggleLeadSide` to make the
 * side choice editable; omit it for a static readout.
 */
export function UnilateralDetailSection({
  leadSide,
  onToggleLeadSide,
  presentation = 'sheet',
}: {
  presentation?: 'sheet' | 'screen';
  leadSide: WorkoutSide;
  onToggleLeadSide?: () => void;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const row = (
    <View style={[styles.uniRow, presentation === 'screen' && styles.screenSetting]}>
      <View style={[styles.uniRowIcon, presentation === 'screen' && styles.screenSettingIcon]}>
        <Icon name="square-rounded-letter-s" size={scaleUI(20)} color={theme.textSecondary} />
      </View>
      <Text style={[styles.uniRowTitle, presentation === 'screen' && styles.screenSettingTitle]}>{t('exercises.leadingSide')}</Text>
      {onToggleLeadSide ? (
        <LeadingSideToggle value={leadSide} onChange={(side) => { if (side !== leadSide) onToggleLeadSide(); }} />
      ) : <Text style={styles.uniRowValue}>{leadSide === 'right' ? t('exercises.right') : t('exercises.left')}</Text>}
    </View>
  );
  return presentation === 'screen' ? row : (
    <>
      <Text style={styles.detailSectionLabel}>{t('exercises.unilateral')}</Text>
      <ForgeCard variant="nested" style={styles.uniCard}>{row}</ForgeCard>
    </>
  );
}

/** The leading side, as the shared compact segmented switch. */
function LeadingSideToggle({ value, onChange }: { value: WorkoutSide; onChange: (side: WorkoutSide) => void }) {
  const t = useT();
  return (
    <ForgeSegmentedSwitch
      showLabels
      size="compact"
      accessibilityLabel={t('exercises.leadingSide')}
      options={[
        { value: 'left', label: t('exercises.left'), accessibilityLabel: t('exercises.leadLeft') },
        { value: 'right', label: t('exercises.right'), accessibilityLabel: t('exercises.leadRight') },
      ]}
      value={value}
      onChange={onChange}
    />
  );
}

const createStyles = (theme: ForgeTheme) =>
  StyleSheet.create({
    screenContent: { paddingHorizontal: scaleUI(20), paddingTop: scaleUI(16), gap: scaleUI(24) },
    screenSection: { gap: scaleUI(8) },
    screenSectionLabel: { marginLeft: scaleUI(4), ...typeScale.sectionTitle, color: theme.textPrimary },
    screenFact: { flexDirection: 'row', alignItems: 'center', gap: scaleUI(16), minHeight: Math.max(44, scaleUI(64)), padding: scaleUI(16) },
    screenFactCopy: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: scaleUI(12) },
    screenFactLabel: { flex: 1, minWidth: 0, ...typeScale.body, color: theme.textSecondary },
    screenFactValue: { flexShrink: 1, maxWidth: '53%', textAlign: 'right', ...typeScale.body, color: theme.textPrimary },
    screenDivider: { height: StyleSheet.hairlineWidth, backgroundColor: theme.divider, marginHorizontal: scaleUI(16) },
    screenSetting: { padding: scaleUI(16), gap: scaleUI(12), minHeight: Math.max(44, scaleUI(64)) },
    screenSettingIcon: { width: scaleUI(20), height: scaleUI(24), backgroundColor: 'transparent', borderRadius: 0 },
    screenSettingTitle: { ...typeScale.body, color: theme.textPrimary },
    detailContent: { paddingHorizontal: 20, paddingBottom: 30, paddingTop: 2, gap: 8 },
    detailSectionLabel: { marginTop: 8, marginLeft: 6, color: theme.textPrimary, ...typeScale.sectionTitle },
    restTimeCard: { overflow: 'hidden', borderRadius: scaleUI(18) },
    restRowDivider: { height: StyleSheet.hairlineWidth, backgroundColor: theme.divider, marginLeft: 64 },
    restTimeCardPressable: { minHeight: Math.max(44, scaleUI(64)), paddingHorizontal: scaleUI(14), flexDirection: 'row', alignItems: 'center', gap: 12 },
    restTimeCardIcon: { width: scaleUI(38), height: scaleUI(38), borderRadius: scaleUI(12), alignItems: 'center', justifyContent: 'center', backgroundColor: theme.surfaceMuted },
    restTimeCardCopy: { flex: 1, minWidth: 0 },
    restTimeCardTitle: { ...typeScale.cardTitle, color: theme.textPrimary },
    detailAction: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
    detailSelectableValue: { ...typeScale.body, color: theme.textSecondary, textAlign: 'right', flexShrink: 1, marginLeft: 16 },
    detailFactGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2, padding: 8 },
    detailFact: { flexBasis: '48%', flexGrow: 1, minWidth: scaleUI(124), minHeight: scaleUI(56), padding: scaleUI(8), gap: 1, justifyContent: 'flex-start' },
    detailFactLabel: { ...typeScale.body, color: theme.textSecondary },
    detailFactValue: { ...typeScale.body, color: theme.textPrimary },
    detailProfileCard: { overflow: 'hidden', borderRadius: scaleUI(18), paddingVertical: 2 },
    detailProfileRow: { minHeight: scaleUI(42), paddingHorizontal: 14, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14 },
    detailProfileLabel: { flex: 1, ...typeScale.body, color: theme.textSecondary },
    detailProfileValue: { flexShrink: 1, maxWidth: '62%', textAlign: 'right', ...typeScale.body, color: theme.textPrimary },
    sectionTypes: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, flexShrink: 1, marginLeft: 16 },
    sectionType: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    sectionTypeName: { ...typeScale.body, color: theme.ink },
    uniCard: { overflow: 'hidden', borderRadius: scaleUI(18) },
    uniRow: { minHeight: scaleUI(64), flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 12 },
    uniRowIcon: { width: scaleUI(38), height: scaleUI(38), borderRadius: scaleUI(12), alignItems: 'center', justifyContent: 'center', backgroundColor: theme.surfaceMuted },
    uniRowTitle: { flex: 1, color: theme.textPrimary, ...typeScale.cardTitle },
    uniRowValue: { color: theme.textSecondary, ...typeScale.body },
  });
