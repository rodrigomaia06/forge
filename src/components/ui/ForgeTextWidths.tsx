/**
 * One-line widths of strings, for layouts that must choose by the length of a translation (header
 * titles, segmented switches). The widths come from a hidden copy that is removed once all are measured.
 */
import React, { useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type StyleProp, type TextStyle } from 'react-native';

import { ForgeText as Text } from './ForgeText';

/** `widths[i]` belongs to `texts[i]` and is 0 until measured. Render `probe` anywhere in the layout. */
export function useForgeTextWidths(texts: readonly string[], style: StyleProp<TextStyle>) {
  const { fontScale } = useWindowDimensions();
  const key = [fontScale, ...texts].join('\n');
  const [measured, setMeasured] = useState<{ key: string; widths: number[] }>({ key: '', widths: [] });
  const widths = texts.map((_, index) => (measured.key === key ? measured.widths[index] : 0) || 0);
  const probe = widths.every(Boolean) ? null : (
    <View key={key} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden style={styles.probe}>
      <View style={styles.room}>
        {texts.map((text, index) => (
          <Text
            key={index}
            style={style}
            onLayout={(event) => {
              const width = event.nativeEvent.layout.width;
              setMeasured((previous) => {
                const next = previous.key === key ? [...previous.widths] : [];
                next[index] = width;
                return { key, widths: next };
              });
            }}
          >
            {/* Invisible joiners keep the passing copy from being found as the text itself. */}
            {[...text].join('\u2060')}
          </Text>
        ))}
      </View>
    </View>
  );
  return { widths, probe };
}

const styles = StyleSheet.create({
  probe: { position: 'absolute', width: 0, height: 0, overflow: 'hidden', opacity: 0 },
  room: { width: 4000, alignItems: 'flex-start' },
});
