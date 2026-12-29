import { useT } from '../../state/LanguageContext';
import { ForgePressable as Pressable } from '../../components/ui/ForgePressable';
import React from 'react';
import {
  StyleSheet,
  View,
  type AccessibilityRole,
  type AccessibilityState,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import {
  ForgeCard,
  ForgeConfirmationDialog,
  ForgeText as Text,
  ForgeEntityName,
  Icon,
  lightHaptic,
  pressedFeedback,
  selectionHaptic,
} from '../../components/ui';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { typeScale } from '../../theme/tokens';
import type { IconName } from '../../types';

export const settingsLayout = {
  screenPadding: 20,
  contentTop: 20,
  contentBottom: 40,
  sectionGap: 20,
  listGap: 14,
} as const;

type SettingsHaptic = 'light' | 'selection' | 'none';

interface SettingsRowProps {
  title: string;
  subtitle?: string;
  icon?: IconName;
  iconColor?: string;
  iconBackgroundColor?: string;
  iconSize?: number;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  disclosure?: boolean;
  destructive?: boolean;
  showDivider?: boolean;
  onPress?: () => void;
  haptic?: SettingsHaptic;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  /** Tint the row's background on press (a lighter overlay) instead of the
   * default opacity dim — for rows that sit on their own card surface. */
  pressTintColor?: string;
}

export function SettingsRow({
  title,
  subtitle,
  icon,
  iconColor,
  iconBackgroundColor,
  iconSize = 22,
  leading,
  trailing,
  disclosure = false,
  destructive = false,
  showDivider = false,
  onPress,
  haptic = 'light',
  disabled = false,
  accessibilityLabel = title,
  accessibilityRole = onPress ? 'button' : undefined,
  accessibilityState,
  testID,
  style,
  pressTintColor,
}: SettingsRowProps) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const hasLeading = Boolean(leading || icon);
  const Title = ForgeEntityName;
  const content = (
    <>
      {leading ??
        (icon ? (
          iconBackgroundColor ? (
            <View style={[styles.iconFrame, { backgroundColor: iconBackgroundColor }]}>
              <Icon name={icon} size={iconSize} color={iconColor ?? theme.textPrimary} />
            </View>
          ) : (
            <View style={styles.iconSlot}>
              <Icon name={icon} size={iconSize} color={iconColor ?? theme.textPrimary} />
            </View>
          )
        ) : null)}
      <View style={styles.copy}>
        <Title
          testID={testID ? `${testID}-title` : undefined}
          style={[styles.title, { color: destructive ? theme.textDestructive : theme.textPrimary }]}
        >
          {title}
        </Title>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
      {disclosure ? <Icon name="chevron-forward" size={18} color={theme.textSecondary} /> : null}
      {showDivider ? (
        <View
          style={[
            styles.divider,
            styles.pointerEventsNone,
            hasLeading && (iconBackgroundColor ? styles.framedDivider : styles.leadingDivider),
            { backgroundColor: theme.divider },
          ]}
        />
      ) : null}
    </>
  );

  if (!onPress) {
    return (
      <View testID={testID} style={[styles.row, subtitle && styles.supportingRow, style]}>
        {content}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ ...accessibilityState, disabled }}
      disabled={disabled}
      testID={testID}
      // Let vertical drag recognition win before a full row looks selected.
      unstable_pressDelay={80}
      onPress={() => {
        if (haptic === 'light') lightHaptic();
        if (haptic === 'selection') selectionHaptic();
        onPress();
      }}
      style={({ pressed }) => [
        styles.row,
        subtitle && styles.supportingRow,
        style,
        pressed && (pressTintColor ? { backgroundColor: pressTintColor } : pressedFeedback),
      ]}
    >
      {content}
    </Pressable>
  );
}

export function SettingsSection({
  title,
  icon,
  footer,
  info,
  children,
  style,
  cardStyle,
}: {
  title?: string;
  icon?: IconName;
  footer?: string;
  /** Longer, non-essential explanation shown behind an (i) button instead of an
   * always-on footer, so the screen stays uncluttered. */
  info?: string | readonly string[];
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  cardStyle?: StyleProp<ViewStyle>;
}) {
  const theme = useForgeTheme();
  const styles = useThemedStyles(createStyles);
  const [infoOpen, setInfoOpen] = React.useState(false);
  const t = useT();
  return (
    <View style={[styles.section, style]}>
      {title ? (
        <View style={styles.sectionHeader}>
          <View style={styles.sectionHeaderTitle}>
            {icon ? <Icon name={icon} size={20} color={theme.textSecondary} /> : null}
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>{title}</Text>
          </View>
          {info ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.aboutNamed', { name: title })}
              hitSlop={8}
              onPress={() => { lightHaptic(); setInfoOpen(true); }}
              style={({ pressed }) => [styles.sectionInfoButton, pressed && pressedFeedback]}
            >
              <Icon name="info" size={17} color={theme.textSecondary} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <ForgeCard variant="base" style={cardStyle}>
        {children}
      </ForgeCard>
      {footer ? (
        <Text style={[styles.footer, { color: theme.textSecondary }]}>{footer}</Text>
      ) : null}
      {info ? (
        <ForgeConfirmationDialog
          visible={infoOpen}
          title={title ?? t('common.details')}
          message={typeof info === 'string' ? info : undefined}
          cancelLabel={t('common.ok')}
          confirmLabel={t('common.ok')}
          confirmTone="neutral"
          showCancel={false}
          onCancel={() => setInfoOpen(false)}
          onConfirm={() => setInfoOpen(false)}
        >
          {typeof info === 'string' ? null : (
            <View style={styles.infoList}>
              {info.map((point) => (
                <View key={point} style={styles.infoPoint}>
                  <Text style={[styles.infoBullet, { color: theme.textSecondary }]}>•</Text>
                  <Text style={[styles.infoText, { color: theme.slate }]}>{point}</Text>
                </View>
              ))}
            </View>
          )}
        </ForgeConfirmationDialog>
      ) : null}
    </View>
  );
}

const createStyles = (theme: import('../../types').ForgeTheme) =>
  StyleSheet.create({
    row: {
      minHeight: 56,
      paddingVertical: 8,
      paddingHorizontal: 18,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    supportingRow: { minHeight: 68, paddingVertical: 10 },
    iconSlot: { width: 24, alignItems: 'center', justifyContent: 'center' },
    iconFrame: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    copy: { flex: 1, minWidth: 0, justifyContent: 'center' },
    title: { ...typeScale.cardTitle, color: theme.ink },
    subtitle: { ...typeScale.supporting, color: theme.slate, marginTop: 1 },
    divider: {
      position: 'absolute',
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.divider,
      right: 18,
      bottom: 0,
      left: 18,
    },
    pointerEventsNone: { pointerEvents: 'none' },
    leadingDivider: { left: 54 },
    framedDivider: { left: 70 },
    section: { gap: 8 },
    sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginLeft: 6, marginRight: 6, marginBottom: 2 },
    sectionHeaderTitle: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, minWidth: 0 },
    sectionInfoButton: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      // Borderless in both themes; use the raised-control surface (lighter than the
      // page) so the circle reads on the light background, not just in Dark (design.md).
      backgroundColor: theme.colorScheme === 'dark' ? theme.surfaceMuted : theme.surfaceElevated,
      borderWidth: 0,
    },
    sectionTitle: { ...typeScale.sectionTitle },
    footer: { ...typeScale.caption, paddingHorizontal: 6 },
    infoList: { marginTop: 10, gap: 6, alignSelf: 'stretch' },
    infoPoint: { flexDirection: 'row', gap: 8 },
    infoBullet: { ...typeScale.body },
    infoText: { ...typeScale.body, flex: 1 },
  });
