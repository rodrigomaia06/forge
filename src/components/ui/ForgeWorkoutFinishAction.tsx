import React from 'react';
import { useT } from '../../state/LanguageContext';
import { scaleUI } from '../../theme/scale';
import { HeaderAction } from './HeaderAction';

export function ForgeWorkoutFinishAction({
  accessibilityLabel,
  onPress,
  disabled,
  loading,
}: {
  accessibilityLabel?: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  const t = useT();
  return (
    <HeaderAction
      accessibilityLabel={accessibilityLabel ?? t('common.finishWorkout')}
      icon="check"
      iconSize={24}
      iconOnly
      variant="primary"
      haptic="none"
      disabled={disabled}
      loading={loading}
      onPress={onPress}
      style={{
        zIndex: 1,
        width: scaleUI(72),
        minWidth: scaleUI(72),
        paddingHorizontal: 0,
        borderRadius: scaleUI(22),
      }}
    />
  );
}
