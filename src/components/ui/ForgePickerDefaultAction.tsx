import React from 'react';
import { useT } from '../../state/LanguageContext';
import type { IconName } from '../../types';
import { HeaderAction } from './HeaderAction';

export function ForgePickerDefaultAction({
  accessibilityLabel,
  icon,
  onPress,
  haptic,
}: {
  accessibilityLabel: string;
  icon: IconName;
  onPress: () => void;
  haptic?: 'none' | 'light' | 'medium';
}) {
  const t = useT();
  return (
    <HeaderAction
      accessibilityLabel={accessibilityLabel}
      label={t('common.defaultAction')}
      icon={icon}
      variant="secondary"
      haptic={haptic}
      onPress={onPress}
      style={{
        paddingHorizontal: 14,
      }}
    />
  );
}
