import type { RefObject } from 'react';
import { Alert, Platform, type View } from 'react-native';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';

/** Web capture (html2canvas) has no tmpfile result and is unreliable, so only native shares. */
export function canShareWorkoutImage(): Promise<boolean> {
  return Platform.OS === 'web' ? Promise.resolve(false) : Sharing.isAvailableAsync();
}

/**
 * Captures the card as a PNG with transparent corners and opens the share sheet.
 * The ref is the card itself and no size is passed, so the image is the card's own
 * 360 pt layout at device density, not the scaled preview. Dismissing the sheet
 * resolves normally.
 */
export async function shareWorkoutImage(card: RefObject<View | null>): Promise<void> {
  try {
    if (!card.current) throw new Error('The card is not ready yet.');
    const uri = await captureRef(card, { format: 'png', result: 'tmpfile' });
    await Sharing.shareAsync(uri, {
      mimeType: 'image/png',
      UTI: 'public.png',
      dialogTitle: 'Share workout',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    Alert.alert('Could not share', message || 'The workout image could not be shared.');
  }
}
