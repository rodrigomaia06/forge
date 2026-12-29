/**
 * Titles that sit between header controls (sheet, detail and editor headers). A title is centred on the
 * header while it fits centred on one line; a longer one takes all the room between the real controls
 * before it wraps, so an empty side is never reserved against it; see `useForgeTextWidths`. An app-written
 * title steps down a little to stay on one line before it wraps; a user's name only wraps. Neither breaks
 * inside a word: it steps down, and past that the header gives it its own line.
 */
import React, { useState } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { useForgeTextWidths } from './ForgeTextWidths';

import { typeScale } from '../../theme/tokens';

/** The smallest step a header title takes, to stay on one line or to keep its longest word whole. */
const MIN_TITLE_SCALE = 0.8;

/**
 * How a title fits `room`: `style` is the smaller size to add (or null). `natural` is the one-line width
 * of an app-written title and 0 for a user's name. `word` is the width of the longest word; `overflows`
 * says that it is too wide even at the smallest step, so the title needs its own line.
 */
export function fitForgeTitle(word: number, room: number, natural = 0) {
  if (room <= 0) return { style: null, overflows: false };
  const { fontSize, lineHeight } = typeScale.headerTitle;
  // Half a point under the exact ratio, so that rounding in the text engine cannot wrap the line.
  const sizeFor = (width: number) => Math.floor(fontSize * ((room - 1) / width) * 2) / 2;
  const smallest = fontSize * MIN_TITLE_SCALE;
  const at = (size: number) => ({ style: { fontSize: size, lineHeight: Math.round((lineHeight * size) / fontSize) }, overflows: false });
  if (natural > room && sizeFor(natural) >= smallest) return at(sizeFor(natural));
  if (word <= room + 0.5) return { style: null, overflows: false };
  return sizeFor(word) >= smallest ? at(sizeFor(word)) : { style: null, overflows: true };
}

/** One-line width of `text` and width of its longest word, in `style`; both 0 until measured. */
export function useForgeTitleWidths(text: string, style: StyleProp<TextStyle>) {
  const { widths: [natural = 0, ...words], probe } = useForgeTextWidths([text, ...text.split(/[ \n]+/)].filter(Boolean), style);
  return { natural, word: Math.max(0, ...words), probe };
}

/**
 * The flexible middle of a header row. `balance` is the room taken on the leading side minus the room
 * taken on the trailing side: it pads the narrower side, centring the title on the header, as long as
 * the title fits one line that way.
 */
export function ForgeHeaderTitleArea({
  natural,
  balance = 0,
  onRoom,
  style,
  testID,
  children,
}: {
  natural: number;
  balance?: number;
  /** The width left for the title, for callers that fit its longest word with `fitForgeTitle`. */
  onRoom?: (width: number) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: React.ReactNode;
}) {
  const [width, setWidth] = useState(0);
  const centred = !width || natural + 1 <= width - Math.abs(balance);
  return (
    <View
      testID={testID}
      onLayout={(event) => {
        setWidth(event.nativeEvent.layout.width);
        onRoom?.(event.nativeEvent.layout.width);
      }}
      style={[
        styles.area,
        style,
        centred && { paddingLeft: Math.max(0, -balance), paddingRight: Math.max(0, balance) },
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  area: { flex: 1, minWidth: 0, justifyContent: 'center' },
});
