import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { AppScreen } from '../../components/ui';
import { useExerciseCatalog } from '../../state/ExerciseCatalogContext';
import { useSettings } from '../../state/SettingsContext';
import { useT } from '../../state/LanguageContext';
import { taxonomyText } from '../../i18n/taxonomy';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import type { IconName, RootStackParamList } from '../../types';
import { SettingsRow, SettingsSection, settingsLayout } from './SettingsRow';
import { SettingsDetailHeader } from './SettingsScreenChrome';
import { workoutTypeIcon } from './workoutTypeIcon';

type Props = NativeStackScreenProps<RootStackParamList, 'ExerciseLibrary'>;

export function ExerciseLibraryScreen({ navigation }: Props) {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const theme = useForgeTheme();
  const t = useT();
  const styles = useThemedStyles(createStyles);
  const { preferences } = useSettings();
  const { exercises, customExercises } = useExerciseCatalog();
  const [headerElevated, setHeaderElevated] = React.useState(false);
  const visibleTypes = useMemo(
    () => preferences.workoutTypes.filter((type) => !type.hidden),
    [preferences.workoutTypes],
  );

  return (
    <AppScreen edges={['top']} testID="exercise-library-screen" backgroundColor={theme.background}>
      <View style={styles.screen}>
        <SettingsDetailHeader title={t('common.exercises')} navigation={navigation} elevated={headerElevated} />
        <ScrollView
          testID="exercise-library-scroll"
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: styles.content.paddingBottom + bottomInset }]}
          showsVerticalScrollIndicator={false}
          directionalLockEnabled
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          onScroll={(event) => setHeaderElevated(event.nativeEvent.contentOffset.y > 1)}
          scrollEventThrottle={16}
        >
          <SettingsSection>
            {visibleTypes.map((type, index) => {
              const count = exercises.filter((exercise) =>
                exercise.workoutTypeIds.includes(type.id),
              ).length;
              return (
                <React.Fragment key={type.id}>
                  <LibraryRow
                    id={type.name}
                    icon={workoutTypeIcon(type)}
                    color={type.color}
                    title={taxonomyText(t, 'workoutTypes', type.name)}
                    count={count}
                    accessibilityLabel={t('exercises.libraryCount', { name: taxonomyText(t, 'workoutTypes', type.name), count })}
                    onPress={() =>
                      navigation.navigate('ExerciseBrowser', { workoutTypeId: type.id })
                    }
                    showDivider={index < visibleTypes.length - 1}
                  />
                </React.Fragment>
              );
            })}
          </SettingsSection>
          <SettingsSection>
            <LibraryRow
              id="All"
              icon="layers"
              color={theme.slate}
              title={t('exercises.all')}
              count={exercises.length}
              accessibilityLabel={t('exercises.allCount', { count: exercises.length })}
              onPress={() => navigation.navigate('ExerciseBrowser')}
              showDivider
            />
            <LibraryRow
              id="Custom"
              icon="sparkles"
              color={theme.slate}
              title={t('exercises.custom')}
              count={customExercises.length}
              accessibilityLabel={t('exercises.customCount', { count: customExercises.length })}
              onPress={() => navigation.navigate('ExerciseBrowser', { custom: true })}
            />
          </SettingsSection>
        </ScrollView>
      </View>
    </AppScreen>
  );
}

function LibraryRow({
  id,
  icon,
  color,
  title,
  count,
  accessibilityLabel,
  onPress,
  showDivider = false,
}: {
  /** English name the testID derives from. */
  id: string;
  icon: IconName;
  color: string;
  title: string;
  count: number;
  accessibilityLabel: string;
  onPress: () => void;
  showDivider?: boolean;
}) {
  const t = useT();
  return (
    <SettingsRow
      title={title}
      subtitle={t('common.exerciseCount', { count })}
      icon={icon}
      iconColor={color}
      iconBackgroundColor={`${color}20`}
      accessibilityLabel={accessibilityLabel}
      testID={`exercise-library-type-${id.toLowerCase().replace(/\s+/g, '-')}`}
      onPress={onPress}
      haptic="selection"
      disclosure
      showDivider={showDivider}
    />
  );
}

const createStyles = (theme: import('../../types').ForgeTheme) =>
  StyleSheet.create({
    screen: { flex: 1 },
    scroll: { flex: 1 },
    content: {
      padding: settingsLayout.screenPadding,
      paddingTop: settingsLayout.contentTop,
      // The screen adds its bottom safe area to this scrollable spacing,
      // leaving the viewport open through the home-indicator region.
      paddingBottom: settingsLayout.contentBottom,
      gap: settingsLayout.listGap,
    },
  });
