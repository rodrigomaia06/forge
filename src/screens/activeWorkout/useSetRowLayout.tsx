import React, { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { ForgeText } from '../../components/ui/ForgeText';
import { typeScale } from '../../theme/tokens';
import { scaleUI } from '../../theme/scale';
import { localNumbers } from '../../utils/numberFormat';

/** One measurement column of a set table: its header, its texts and its resting width. */
export type SetColumn = { header: string; values: string[]; baseWidth: number };

export type SetRowLayout = {
  /** Rows reflow to labelled lines. */
  stacked: boolean;
  /** Width of each measurement column: its base, or wider so that its texts stay whole. */
  widths: number[];
};

/** Localizes "42.195 km × 3:30:00", which may then wrap only before a "×". */
export function previousText(summary: string): string {
  return localNumbers(summary).replace(/× /g, '×\u00a0');
}

/**
 * Measures scaled text rather than approximating the platform's font curve. A table passes
 * all its texts, so its header and every row share one layout.
 */
export function useSetRowLayout(columns: SetColumn[], previous?: string[], check = true) {
  const [width, setWidth] = useState(0);
  const [measured, setMeasured] = useState<Record<string, number>>({});
  const measure = (key: string) => (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.width;
    setMeasured((current) => current[key] === next ? current : { ...current, [key]: next });
  };
  const gap = scaleUI(6);
  const cell = Math.max(scaleUI(60), (measured.sample ?? 0) + scaleUI(12));
  // The number badge and, where sets are completed, the check.
  const fixed = 46 + (check ? 44 + gap : 0) + (columns.length + 1) * gap;
  const previousWidth = previous ? measured.previous ?? 0 : 0;
  const reserved = (widths: number[]) => fixed
    + widths.reduce((sum, value, index) => sum + (value > columns[index].baseWidth ? value : cell), 0)
    + (previous ? cell : 0);
  const fits = (widths: number[]) => reserved(widths) <= width
    && fixed + widths.reduce((sum, value) => sum + value, 0) + previousWidth <= width;
  // Never narrower than the longest word of the header, which would break inside.
  const valueWidths = columns.map((column, index) => Math.max(column.baseWidth, (measured[`values${index}`] ?? 0) + 8, Math.ceil(measured[`word${index}`] ?? 0)));
  const headerWidths = valueWidths.map((value, index) => Math.max(value, measured[`header${index}`] ?? 0));
  // A column also widens for its header ("Assisted kg") while the row still has the room.
  const widths = width > 0 && fits(headerWidths) ? headerWidths : valueWidths;
  const stacked = width > 0 && !fits(widths);
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);
  const group = (key: string, texts: string[], style: object) => (
    <View key={key} onLayout={measure(key)}>
      {[...new Set(texts)].map((text) => <ForgeText key={text} style={style}>{text}</ForgeText>)}
    </View>
  );
  const probe = <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden style={styles.probeClip}>
    <View style={styles.probe}>
      {group('sample', ['0000.0'], typeScale.body)}
      {/* The widest part of any previous value, between its allowed breaks. */}
      {previous ? group('previous', previous.flatMap((text) => previousText(text).split(' ')), typeScale.body) : null}
      {columns.map((column, index) => (
        <React.Fragment key={index}>
          {group(`values${index}`, column.values, typeScale.body)}
          {group(`header${index}`, [column.header], typeScale.label)}
          {group(`word${index}`, column.header.split(' '), typeScale.label)}
        </React.Fragment>
      ))}
    </View>
  </View>;
  return { stacked, widths, onLayout, probe };
}
const styles = StyleSheet.create({
  // A zero-size clip keeps the unconstrained copies from widening the page.
  probeClip: { position: 'absolute', top: 0, left: 0, width: 0, height: 0, overflow: 'hidden', opacity: 0 },
  probe: { width: 10000, alignItems: 'flex-start' },
});
