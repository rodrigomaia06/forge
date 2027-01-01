import { localNumbers } from '../../utils/numberFormat';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ForgeText as Text } from '../../components/ui';
import { setRirText } from '../../domain/workouts/setEffort';
import { hasNextSessionTarget, setTagPresentation } from '../../domain/workouts/setPresentation';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { centeredPressFeedback } from '../../components/ui/ForgePressable';
import { scaleUI } from '../../theme/scale';
import { typeScale } from '../../theme/tokens';
import type { WorkoutSet } from '../../types';
import { useT } from '../../state/LanguageContext';

export function useSetNumberBadgeLayout() {
  return {
    width: scaleUI(34),
    height: scaleUI(34),
    feedback: centeredPressFeedback(scaleUI(34), scaleUI(9)),
  };
}

export function SetNumberBadge({
  set,
  index,
  testID,
}: {
  set: WorkoutSet;
  index: number;
  testID?: string;
}) {
  const theme = useForgeTheme();
  const t = useT();
  const tag = setTagPresentation(set.tag);
  const { width, height } = useSetNumberBadgeLayout();
  const rir = localNumbers(setRirText(set));
  return (
    <View
      testID={testID}
      style={[
        styles.badge,
        { width, height, backgroundColor: tag ? `${tag.color}20` : theme.surfaceMuted },
      ]}
    >
      <View style={[styles.numberArea, styles.centeredNumber]}>
        <Text
          testID={`${testID}-number`}
          style={[styles.number, { color: tag?.color ?? theme.ink }]}
        >
          {tag?.letter ?? index + 1}
        </Text>
      </View>
      {hasNextSessionTarget(set) ? (
        <View
          accessibilityLabel={t('live.setHasTarget', { set: index + 1 })}
          style={[styles.dot, styles.target, { backgroundColor: theme.ink }]}
        />
      ) : null}
      {rir ? (
        <View
          accessibilityLabel={t('live.setRir', { set: index + 1, rir })}
          style={[styles.dot, styles.rir, { backgroundColor: theme.ink }]}
        />
      ) : null}
      {set.comment?.trim() ? (
        <View
          accessibilityLabel={t('live.setHasComment', { set: index + 1 })}
          style={[styles.dot, styles.comment, { backgroundColor: theme.ink }]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: scaleUI(9),
  },
  dot: { position: 'absolute', width: scaleUI(5), height: scaleUI(5), borderRadius: scaleUI(2.5) },
  target: { top: scaleUI(4), left: scaleUI(4) },
  rir: { bottom: scaleUI(4), left: scaleUI(4) },
  comment: { bottom: scaleUI(4), right: scaleUI(4) },
  numberArea: { alignItems: 'center' },
  centeredNumber: { alignItems: 'center', justifyContent: 'center' },
  number: { ...typeScale.controlLabel, lineHeight: scaleUI(18) },
});
