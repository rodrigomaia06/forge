/**
 * The sheet that reviews something before it is saved: Close on the left, the check that saves on the right,
 * the save error under the header and a body that scrolls when it is long. Finishing a workout, saving a past
 * one with unusual values and confirming a CSV import use it.
 */
import React, { type ReactNode } from 'react';
import { View, type ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '../../state/LanguageContext';
import { scaleUI } from '../../theme/scale';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { spacing, typeScale } from '../../theme/tokens';
import { ForgeBottomSheet, ForgeBottomSheetHandle } from './ForgeBottomSheet';
import { ForgeSheetHeader } from './ForgeSheetHeader';
import { ForgeSheetScrollView } from './ForgeSheetScrollView';
import { ForgeText as Text } from './ForgeText';
import { ForgeWorkoutFinishAction } from './ForgeWorkoutFinishAction';
import { HeaderAction } from './HeaderAction';

export function ForgeReviewSheet({
  name,
  visible,
  title,
  confirmLabel,
  onConfirm,
  onClose,
  canClose,
  finishCheck = false,
  busy = false,
  disabled = false,
  error,
  scrollRef,
  onScrollOffsetChange,
  children,
}: {
  /** Prefix of the test ids. */
  name: string;
  visible: boolean;
  title: string;
  /** Accessible name of the check. */
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  canClose?: () => boolean;
  /** The live workout's solid Finish check instead of the green one of a form. */
  finishCheck?: boolean;
  busy?: boolean;
  disabled?: boolean;
  error?: string;
  scrollRef?: React.Ref<ScrollView>;
  onScrollOffsetChange?: (offset: number) => void;
  children: ReactNode;
}) {
  const t = useT();
  const theme = useForgeTheme();
  const insets = useSafeAreaInsets();
  const check = { accessibilityLabel: confirmLabel, onPress: onConfirm, loading: busy, disabled };
  return (
    <ForgeBottomSheet
      visible={visible}
      accessibilityLabel={t('common.closeNamed', { name: title })}
      onClose={onClose}
      onBeforeClose={canClose}
      dragEnabled={!busy}
      testID={`${name}-sheet`}
      keyboardAvoiding
    >
      {(dismiss) => (
        <>
          <ForgeBottomSheetHandle />
          <ForgeSheetHeader
            testID={`${name}-header`}
            title={title}
            onClose={dismiss}
            closePosition="left"
            trailing={
              finishCheck ? (
                <ForgeWorkoutFinishAction {...check} />
              ) : (
                <HeaderAction {...check} icon="check" iconSize={24} iconOnly variant="outline" tone="success" haptic="medium" />
              )
            }
          />
          {error ? (
            <View style={{ paddingHorizontal: spacing.screen, paddingVertical: scaleUI(8) }}>
              <Text accessibilityRole="alert" style={{ ...typeScale.body, color: theme.textDestructive }}>
                {error}
              </Text>
            </View>
          ) : null}
          <ForgeSheetScrollView
            testID={`${name}-scroll`}
            ref={scrollRef}
            onScroll={onScrollOffsetChange && ((event) => onScrollOffsetChange(event.nativeEvent.contentOffset.y))}
            scrollEventThrottle={16}
            keyboardShouldPersistTaps="handled"
            style={{ flexShrink: 1 }}
            contentContainerStyle={{
              padding: spacing.screen,
              paddingBottom: spacing.screen + insets.bottom,
              gap: scaleUI(16),
            }}
          >
            {children}
          </ForgeSheetScrollView>
        </>
      )}
    </ForgeBottomSheet>
  );
}
