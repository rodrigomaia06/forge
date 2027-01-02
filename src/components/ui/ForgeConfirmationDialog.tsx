import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useForgeTheme } from '../../theme/ThemeProvider';
import { typeScale } from '../../theme/tokens';
import { NoticeLayer } from '../../state/NoticeContext';
import { forgeMotion, useForgeReducedMotion } from '../../theme/motion';
import { Button } from './Button';
import { ForgeControlSurface } from './ForgeControlSurface';
import { ForgeText as Text } from './ForgeText';
import { mediumHaptic } from './haptics';

export interface ForgeConfirmationDialogProps {
  visible: boolean;
  /** Render above content in an existing modal host. */
  presentation?: 'modal' | 'embedded';
  title: string;
  message?: string;
  cancelLabel: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  testID?: string;
}

/** A centred Forge decision card for losing unsaved work, and for a destructive hold done without touch. */
export function ForgeConfirmationDialog({
  visible,
  presentation = 'modal',
  title,
  message,
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
  testID,
}: ForgeConfirmationDialogProps) {
  const theme = useForgeTheme();
  const reducedMotion = useForgeReducedMotion();

  // Forge owns the dialog motion instead of the platform Modal fade: the backdrop
  // fades while the card fades and grows from 0.96 (never from zero) with the shared
  // ease-out, then leaves a little faster than it arrived. Reduce Motion keeps only
  // the short fade. The host stays mounted through the exit, and keeps showing the
  // last content so the text does not blank out mid-fade when the caller clears it.
  const progress = useSharedValue(0);
  React.useEffect(() => {
    progress.value = withTiming(
      visible ? 1 : 0,
      visible
        ? { duration: forgeMotion.transition, easing: forgeMotion.easing }
        : { duration: forgeMotion.state, easing: forgeMotion.sheetExitEasing },
    );
  }, [progress, visible]);
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const cardMotionStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: reducedMotion ? 1 : 0.96 + progress.value * 0.04 }],
  }));
  const [rendered, setRendered] = React.useState(visible);
  const [shown, setShown] = React.useState({
    title,
    message,
    cancelLabel,
    confirmLabel,
  });

  React.useEffect(() => {
    if (visible) {
      setRendered(true);
      // Pulse a haptic the moment the dialog appears, so the tactile cue lands
      // with the card rather than trailing the fade-in.
      mediumHaptic();
      return;
    }
    const timer = setTimeout(() => setRendered(false), forgeMotion.sheetExit);
    return () => clearTimeout(timer);
  }, [visible]);

  // Keep the shown copy current while open; it is retained through the fade-out.
  React.useEffect(() => {
    if (visible) setShown({ title, message, cancelLabel, confirmLabel });
  }, [visible, title, message, cancelLabel, confirmLabel]);

  if (!rendered) return null;
  const content = (
    <View
      style={[styles.backdrop, presentation === 'embedded' && StyleSheet.absoluteFill]}
      pointerEvents={visible ? 'auto' : 'none'}
    >
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.scrim, backdropStyle]} />
      <Pressable accessible={false} onPress={onCancel} style={StyleSheet.absoluteFill} />
      <ForgeControlSurface.Provider value={theme.surfaceElevated}>
      <Animated.View
        testID={testID}
        accessibilityRole="alert"
        accessibilityViewIsModal
        style={[
          styles.card,
          {
            backgroundColor: theme.surfaceElevated,
            borderColor: theme.border,
            shadowColor: theme.shadow,
            borderRadius: theme.cardRadius,
          },
          cardMotionStyle,
        ]}
      >
        <Text style={[styles.title, { color: theme.textPrimary }]}>{shown.title}</Text>
        {shown.message ? (
          <Text style={[styles.message, { color: theme.slate }]}>{shown.message}</Text>
        ) : null}
        <View style={styles.actions}>
          <Button
            accessibilityLabel={shown.cancelLabel}
            label={shown.cancelLabel}
            onPress={onCancel}
            haptic="light"
            style={styles.action}
          />
          <Button
            accessibilityLabel={shown.confirmLabel}
            label={shown.confirmLabel}
            tone="destructive"
            onPress={onConfirm}
            haptic="medium"
            style={styles.action}
          />
        </View>
      </Animated.View>
      </ForgeControlSurface.Provider>
    </View>
  );
  if (presentation === 'embedded') return content;
  return (
    <Modal transparent animationType="none" visible={rendered} onRequestClose={onCancel}>
      <NoticeLayer active={visible}>{content}</NoticeLayer>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  scrim: { backgroundColor: 'rgba(0,0,0,0.48)' },
  card: {
    width: '100%',
    maxWidth: 360,
    padding: 20,
    borderWidth: 1,
    shadowOpacity: 0.28,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 16,
  },
  title: { ...typeScale.sectionTitle, textAlign: 'center' },
  message: { ...typeScale.body, marginTop: 8, textAlign: 'center' },
  actions: { marginTop: 20, gap: 10 },
  action: { width: '100%' },
});
