import React, { useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type StyleProp, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ForgeEntityName } from './ForgeEntityName';
import { fitForgeTitle, ForgeHeaderTitleArea, useForgeTitleWidths } from './ForgeHeaderTitle';
import { typeScale } from '../../theme/tokens';
import { scaleUI } from '../../theme/scale';
import { useForgeTheme } from '../../theme/ThemeProvider';

/** The lines a title may stand in between the header controls. */
const HEADER_LINES = 3;

/**
 * Keeps controls reachable when a full title would dominate the header: it then moves below them.
 * `balance`: see `ForgeHeaderTitleArea`; screens pass it instead of an empty spacer beside the title.
 * `appTitle` marks a title Forge wrote ("Edit routine"), which may step down to stay on one line.
 */
export function useForgeDetailHeading(name: string, testID?: string, style?: StyleProp<TextStyle>, balance = 0, appTitle = false) {
  const theme = useForgeTheme();
  const { height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [measured, setMeasured] = useState({ name: '', height: 0 });
  const titleStyle = [typeScale.headerTitle, { color: theme.textPrimary, textAlign: 'center' as const }, style];
  const tall = measured.name === name && measured.height > Math.min(
    (height - insets.top - insets.bottom) * 0.4,
    // Half a line of slack over the last allowed one.
    (StyleSheet.flatten(titleStyle).lineHeight ?? typeScale.headerTitle.lineHeight) * (HEADER_LINES + 0.5) * fontScale,
  );
  const { natural, word, probe } = useForgeTitleWidths(name, titleStyle);
  const [room, setRoom] = useState(0);
  const fit = fitForgeTitle(word, room, appTitle ? natural : 0);
  // A word the header cannot hold moves the title below it, where it has the whole screen.
  const below = tall || fit.overflows;
  const headerTitle = <ForgeHeaderTitleArea natural={natural} balance={balance} onRoom={setRoom} style={styles.headerTitle}>
    {probe}
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden style={styles.measurement}>
      <ForgeEntityName style={titleStyle} onLayout={event => {
        const next = event.nativeEvent.layout.height;
        setMeasured(current => current.name === name && current.height === next ? current : { name, height: next });
      }}>{name}</ForgeEntityName>
    </View>
    {!below ? <ForgeEntityName testID={testID} accessibilityRole="header" style={[titleStyle, fit.style]}>{name}</ForgeEntityName> : null}
  </ForgeHeaderTitleArea>;
  const contentTitle = below ? <ForgeEntityName testID={testID} accessibilityRole="header" style={[titleStyle, styles.contentTitle]}>{name}</ForgeEntityName> : null;
  return { headerTitle, contentTitle };
}

const styles = StyleSheet.create({
  headerTitle: { minHeight: 44 },
  measurement: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 },
  contentTitle: { paddingVertical: scaleUI(12) },
});
