import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useT } from '../state/LanguageContext';
import { AppScreen, ScreenTitle } from '../components/ui';
import { useForgeTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../theme/useThemedStyles';
import { spacing } from '../theme/tokens';
import type { RootStackParamList, RootTabScreenProps } from '../types';
import { SettingsRow, SettingsSection, settingsLayout } from './settings/SettingsRow';
import { useForgeDockScrollInset } from '../components/DockChrome';
import { useSettings } from '../state/SettingsContext';

type Props = RootTabScreenProps<'Settings'>;

export function SettingsScreen({ navigation }: Props) {
  const theme = useForgeTheme();
  const t = useT();
  const { preferences } = useSettings();
  const styles = useThemedStyles(createStyles);
  const dockScrollInset = useForgeDockScrollInset();
  const open = (screen: keyof RootStackParamList): void => {
    navigation.navigate(screen as never);
  };

  return (
    <AppScreen backgroundColor={theme.background} edges={['top']}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <ScreenTitle testID="settings-title" color={theme.textPrimary}>
            {t('settings.more')}
          </ScreenTitle>
        </View>
        <ScrollView
          testID="settings-scroll"
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: dockScrollInset }]}
          showsVerticalScrollIndicator={false}
        >
          <SettingsSection>
            <SettingsRow
              icon="calendar"
              iconSize={26}
              title={t('settings.calendar')}
              onPress={() => open('Calendar')}
              disclosure
              testID="settings-calendar-row"
            />
            <SettingsRow
              icon="fitness-outline"
              iconSize={26}
              title={t('settings.muscleHeatmap')}
              onPress={() => open('MuscleHeatmapDetail')}
              disclosure
              testID="settings-muscle-heatmap-row"
            />
            <SettingsRow
              icon="measure"
              iconSize={26}
              title={t('settings.measurements')}
              onPress={() => open('DailyMeasurements')}
              disclosure
            />
          </SettingsSection>
          <SettingsSection>
            <SettingsRow
              icon="weight"
              iconSize={26}
              title={t('common.exercises')}
              onPress={() => open('ExerciseLibrary')}
              disclosure
              testID="settings-main-exercises-row"
            />
            <SettingsRow
              icon="task-list"
              iconSize={26}
              title={t('settings.workoutTypes')}
              onPress={() => open('WorkoutTypes')}
              disclosure
            />
          </SettingsSection>
          <SettingsSection>
            <SettingsRow
              icon="settings"
              iconSize={26}
              title={t('settings.general')}
              onPress={() => open('GeneralSettings')}
              disclosure
            />
          </SettingsSection>
          <SettingsSection>
            <SettingsRow
              icon="database-export"
              iconSize={26}
              title={t('settings.backupExport')}
              onPress={() => open('BackupExport')}
              disclosure
            />
            <SettingsRow
              icon="info"
              iconSize={26}
              title={t('settings.about')}
              onPress={() => open('About')}
              disclosure
            />
          </SettingsSection>
          {preferences.logsEnabled ? <SettingsSection>
            <SettingsRow
              icon="clipboard"
              iconSize={26}
              title={t('settings.logs')}
              onPress={() => open('Logs')}
              disclosure
            />
          </SettingsSection> : null}
        </ScrollView>
      </View>
    </AppScreen>
  );
}

const createStyles = (theme: import('../types').ForgeTheme) =>
  StyleSheet.create({
    screen: { flex: 1 },
    scroll: { flex: 1 },
    header: {
      minHeight: 70,
      justifyContent: 'center',
      paddingHorizontal: spacing.screen,
      backgroundColor: theme.background,
    },
    content: {
      paddingHorizontal: settingsLayout.screenPadding,
      paddingTop: settingsLayout.contentTop,
      gap: settingsLayout.sectionGap,
    },
  });
