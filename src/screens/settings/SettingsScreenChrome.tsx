import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useT } from '../../state/LanguageContext';
import { ForgeBackButton, HeaderEdge, ForgeText as Text } from '../../components/ui';
import { fitForgeTitle, ForgeHeaderTitleArea, useForgeTitleWidths } from '../../components/ui/ForgeHeaderTitle';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { typeScale } from '../../theme/tokens';

const HEADER_GAP = 12;
const HEADER_INSET = 20;

/** Inline red alert for a settings write that storage rejected (D1: editors report inline, not in a dialog). */
export function SettingsSaveError({ visible }: { visible: boolean }) {
  const theme = useForgeTheme();
  const t = useT();
  if (!visible) return null;
  return (
    <Text accessibilityRole="alert" testID="settings-save-error" style={[typeScale.label, { color: theme.textDestructive }]}>
      {t('settings.saveFailed')}
    </Text>
  );
}

export function SettingsDetailHeader({
  title,
  navigation,
  rightAction,
  backAccessibilityLabel,
  elevated = false,
  titleContent,
  userName = false,
}: {
  title: string;
  titleContent?: React.ReactNode;
  /** The title is a name the user made: it wraps at its full size. */
  userName?: boolean;
  navigation: { goBack: () => void };
  rightAction?: React.ReactNode;
  backAccessibilityLabel?: string;
  elevated?: boolean;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const t = useT();
  const { natural, word, probe } = useForgeTitleWidths(title, styles.title);
  // A caller's own title content expects the two sides to stay equal.
  const hasAction = Boolean(rightAction || titleContent);
  const [actionWidth, setActionWidth] = useState(44);
  const [headerWidth, setHeaderWidth] = useState(0);
  const room = headerWidth - 2 * HEADER_INSET - 44 - HEADER_GAP - (hasAction ? actionWidth + HEADER_GAP : 0);
  const fit = fitForgeTitle(word, headerWidth && !titleContent ? room : 0, userName ? 0 : natural);
  const heading = (
    <Text testID="settings-detail-title" style={[styles.title, { color: theme.textPrimary }, fit.style]}>
      {title}
    </Text>
  );
  return (
    <View
      onLayout={(event) => setHeaderWidth(event.nativeEvent.layout.width)}
      style={[styles.header, fit.overflows && styles.stacked, { backgroundColor: theme.header }]}
    >
      <ForgeBackButton
        accessibilityLabel={backAccessibilityLabel ?? t('settings.backToSettings')}
        onPress={() => navigation.goBack()}
      />
      {probe}
      {titleContent ?? (fit.overflows ? <View style={styles.gap} /> : (
        <ForgeHeaderTitleArea natural={natural} balance={hasAction ? 44 - actionWidth : 44 + HEADER_GAP}>
          {heading}
        </ForgeHeaderTitleArea>
      ))}
      {hasAction ? (
        <View onLayout={(event) => setActionWidth(event.nativeEvent.layout.width)} style={styles.spacer}>{rightAction}</View>
      ) : null}
      {fit.overflows ? <View style={styles.ownLine}>{heading}</View> : null}
      {elevated ? <HeaderEdge /> : null}
    </View>
  );
}

const createStyles = (theme: import('../../types').ForgeTheme) =>
  StyleSheet.create({
    pointerEventsNone: { pointerEvents: 'none' },
    header: {
      position: 'relative',
      zIndex: 2,
      minHeight: 70,
      paddingVertical: 12,
      gap: HEADER_GAP,
      paddingHorizontal: HEADER_INSET,
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      backgroundColor: theme.background,
    },
    stacked: { flexWrap: 'wrap', rowGap: 4 },
    gap: { flex: 1 },
    ownLine: { width: '100%' },
    title: { ...typeScale.headerTitle, color: theme.ink, textAlign: 'center' },
    spacer: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  });
