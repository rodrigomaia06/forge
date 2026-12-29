import React, { useState } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';

import { ForgeText as Text } from '../../components/ui';

/**
 * One width for the label column of a bar list: the longest label shown, never below `min`. Render `probe`
 * inside the list and cap the label with a `maxWidth`, so longer names wrap at words and the bars stay aligned.
 */
export function useLabelColumn(labels: string[], textStyle: StyleProp<TextStyle>, min: number) {
  const [measured, setMeasured] = useState(0);
  const probe = (
    <View
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.probe}
      // One point of slack: a rounded-down width would wrap the longest label.
      onLayout={(event) => setMeasured(Math.ceil(event.nativeEvent.layout.width) + 1)}
    >
      {labels.map((label, index) => <Text key={index} style={textStyle}>{label}</Text>)}
    </View>
  );
  return { width: Math.max(min, measured), probe };
}

const styles = StyleSheet.create({
  probe: { position: 'absolute', left: 0, top: 0, opacity: 0, alignItems: 'flex-start' },
});
