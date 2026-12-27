import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import {
  AppScreen,
  Button,
  ForgeBackButton,
  ForgeConfirmationDialog,
  ForgeSegmentedSwitch,
  ForgeText as Text,
  HeaderEdge,
  selectionHaptic,
} from '../components/ui';
import { useSettings } from '../state/SettingsContext';
import { useWorkouts } from '../state/WorkoutContext';
import { useForgeTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../theme/useThemedStyles';
import { scaleUI } from '../theme/scale';
import { typeScale } from '../theme/tokens';
import type { ForgeTheme, RootStackParamList } from '../types';
import { SHARE_CARD_WIDTH, WorkoutShareCard } from './workoutShare/WorkoutShareCard';
import {
  DEFAULT_SHARE_DETAIL_LEVEL,
  SHARE_DETAIL_LEVELS,
  type ShareDetailLevel,
} from './workoutShare/shareSummary';
import { canShareWorkoutImage, shareWorkoutImage } from './workoutShare/shareWorkoutImage';

type Props = NativeStackScreenProps<RootStackParamList, 'WorkoutShareImage'>;

const PAGE_PADDING = 16;

export function WorkoutShareImageScreen({ navigation, route }: Props) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const { bottom: bottomInset } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { ready, completedWorkouts } = useWorkouts();
  const { preferences } = useSettings();
  // shortcut: the chosen level is not persisted, it starts at Standard each time.
  const [level, setLevel] = useState<ShareDetailLevel>(DEFAULT_SHARE_DETAIL_LEVEL);
  const [cardHeight, setCardHeight] = useState(0);
  const [headerElevated, setHeaderElevated] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareFailure, setShareFailure] = useState<string | null>(null);
  const cardRef = useRef<View>(null);
  const workout = completedWorkouts.find((item) => item.id === route.params.workoutId);
  // The card keeps its image width; a narrower phone shows it scaled down.
  const scale = Math.min(1, (width - PAGE_PADDING * 2) / SHARE_CARD_WIDTH);

  useEffect(() => {
    let active = true;
    void canShareWorkoutImage().then((available) => active && setCanShare(available));
    return () => {
      active = false;
    };
  }, []);

  const header = (
    <View style={styles.header}>
      <ForgeBackButton accessibilityLabel="Back to workout" onPress={() => navigation.goBack()} />
      {headerElevated ? <HeaderEdge /> : null}
      <Text style={styles.title}>Share as image</Text>
      <View style={styles.headerSpacer} />
    </View>
  );

  if (!ready || !workout)
    return (
      <AppScreen edges={['top']} backgroundColor={theme.background}>
        {header}
        <View style={styles.center}>
          <Text style={styles.muted}>{ready ? 'Workout not found' : 'Loading workout…'}</Text>
        </View>
      </AppScreen>
    );

  return (
    <AppScreen edges={['top']} backgroundColor={theme.background}>
      {header}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: PAGE_PADDING + bottomInset }]}
        showsVerticalScrollIndicator={false}
        onScroll={(event) => setHeaderElevated(event.nativeEvent.contentOffset.y > 1)}
        scrollEventThrottle={16}
      >
        <ForgeSegmentedSwitch
          showLabels
          accessibilityLabel="Detail level"
          options={SHARE_DETAIL_LEVELS}
          value={level}
          onChange={setLevel}
        />
        <View
          testID="workout-share-preview"
          style={{
            width: SHARE_CARD_WIDTH * scale,
            height: cardHeight * scale,
            alignSelf: 'center',
          }}
        >
          <View
            style={[styles.cardFrame, { transform: [{ scale }] }]}
            onLayout={(event) => setCardHeight(event.nativeEvent.layout.height)}
          >
            <WorkoutShareCard
              ref={cardRef}
              workout={workout}
              workoutTypes={preferences.workoutTypes}
              units={preferences.units}
              level={level}
            />
          </View>
        </View>
        {canShare ? (
          <Button
            label="Share image"
            icon="share"
            disabled={sharing}
            onPress={() => {
              selectionHaptic();
              setSharing(true);
              shareWorkoutImage(cardRef)
                .catch((error) => setShareFailure((error instanceof Error && error.message) || 'The workout image could not be shared.'))
                .finally(() => setSharing(false));
            }}
          />
        ) : null}
      </ScrollView>
      <ForgeConfirmationDialog
        visible={shareFailure !== null}
        title="Could not share"
        message={shareFailure ?? ''}
        cancelLabel="Done"
        confirmLabel="Done"
        confirmTone="neutral"
        showCancel={false}
        onCancel={() => setShareFailure(null)}
        onConfirm={() => setShareFailure(null)}
        testID="share-image-failed-notice"
      />
    </AppScreen>
  );
}

const createStyles = (theme: ForgeTheme) =>
  StyleSheet.create({
    header: {
      position: 'relative',
      zIndex: 2,
      minHeight: 70,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: scaleUI(20),
      paddingVertical: scaleUI(12),
      gap: scaleUI(12),
      backgroundColor: theme.background,
    },
    title: { flex: 1, color: theme.textPrimary, ...typeScale.headerTitle, textAlign: 'center' },
    headerSpacer: { width: 44, height: 44 },
    scroll: { flex: 1 },
    content: { padding: PAGE_PADDING, gap: 16 },
    // Scales from the top-left corner so the scaled card fills its measured box.
    cardFrame: {
      position: 'absolute',
      top: 0,
      left: 0,
      width: SHARE_CARD_WIDTH,
      transformOrigin: 'top left',
    },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    muted: { color: theme.slate, ...typeScale.label },
  });
