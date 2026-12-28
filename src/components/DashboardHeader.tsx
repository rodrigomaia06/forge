import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ForgeText as Text, HeaderAction, HeaderEditActions } from './ui';
import type { Translate } from '../i18n/translate';
import { useT } from '../state/LanguageContext';
import { PreviousValueText } from '../screens/activeWorkout/PreviousValueText';
import { spacing, typeScale } from '../theme/tokens';
import type { ForgeTheme } from '../types';

export const HEADER_VARIANTS = {
  greeting: 'greeting',
  archive: 'archive',
  month: 'month',
} as const;
type HeaderVariant = (typeof HEADER_VARIANTS)[keyof typeof HEADER_VARIANTS];

interface DashboardHeaderProps {
  theme: ForgeTheme;
  variant?: HeaderVariant;
  style?: StyleProp<ViewStyle>;
  onStart: () => void;
  editing?: boolean;
  onToggleEdit?: () => void;
}
export function DashboardHeader({
  theme,
  variant = HEADER_VARIANTS.greeting,
  style,
  onStart,
  editing = false,
  onToggleEdit,
}: DashboardHeaderProps) {
  const t = useT();
  const content = getHeaderContent(t, variant);

  return (
    <View
      testID="dashboard-header"
      style={[styles.container, { backgroundColor: theme.background }, style]}
    >
      <View testID={`dashboard-header-${variant}`} style={styles.copy}>
        {/* One line on every phone: a long greeting steps its size down instead of wrapping. */}
        <PreviousValueText testID="dashboard-header-title" textStyle={[typeScale.screenTitle, { color: theme.ink }]}>
          {content.title}
        </PreviousValueText>
        {content.subtitle && (
          <Text style={[styles.subtitle, { color: theme.slate }]}>{content.subtitle}</Text>
        )}
      </View>
      <View style={styles.actions}>
        {onToggleEdit ? (
          <HeaderEditActions
            editing={editing}
            onToggleEdit={onToggleEdit}
            onAdd={onStart}
            editLabel={t('dashboard.edit')}
            doneLabel={t('dashboard.doneEditingDashboard')}
            addLabel={t('dashboard.startWorkout')}
            testID="dashboard-header-actions"
          />
        ) : (
          <HeaderAction
            accessibilityLabel={t('dashboard.startWorkout')}
            icon="add"
            iconSize={22}
            iconOnly
            onPress={onStart}
          />
        )}
      </View>
    </View>
  );
}

function getHeaderContent(t: Translate, variant: HeaderVariant): { title: string; subtitle?: string } {
  if (variant === HEADER_VARIANTS.archive) {
    return { title: t('dashboard.title') };
  }

  if (variant === HEADER_VARIANTS.month) {
    return { title: 'August 2026', subtitle: '7 workout days · 8 workouts' };
  }

  return { title: getDashboardGreeting(t) };
}

function getDashboardGreeting(t: Translate, date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return t('dashboard.goodMorning');
  if (hour < 18) return t('dashboard.goodAfternoon');
  return t('dashboard.goodEvening');
}

const styles = StyleSheet.create({
  container: {
    minHeight: 70,
    flexShrink: 0,
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.screen,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  copy: { flex: 1, minWidth: 0, justifyContent: 'center', paddingRight: 16 },
  subtitle: { ...typeScale.label, marginTop: 2 },
});
