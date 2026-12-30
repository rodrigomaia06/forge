import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useT } from '../../state/LanguageContext';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { typeScale } from '../../theme/tokens';
import type { ForgeTheme } from '../../types';
import { ForgeConfirmationDialog } from './ForgeConfirmationDialog';
import { resolveForgeControlFill, useForgeControlSurface } from './ForgeControlSurface';
import { ForgePressable as Pressable } from './ForgePressable';
import { ForgeText as Text } from './ForgeText';
import { lightHaptic } from './haptics';
import { Icon } from './Icon';
import { pressedFeedback } from './pressFeedback';

/** The (i) beside a heading: a short, non-essential explanation, shown in a one-button dialog only when asked for. */
export function ForgeInfoButton({
  title,
  info,
  style,
}: {
  /** What it explains: the dialog's title, and "About {title}" for screen readers. */
  title: string;
  /** One paragraph, or a list of points. */
  info: string | readonly string[];
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const surface = useForgeControlSurface();
  const [open, setOpen] = React.useState(false);
  const t = useT();
  const close = () => setOpen(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.aboutNamed', { name: title })}
        hitSlop={8}
        onPress={() => { lightHaptic(); setOpen(true); }}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: resolveForgeControlFill(theme, surface) },
          style,
          pressed && pressedFeedback,
        ]}
      >
        <Icon name="info" size={17} color={theme.textSecondary} />
      </Pressable>
      <ForgeConfirmationDialog
        visible={open}
        title={title}
        message={typeof info === 'string' ? info : undefined}
        cancelLabel={t('common.ok')}
        confirmLabel={t('common.ok')}
        confirmTone="neutral"
        showCancel={false}
        onCancel={close}
        onConfirm={close}
      >
        {typeof info === 'string' ? null : (
          <View style={styles.list}>
            {info.map((point) => (
              <View key={point} style={styles.point}>
                <Text style={[styles.bullet, { color: theme.textSecondary }]}>•</Text>
                <Text style={[styles.text, { color: theme.slate }]}>{point}</Text>
              </View>
            ))}
          </View>
        )}
      </ForgeConfirmationDialog>
    </>
  );
}

const createStyles = (_theme: ForgeTheme) => StyleSheet.create({
  button: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  list: { marginTop: 10, gap: 6, alignSelf: 'stretch' },
  point: { flexDirection: 'row', gap: 8 },
  bullet: { ...typeScale.body },
  text: { ...typeScale.body, flex: 1 },
});
