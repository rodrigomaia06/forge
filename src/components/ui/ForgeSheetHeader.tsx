import React, { useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { useT } from '../../state/LanguageContext';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { typeScale } from '../../theme/tokens';
import { scaleUI } from '../../theme/scale';
import { ForgeBottomSheetDragArea } from './ForgeBottomSheet';
import { ForgeText as Text } from './ForgeText';
import { SheetCloseButton } from './SheetCloseButton';

interface ForgeSheetHeaderProps {
  title: string;
  /** Use for a deliberately descriptive sheet title that cannot fit on one line. */
  titleNumberOfLines?: number;
  /**
   * Horizontal room reserved on each side of the centred title so it clears the
   * leading/trailing controls. By default it follows the wider side, so a longer
   * title in another language wraps instead of sliding under a wide action.
   */
  titleInset?: number;
  onClose?: () => void;
  closeAccessibilityLabel?: string;
  closePosition?: 'left' | 'right';
  leading?: ReactNode;
  trailing?: ReactNode;
  testID?: string;
  horizontalInset?: number;
}

/** Shared title bar for Forge's bottom-attached sheets. */
export function ForgeSheetHeader({
  title,
  titleNumberOfLines = 0,
  titleInset,
  onClose,
  closeAccessibilityLabel,
  closePosition = 'right',
  leading,
  trailing,
  testID,
  horizontalInset = scaleUI(20),
}: ForgeSheetHeaderProps) {
  const t = useT();
  const theme = useForgeTheme();
  const [sides, setSides] = useState({ leading: 0, trailing: 0 });
  const measure = (side: keyof typeof sides) => ({ nativeEvent }: LayoutChangeEvent) => {
    const width = nativeEvent.layout.width;
    setSides((current) => (current[side] === width ? current : { ...current, [side]: width }));
  };
  const inset = titleInset ?? Math.max(scaleUI(52), sides.leading + 4, sides.trailing + 4);
  return (
    <ForgeBottomSheetDragArea>
    <View testID={testID} style={[styles.header, { paddingHorizontal: horizontalInset }]}>
      <View onLayout={measure('leading')} style={[styles.leading, { left: horizontalInset }]}>
        {closePosition === 'left' && onClose ? (
          <SheetCloseButton
            accessibilityLabel={closeAccessibilityLabel ?? t('common.closeNamed', { name: title })}
            onPress={onClose}
          />
        ) : null}
        {leading}
      </View>
      <Text
        numberOfLines={titleNumberOfLines}
        style={[styles.title, { marginHorizontal: inset }, { color: theme.textPrimary }]}
      >
        {title}
      </Text>
      <View onLayout={measure('trailing')} style={[styles.trailing, { right: horizontalInset }]}>
        {trailing}
        {closePosition === 'right' && onClose ? (
          <SheetCloseButton
            accessibilityLabel={closeAccessibilityLabel ?? t('common.closeNamed', { name: title })}
            onPress={onClose}
          />
        ) : null}
      </View>
    </View>
    </ForgeBottomSheetDragArea>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: scaleUI(56),
    paddingHorizontal: scaleUI(20),
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...typeScale.headerTitle,
    textAlign: 'center',
    // Stretch to the header width so the horizontal margins actually bound the
    // title. Without this the title sizes to its content and a long name
    // overflows to the container edge, sliding under the trailing control
    // instead of truncating clear of it.
    alignSelf: 'stretch',
  },
  leading: {
    position: 'absolute',
    left: 20,
    // Span the header's full height so alignItems actually centres the control
    // vertically; without top/bottom an absolute box wraps its content and
    // top-aligns on web, leaving the action sitting above the title.
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  trailing: {
    position: 'absolute',
    right: 20,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: scaleUI(8),
  },
});
