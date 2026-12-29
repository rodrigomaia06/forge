import { useT } from '../../state/LanguageContext';
import { scaleUI } from '../../theme/scale';
import { centeredPressFeedback, ForgePressable as Pressable } from './ForgePressable';
import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { typeScale } from '../../theme/tokens';
import { ForgeTextInput } from './ForgeText';
import { Icon } from './Icon';

/** A non-selecting query field for Forge choice lists and catalogue search. */
export function ForgeSearchField({
  value,
  onChangeText,
  accessibilityLabel,
  placeholder,
  autoFocus = false,
  compact = false,
  clearAccessibilityLabel,
  style,
  testID,
}: {
  value: string;
  onChangeText: (value: string) => void;
  accessibilityLabel: string;
  placeholder?: string;
  autoFocus?: boolean;
  compact?: boolean;
  clearAccessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  return (
    <View style={[styles.field, compact && styles.compactField, style]}>
      <Icon name="search" size={compact ? 22 : 19} color={theme.slate} />
      <ForgeTextInput
        testID={testID}
        autoFocus={autoFocus}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        accessibilityLabel={accessibilityLabel}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder ?? t('common.search')}
        placeholderTextColor={theme.muted}
        style={[styles.input, compact && styles.compactInput]}
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={clearAccessibilityLabel ?? t('common.clearSearch')}
          pressFeedbackStyle={centeredPressFeedback(scaleUI(28), scaleUI(14))}
          onPress={() => onChangeText('')}
          hitSlop={compact ? 8 : 14}
          style={compact ? styles.compactClear : undefined}
        >
          <Icon name="close" size={compact ? 16 : 18} color={theme.slate} />
        </Pressable>
      ) : null}
    </View>
  );
}

const createStyles = (theme: ReturnType<typeof useForgeTheme>) => StyleSheet.create({
  field: {
    minHeight: 52,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 16,
    // Dark is the reference (unchanged): the `input` tone. Light uses an elevated
    // fill so the field reads on the page/base surface (its `input` sat on the page).
    backgroundColor: theme.colorScheme === 'light' ? theme.surfaceElevated : theme.input,
  },
  compactField: {
    minHeight: 42,
    paddingHorizontal: 12,
    gap: 8,
    borderRadius: 12,
    borderWidth: theme.colorScheme === 'light' ? 1 : 0,
    backgroundColor: theme.colorScheme === 'light' ? theme.surfaceElevated : theme.surfaceMuted,
  },
  compactInput: { minHeight: 40, paddingVertical: 0, ...typeScale.label },
  compactClear: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
  },
  input: {
    flex: 1,
    minWidth: 0,
    color: theme.textPrimary,
    ...typeScale.body,
    // A placeholder longer than the field ends in an ellipsis; iOS does this itself.
    ...(Platform.OS === 'web' ? { textOverflow: 'ellipsis' } as TextStyle : {}),
  },
});
