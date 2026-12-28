import { midSentence } from '../../i18n/translate';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '../../state/LanguageContext';
import { REST_DURATION_OPTIONS } from '../../domain/rest/restDurationOptions';
import { ForgeBottomSheet, ForgeBottomSheetHandle } from './ForgeBottomSheet';
import { ForgeSheetHeader } from './ForgeSheetHeader';
import { ForgeWheelColumn } from './ForgeWheelColumn';

/** mm:ss for a duration in seconds. */
export function formatDurationValue(seconds: number): string {
  const absolute = Math.abs(seconds);
  return `${String(Math.floor(absolute / 60)).padStart(2, '0')}:${String(absolute % 60).padStart(2, '0')}`;
}

/**
 * The rest-duration picker: the shared Forge wheel bound to the rest options.
 * Used by the rest-timer overlay, the rest override sheets, and the rest-time
 * settings sheet so every duration is picked one way.
 */
export function ForgeDurationWheel({
  selectedDuration,
  onSelect,
  options = REST_DURATION_OPTIONS as readonly number[],
}: {
  selectedDuration: number;
  onSelect: (duration: number) => void;
  options?: readonly number[];
}) {
  const t = useT();
  return (
    <View style={styles.wheel}>
      <ForgeWheelColumn
        options={options}
        selectedValue={selectedDuration}
        onSelect={onSelect}
        formatValue={formatDurationValue}
        accessibilityLabel={(value) => t('common.restDurationValue', { duration: formatDurationValue(value) })}
      />
    </View>
  );
}

/** A Forge bottom sheet that presents the duration wheel as a standalone picker. */
export function ForgeRestDurationSheet({
  visible,
  onClose,
  title,
  selectedDuration,
  onSelect,
  testID = 'rest-duration-sheet',
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  selectedDuration: number;
  onSelect: (duration: number) => void;
  testID?: string;
}) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const closeLabel = t('common.closePicker', { name: midSentence(title) });
  return (
    <ForgeBottomSheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={closeLabel}
      testID={testID}
      initialOffset={420}
    >
      {(close) => (
        <View testID={`${testID}-surface`} style={[sheetStyles.sheet, { paddingBottom: Math.max(insets.bottom, 24) }]}>
          <ForgeBottomSheetHandle />
          <ForgeSheetHeader title={title} titleInset={50} onClose={close} closeAccessibilityLabel={closeLabel} />
          <ForgeDurationWheel selectedDuration={selectedDuration} onSelect={onSelect} />
        </View>
      )}
    </ForgeBottomSheet>
  );
}

const sheetStyles = StyleSheet.create({
  // A defined minimum height gives the wheel a stable frame from the first
  // render (matching the rest-timer sheet), so it positions on the selected
  // row rather than measuring mid-entrance.
  sheet: { paddingHorizontal: 16, minHeight: 440 },
});

const styles = StyleSheet.create({
  // A little breathing room below the wheel so the last row never sits flush
  // against the sheet's bottom edge.
  wheel: { flexShrink: 0, marginTop: 8, marginBottom: 16, marginHorizontal: 20 },
});
