/** The amber triangle of the finish summary: how many sets are incomplete plus how many values to check. */
import React from 'react';
import { View } from 'react-native';

import { ForgeText as Text, Icon } from '../../components/ui';
import { useT } from '../../state/LanguageContext';
import { scaleUI } from '../../theme/scale';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { restTimerColors, typeScale } from '../../theme/tokens';

export function FinishWarningCount({ incomplete, toCheck }: { incomplete: number; toCheck: number }) {
  const t = useT();
  const theme = useForgeTheme();
  if (!incomplete && !toCheck) return null;
  const both = incomplete > 0 && toCheck > 0;
  const lines = both
    ? [t('live.incompleteLine', { count: incomplete }), t('live.toCheckLine', { count: toCheck })]
    : [t(incomplete ? 'live.incomplete' : 'live.toCheck')];
  return (
    <View
      testID="finish-warning-count"
      accessible
      accessibilityLabel={[
        incomplete ? t('live.incompleteTitle', { count: incomplete }) : '',
        toCheck ? t('live.toCheckLine', { count: toCheck }) : '',
      ].filter(Boolean).join(', ')}
      style={{ alignItems: 'flex-end', gap: scaleUI(2), flexShrink: 0 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleUI(6) }}>
        <Icon name="alert-triangle" size={20} color={restTimerColors.warning} />
        <Text style={{ ...typeScale.metricLarge, color: theme.textPrimary }}>{incomplete + toCheck}</Text>
      </View>
      {lines.map((line) => (
        <Text key={line} style={{ ...typeScale.supporting, color: theme.textSecondary }}>{line}</Text>
      ))}
    </View>
  );
}
