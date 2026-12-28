import React from 'react';
import { View } from 'react-native';

import { useT } from '../../state/LanguageContext';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { scaleUI } from '../../theme/scale';
import { Icon } from './Icon';

/**
 * The shared unilateral marker: a rounded boxed "U" that reads as "complete one
 * side at a time" without a language label. Used on the live-workout exercise
 * header and the exercise-library detail so the two stay consistent.
 */
export function UnilateralBadge({ size = scaleUI(19), color }: { size?: number; color?: string }) {
  const theme = useForgeTheme();
  const t = useT();
  return (
    <View accessible accessibilityLabel={t('common.unilateralHint')}>
      <Icon name="square-rounded-letter-u" size={size} color={color ?? theme.slate} />
    </View>
  );
}
