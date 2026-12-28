import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { currentTranslate } from '../i18n/translate';

type ForgeRestTimerLiveActivityModule = {
  /** `texts` is what the native surface shows; without it both platforms show their English text. */
  syncAsync(startAt: number, endAt: number, keepRunning: boolean, texts: Record<string, string>): Promise<void>;
  stopAsync(): Promise<void>;
};

/**
 * The same native contract backs both platforms: ActivityKit on iOS and an
 * ongoing chronometer-countdown notification on Android. Expo Go has no local
 * Forge module, so the optional lookup returns null there and the ordinary timer
 * (and the completion alert) remain fully usable.
 */
function getRestTimerLiveActivityModule(): ForgeRestTimerLiveActivityModule | null {
  if (Platform.OS === 'web') return null;
  return requireOptionalNativeModule<ForgeRestTimerLiveActivityModule>('ForgeRestTimerLiveActivity');
}

/**
 * Keeps Forge's direct ActivityKit surface synchronized with timestamp state.
 * Its SwiftUI date interval continues counting while JavaScript is suspended.
 * With keepRunning off there is no overdue count: iOS freezes at 0:00 and the
 * activity is removed when JS ends the rest; Android removes the notification at
 * expiry through setTimeoutAfter.
 */
export async function syncRestTimerLiveActivity({
  endAt,
  duration,
  keepRunning,
}: {
  endAt: number | null;
  duration: number;
  keepRunning: boolean;
}): Promise<void> {
  const module = getRestTimerLiveActivityModule();
  if (!module) return;
  if (!endAt || duration <= 0) {
    await module.stopAsync();
    return;
  }
  const t = currentTranslate();
  await module.syncAsync(endAt - duration * 1000, endAt, keepRunning, {
    label: t('notifications.liveLabel'),
    resting: t('notifications.liveResting'),
    channel: t('notifications.liveChannel'),
    channelDescription: t('notifications.liveChannelDescription'),
  });
}
