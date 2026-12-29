import React, { useState } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';

import { ForgeText } from './ui/ForgeText';

/** Below this the text ellipsizes rather than becoming unreadably small. */
const MINIMUM_SCALE = 0.7;
/** Natural widths by font and text, so each distinct text is measured once. */
const naturalWidths = new Map<string, number>();

/**
 * A text that must stay on one line: a long one steps its font size down to the width it has instead of
 * wrapping, and the line height stays unchanged. It measures the natural width with a hidden copy, so the
 * same fit applies on iOS, Android and web.
 */
export function OneLineText({
  children,
  textStyle,
  testID,
}: {
  children: string;
  testID?: string;
  /** Its `fontSize` is the size used when the text fits. */
  textStyle: StyleProp<TextStyle>;
}) {
  const flat = StyleSheet.flatten(textStyle);
  const fontSize = flat?.fontSize ?? 16;
  const key = `${flat?.fontFamily ?? ''}|${fontSize}|${children}`;
  const [available, setAvailable] = useState(0);
  const [natural, setNatural] = useState(() => naturalWidths.get(key) ?? 0);
  const measured = naturalWidths.get(key) ?? natural;
  // 2% slack: letter spacing and pixel rounding do not scale with the font size.
  const scale = available > 0 && measured > available ? Math.max(MINIMUM_SCALE, (available * 0.98) / measured) : 1;
  return (
    <View style={styles.column} onLayout={(event) => setAvailable(event.nativeEvent.layout.width)}>
      <ForgeText testID={testID} numberOfLines={1} ellipsizeMode="tail" style={[textStyle, scale < 1 && { fontSize: fontSize * scale }]}>
        {children}
      </ForgeText>
      {naturalWidths.has(key) ? null : <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
        style={styles.probeClip}
      >
        <View style={styles.probeRow}>
          <ForgeText
            style={textStyle}
            onLayout={(event) => {
              naturalWidths.set(key, event.nativeEvent.layout.width);
              setNatural(event.nativeEvent.layout.width);
            }}
          >
            {children}
          </ForgeText>
        </View>
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { minWidth: 0, justifyContent: 'center' },
  // A zero-size clip keeps the unconstrained copy from widening the page.
  probeClip: { position: 'absolute', top: 0, left: 0, width: 0, height: 0, overflow: 'hidden', opacity: 0 },
  probeRow: { width: 10000, flexDirection: 'row', alignItems: 'flex-start' },
});
