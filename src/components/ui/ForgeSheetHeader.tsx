import React, { useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { useT } from '../../state/LanguageContext';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { typeScale } from '../../theme/tokens';
import { scaleUI } from '../../theme/scale';
import { ForgeBottomSheetDragArea } from './ForgeBottomSheet';
import { fitForgeTitle, ForgeHeaderTitleArea, useForgeTitleWidths } from './ForgeHeaderTitle';
import { ForgeText as Text } from './ForgeText';
import { SheetCloseButton } from './SheetCloseButton';

interface ForgeSheetHeaderProps {
  title: string;
  /** The title is a name the user typed: it wraps and keeps its size. */
  userName?: boolean;
  onClose?: () => void;
  closeAccessibilityLabel?: string;
  closePosition?: 'left' | 'right';
  leading?: ReactNode;
  trailing?: ReactNode;
  testID?: string;
  horizontalInset?: number;
}

const GAP = 8;

/**
 * Shared title bar for Forge's bottom-attached sheets. The title wraps between words in the room the
 * controls leave; when a control is so wide that a word cannot fit there, it takes its own line below.
 */
export function ForgeSheetHeader({
  title,
  userName = false,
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
  const [widths, setWidths] = useState({ header: 0, leading: 0, trailing: 0 });
  const measure = (part: keyof typeof widths) => ({ nativeEvent }: LayoutChangeEvent) => {
    const width = nativeEvent.layout.width;
    setWidths((current) => (current[part] === width ? current : { ...current, [part]: width }));
  };
  const textStyle = [styles.title, { color: theme.textPrimary }];
  const { natural, word, probe } = useForgeTitleWidths(title, textStyle);
  const room = widths.header - 2 * horizontalInset - widths.leading - widths.trailing - 2 * GAP;
  const fit = fitForgeTitle(word, widths.header > 0 ? room : 0, userName ? 0 : natural);
  const stacked = fit.overflows;
  const heading = <Text style={[textStyle, fit.style]}>{title}</Text>;
  return (
    <ForgeBottomSheetDragArea>
    <View testID={testID} onLayout={measure('header')} style={[styles.header, { paddingHorizontal: horizontalInset }]}>
      {probe}
      <View style={styles.row}>
        <View onLayout={measure('leading')} style={styles.side}>
          {closePosition === 'left' && onClose ? (
            <SheetCloseButton
              accessibilityLabel={closeAccessibilityLabel ?? t('common.closeNamed', { name: title })}
              onPress={onClose}
            />
          ) : null}
          {leading}
        </View>
        {stacked ? <View style={styles.spacer} /> : (
          <ForgeHeaderTitleArea natural={natural} balance={widths.leading - widths.trailing} style={styles.titleArea}>
            {heading}
          </ForgeHeaderTitleArea>
        )}
        <View onLayout={measure('trailing')} style={styles.side}>
          {trailing}
          {closePosition === 'right' && onClose ? (
            <SheetCloseButton
              accessibilityLabel={closeAccessibilityLabel ?? t('common.closeNamed', { name: title })}
              onPress={onClose}
            />
          ) : null}
        </View>
      </View>
      {stacked ? <View style={styles.titleArea}>{heading}</View> : null}
    </View>
    </ForgeBottomSheetDragArea>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: scaleUI(56),
    paddingVertical: Math.max(0, (scaleUI(56) - 44) / 2),
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: GAP, minHeight: 44 },
  side: { flexDirection: 'row', alignItems: 'center', gap: scaleUI(8) },
  spacer: { flex: 1 },
  // Room above (the drag handle) and below for a title on two lines; one line stays within the controls.
  titleArea: { paddingVertical: scaleUI(4) },
  title: { ...typeScale.headerTitle, textAlign: 'center' },
});
