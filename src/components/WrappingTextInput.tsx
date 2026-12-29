import React from 'react';
import { StyleSheet, View, type StyleProp, type TextInput, type TextInputProps, type ViewStyle } from 'react-native';

import { ForgeText, ForgeTextInput } from './ui/ForgeText';

/**
 * A one-value field that wraps instead of cutting a long value or placeholder; return still submits it
 * and closes the keyboard, and a pasted line break becomes a space. An invisible copy of the text sizes it, since a web textarea does not grow itself.
 * With `multiline` it is a free text field instead: return breaks the line and the field grows with its lines.
 * `style` styles the text and needs vertical padding that centres one line.
 */
export const WrappingTextInput = React.forwardRef<TextInput, TextInputProps & { containerStyle?: StyleProp<ViewStyle> }>(
  ({ containerStyle, style, returnKeyType = 'done', onChangeText, multiline = false, ...props }, ref) => (
    <View style={containerStyle}>
      {/* The joiner gives a trailing line break its own line. */}
      <ForgeText accessible={false} aria-hidden style={[style, styles.sizer]}>{`${props.value || props.placeholder || ''}\u200b`}</ForgeText>
      <ForgeTextInput
        ref={ref}
        {...props}
        onChangeText={(text) => onChangeText?.(multiline ? text : text.replace(/\s*[\r\n]+\s*/g, ' '))}
        multiline
        submitBehavior={multiline ? 'newline' : 'blurAndSubmit'}
        // The web build reads only this older name.
        blurOnSubmit={!multiline}
        returnKeyType={multiline ? undefined : returnKeyType}
        style={[style, styles.field]}
      />
    </View>
  ),
);
WrappingTextInput.displayName = 'WrappingTextInput';

const styles = StyleSheet.create({
  sizer: { flex: 0, opacity: 0 },
  field: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden' },
});
