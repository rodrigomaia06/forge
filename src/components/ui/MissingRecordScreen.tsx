import React from 'react';
import { StyleSheet, View } from 'react-native';

import { useT } from '../../state/LanguageContext';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { typeScale } from '../../theme/tokens';
import { scaleUI } from '../../theme/scale';
import type { ForgeTheme } from '../../types';
import { AppScreen } from './AppScreen';
import { Button } from './Button';
import { ForgeText as Text } from './ForgeText';
import { ForgeBackButton } from './HeaderAction';

/**
 * Shown when a route points at a record that no longer exists (a deleted routine or
 * workout): a header Back, the message and a Back action, never a blank screen.
 */
export function MissingRecordScreen({
  title,
  backLabel,
  onBack,
}: {
  title: string;
  /** Destination name in the interface language, e.g. `Plans`; used for "Back to Plans". */
  backLabel: string;
  onBack: () => void;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const back = t('common.backTo', { destination: backLabel });
  return (
    <AppScreen backgroundColor={theme.background}>
      <View style={styles.header}>
        <ForgeBackButton accessibilityLabel={back} onPress={onBack} />
      </View>
      <View style={styles.center}>
        <Text style={styles.title}>{title}</Text>
        <Button label={back} onPress={onBack} theme={theme} />
      </View>
    </AppScreen>
  );
}

const createStyles = (theme: ForgeTheme) =>
  StyleSheet.create({
    header: { minHeight: 70, justifyContent: 'center', paddingHorizontal: scaleUI(20), paddingVertical: scaleUI(12) },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingBottom: 70 },
    title: { color: theme.ink, ...typeScale.sectionTitle },
  });
