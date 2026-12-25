import { ForgePressable as Pressable } from './ForgePressable';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { HeaderAction } from './HeaderAction';
import { HeaderActionGroup, joinedHeaderAction } from './HeaderActionGroup';
import { Icon } from './Icon';
import { pressedFeedback } from './pressFeedback';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { useForgeReducedMotion } from '../../theme/motion';

interface HeaderEditActionsProps {
  editing: boolean;
  onToggleEdit: () => void;
  onAdd: () => void;
  editLabel: string;
  doneLabel: string;
  addLabel: string;
  /** Wrap the add button so an anchored menu can measure it as its anchor. */
  addRef?: React.Ref<View>;
  testID?: string;
}

/** The check pill that replaces the edit/add pill while a header is in edit mode. */
export function HeaderDonePill({
  accessibilityLabel,
  onPress,
}: {
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const theme = useForgeTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [
        styles.donePill,
        { backgroundColor: theme.colorScheme === 'dark' ? theme.surfaceMuted : theme.surface },
        pressed && pressedFeedback,
      ]}
    >
      <Icon name="check" size={22} color={theme.ink} weight="bold" />
    </Pressable>
  );
}

/**
 * The morphing edit/add control that lives at a tab header's top-right. Both
 * states share one fixed pill slot and are absolutely stacked, so toggling
 * crossfades in place rather than sliding two pills apart. While editing the
 * whole pill becomes a single Done control with the same footprint, so there is
 * no add button to tap by mistake. Shared by the Dashboard and Plans headers.
 */
export function HeaderEditActions({
  editing,
  onToggleEdit,
  onAdd,
  editLabel,
  doneLabel,
  addLabel,
  addRef,
  testID,
}: HeaderEditActionsProps) {
  const reducedMotion = useForgeReducedMotion();
  const enter = reducedMotion ? undefined : FadeIn.duration(180);
  const exit = reducedMotion ? undefined : FadeOut.duration(140);
  const addAction = (
    <HeaderAction
      accessibilityLabel={addLabel}
      icon="add"
      iconSize={22}
      iconOnly
      variant="ghost"
      style={joinedHeaderAction}
      onPress={onAdd}
    />
  );

  return (
    <View style={styles.morphSlot}>
      {editing ? (
        <Animated.View key="done" entering={enter} exiting={exit} style={StyleSheet.absoluteFill}>
          <HeaderDonePill accessibilityLabel={doneLabel} onPress={onToggleEdit} />
        </Animated.View>
      ) : (
        <Animated.View key="group" entering={enter} exiting={exit} style={StyleSheet.absoluteFill}>
          <HeaderActionGroup testID={testID}>
            <HeaderAction
              accessibilityLabel={editLabel}
              icon="note"
              iconSize={20}
              iconOnly
              variant="ghost"
              style={joinedHeaderAction}
              onPress={onToggleEdit}
            />
            {addRef ? (
              <View ref={addRef} collapsable={false}>
                {addAction}
              </View>
            ) : (
              addAction
            )}
          </HeaderActionGroup>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Fixed pill footprint (the joined edit+add group width) that both states
  // stack inside, so the swap crossfades in place instead of resizing.
  morphSlot: { width: 90, height: 44 },
  donePill: {
    width: '100%',
    height: '100%',
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
