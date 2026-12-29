import React from 'react';
import {
  StyleSheet,
  Platform,
  Text as NativeText,
  TextInput as NativeTextInput,
  type TextInputProps,
  type TextProps,
  type TextStyle,
} from 'react-native';

import { maxFontSizeMultiplier } from '../../theme/tokens';
import { useForgeTheme } from '../../theme/ThemeProvider';

// Android adds extra vertical padding around glyphs (`includeFontPadding`) that
// iOS does not, which makes text sit taller and off-centre in fixed-height rows
// and inputs. Disabling it is a no-op on iOS and makes Android match the iOS
// metrics the layouts are tuned for.
const androidText = StyleSheet.create({ base: { includeFontPadding: false } });

// Centred text on several lines never leaves one word alone on the last: each platform has its own switch.
const prettyWeb = Platform.OS === 'web' ? ({ textWrapStyle: 'pretty' } as unknown as TextStyle) : null;

/** Shared text primitives follow the complete system text-size preference. */
export function ForgeText({ maxFontSizeMultiplier: _max, style, ...props }: TextProps) {
  const centred = StyleSheet.flatten(style)?.textAlign === 'center';
  return (
    <NativeText
      {...(centred ? { textBreakStrategy: 'balanced', lineBreakStrategyIOS: 'push-out' } : null)}
      {...props}
      style={[androidText.base, centred && prettyWeb, style]}
      allowFontScaling
      maxFontSizeMultiplier={maxFontSizeMultiplier}
    />
  );
}

export const ForgeTextInput = React.forwardRef<
  NativeTextInput,
  TextInputProps & { lockCursorToEnd?: boolean }
>(
  (
    { maxFontSizeMultiplier: _max, keyboardAppearance, style, lockCursorToEnd = false, ...props },
    ref,
  ) => {
    const theme = useForgeTheme();
    const inputRef = React.useRef<NativeTextInput>(null);
    React.useImperativeHandle(ref, () => inputRef.current!);
    const numeric =
      [
        'decimal-pad',
        'number-pad',
        'numeric',
        'phone-pad',
        'numbers-and-punctuation',
        'ascii-capable-number-pad',
      ].includes(props.keyboardType ?? '') ||
      props.inputMode === 'numeric' ||
      props.inputMode === 'decimal';
    const end = props.value?.length ?? 0;
    const endSelection = React.useMemo(() => ({ start: end, end }), [end]);
    return (
      <NativeTextInput
        ref={inputRef}
        {...props}
        hitSlop={props.hitSlop ?? (numeric ? { top: 4, bottom: 4 } : undefined)}
        autoCorrect={props.autoCorrect ?? !numeric}
        spellCheck={props.spellCheck ?? props.autoCorrect ?? !numeric}
        autoComplete={props.autoComplete ?? 'off'}
        textContentType={props.textContentType ?? 'none'}
        returnKeyType={props.returnKeyType ?? (props.multiline ? undefined : 'done')}
        selection={lockCursorToEnd ? endSelection : props.selection}
        onSelectionChange={(event) => {
          // Keep the insertion caret at the end. A deliberate text selection
          // still permits replacing/clearing the value from a hardware keyboard.
          if (
            lockCursorToEnd &&
            event.nativeEvent.selection.start === event.nativeEvent.selection.end &&
            event.nativeEvent.selection.end !== end
          ) {
            if (Platform.OS === 'web') {
              (inputRef.current as unknown as HTMLInputElement | null)?.setSelectionRange(end, end);
            } else {
              inputRef.current?.setNativeProps({ selection: { start: end, end } });
            }
          }
          props.onSelectionChange?.(event);
        }}
        style={[androidText.base, style]}
        keyboardAppearance={keyboardAppearance ?? theme.colorScheme}
        allowFontScaling
        maxFontSizeMultiplier={maxFontSizeMultiplier}
      />
    );
  },
);

ForgeTextInput.displayName = 'ForgeTextInput';
