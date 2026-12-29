import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import {
  AppScreen,
  Button,
  ForgeConfirmationDialog,
  ForgeSegmentedSwitch,
  ForgeText as Text,
  MissingRecordScreen,
  selectionHaptic,
} from '../components/ui';
import { useT } from '../state/LanguageContext';
import { useSettings } from '../state/SettingsContext';
import { useWorkouts } from '../state/WorkoutContext';
import { SettingsDetailHeader } from './settings/SettingsScreenChrome';
import { useForgeTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../theme/useThemedStyles';
import { scaleUI } from '../theme/scale';
import { typeScale } from '../theme/tokens';
import type { ForgeTheme, RootStackParamList } from '../types';
import { SHARE_CARD_WIDTH, WorkoutShareCard } from './workoutShare/WorkoutShareCard';
import {
  DEFAULT_SHARE_DETAIL_LEVEL,
  shareDetailLevels,
  type ShareDetailLevel,
} from './workoutShare/shareSummary';
import { canShareWorkoutImage, shareWorkoutImage } from './workoutShare/shareWorkoutImage';

type Props = NativeStackScreenProps<RootStackParamList, 'WorkoutShareImage'>;

const PAGE_PADDING = 16;

export function WorkoutShareImageScreen({ navigation, route }: Props) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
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
    <SettingsDetailHeader title={t('share.title')} navigation={navigation} backAccessibilityLabel={t('share.back')} elevated={headerElevated} />
  );

  if (ready && !workout)
    return (
      <MissingRecordScreen
        title={t('share.notFound')}
        backLabel={t('history.backToHistory')}
        onBack={() => {
          selectionHaptic();
          navigation.navigate('MainTabs', { screen: 'History' });
        }}
      />
    );

  if (!ready || !workout)
    return (
      <AppScreen edges={['top']} backgroundColor={theme.background}>
        {header}
        <View style={styles.center}>
          <Text style={styles.muted}>{t('share.loading')}</Text>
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
          accessibilityLabel={t('share.detailLevel')}
          options={shareDetailLevels(t)}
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
            label={t('share.shareImage')}
            icon="share"
            disabled={sharing}
            onPress={() => {
              selectionHaptic();
              setSharing(true);
              shareWorkoutImage(cardRef)
                .catch(() => setShareFailure(t('share.failedMessage')))
                .finally(() => setSharing(false));
            }}
          />
        ) : null}
      </ScrollView>
      <ForgeConfirmationDialog
        visible={shareFailure !== null}
        title={t('share.couldNotShare')}
        message={shareFailure ?? ''}
        cancelLabel={t('common.ok')}
        confirmLabel={t('common.ok')}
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
