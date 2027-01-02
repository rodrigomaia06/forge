/** The drawing of the bottom notice bar; `state/NoticeContext.tsx` owns what it says and when. */
import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useT } from '../../state/LanguageContext';
import { isSticky, type Notice, type NoticeTone } from '../../state/noticeQueue';
import { forgeMotion, useForgeReducedMotion } from '../../theme/motion';
import { scaleUI } from '../../theme/scale';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { restTimerColors, typeScale } from '../../theme/tokens';
import type { IconName } from '../../types';
import { ForgePressable } from './ForgePressable';
import { ForgeText as Text } from './ForgeText';
import { Icon } from './Icon';

const TONE_ICON: Record<NoticeTone, IconName | null> = {
  neutral: null,
  success: 'circle-check',
  warning: 'alert-triangle',
  failure: 'alert-circle',
};

export function ForgeNoticeBar({
  notice,
  leaving,
  entered,
  onEntered,
  onLeft,
  onClose,
  onAction,
  onDragChange,
}: {
  notice: Notice;
  leaving: boolean;
  /** Already on screen in another layer: appear in place. */
  entered: boolean;
  onEntered: () => void;
  onLeft: () => void;
  onClose: () => void;
  onAction: () => void;
  onDragChange: (dragging: boolean) => void;
}) {
  const theme = useForgeTheme();
  const t = useT();
  const reducedMotion = useForgeReducedMotion();
  const progress = useSharedValue(entered ? 1 : 0);
  const drag = useSharedValue(0);
  const swiped = useSharedValue(false);
  const tone = notice.tone ?? 'neutral';
  const icon = notice.icon ?? TONE_ICON[tone];
  const closable = !notice.busy;

  // The bar stays mounted while notices change, so a new one takes over from wherever this one is.
  useEffect(() => {
    if (leaving) {
      if (reducedMotion) {
        progress.value = 0;
        onLeft();
        return undefined;
      }
      progress.value = withTiming(0, { duration: forgeMotion.state, easing: forgeMotion.easing });
      const timer = setTimeout(onLeft, forgeMotion.state);
      return () => clearTimeout(timer);
    }
    onEntered();
    // A swiped bar has gone; the one under it comes in from below.
    if (swiped.value) {
      swiped.value = false;
      progress.value = 0;
      drag.value = 0;
    }
    progress.value = reducedMotion ? 1 : withSpring(1, forgeMotion.sheetSpring);
    return undefined;
  }, [leaving, notice.id]);

  const pan = Gesture.Pan()
    .enabled(closable && !leaving)
    .activeOffsetY([-8, 8])
    .onStart(() => {
      scheduleOnRN(onDragChange, true);
    })
    .onUpdate((event) => {
      drag.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      if (event.translationY > 24 || event.velocityY > 600) {
        swiped.value = true;
        scheduleOnRN(onClose);
      } else drag.value = reducedMotion ? 0 : withTiming(0, { duration: forgeMotion.state, easing: forgeMotion.easing });
    })
    .onFinalize(() => {
      scheduleOnRN(onDragChange, false);
    });
  const motion = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: reducedMotion ? 0 : (1 - progress.value) * 16 + drag.value }],
  }));

  const iconColor = {
    neutral: theme.textSecondary,
    success: theme.success,
    warning: restTimerColors.warning,
    failure: theme.textDestructive,
  }[tone];
  const dark = theme.colorScheme === 'dark';

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        testID={notice.testID ?? 'forge-notice-bar'}
        pointerEvents={leaving ? 'none' : 'auto'}
        accessibilityRole={tone === 'failure' ? 'alert' : undefined}
        accessibilityLiveRegion={tone === 'failure' ? 'assertive' : 'polite'}
        onAccessibilityEscape={closable ? onClose : undefined}
        style={[
          styles.bar,
          {
            backgroundColor: dark ? theme.surfaceMuted : theme.surfaceElevated,
            boxShadow: [
              { offsetX: 0, offsetY: 2, blurRadius: 6, color: `${theme.shadow}${dark ? '4D' : '1F'}` },
              { offsetX: 0, offsetY: 8, blurRadius: 24, color: `${theme.shadow}${dark ? '66' : '24'}` },
            ],
          },
          motion,
        ]}
      >
        {notice.busy ? (
          <ActivityIndicator size="small" color={theme.textSecondary} style={styles.icon} />
        ) : icon ? (
          <View style={styles.icon}>
            <Icon name={icon} size={scaleUI(20)} color={iconColor} />
          </View>
        ) : null}
        {/* A long action drops under the text instead of squeezing it. */}
        <View style={styles.body}>
          <View style={styles.copy}>
            <Text numberOfLines={2} style={[typeScale.controlLabel, { color: theme.textPrimary }]}>
              {notice.text}
            </Text>
            {notice.detail ? (
              <Text numberOfLines={2} style={[typeScale.label, { color: theme.textSecondary }]}>
                {notice.detail}
              </Text>
            ) : null}
          </View>
          {notice.action && !notice.busy ? (
            <ForgePressable
              accessibilityRole="button"
              accessibilityLabel={notice.action.label}
              onPress={onAction}
              style={styles.action}
            >
              <Text style={[typeScale.controlLabel, styles.actionLabel, { color: theme.textPrimary }]}>
                {notice.action.label}
              </Text>
            </ForgePressable>
          ) : null}
        </View>
        {closable && isSticky(notice) ? (
          <ForgePressable
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
            onPress={onClose}
            style={styles.close}
          >
            <Icon name="close" size={scaleUI(18)} color={theme.textSecondary} />
          </ForgePressable>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  bar: {
    width: '100%',
    maxWidth: 480,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: scaleUI(18),
    paddingVertical: 6,
    paddingLeft: 16,
    paddingRight: 6,
  },
  icon: { width: scaleUI(20), alignItems: 'center', marginRight: 10 },
  body: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
  },
  copy: { flexGrow: 1, flexShrink: 1, flexBasis: scaleUI(150), paddingVertical: 4 },
  action: {
    marginLeft: 'auto',
    minHeight: 44,
    minWidth: 44,
    maxWidth: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  actionLabel: { textAlign: 'right' },
  close: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
