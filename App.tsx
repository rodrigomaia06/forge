import React, { useEffect } from 'react';
import { InteractionManager, Platform } from 'react-native';
import { useFonts } from 'expo-font';
import { embeddedFontsReady } from './src/theme/fonts';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
} from '@expo-google-fonts/manrope';

import { AppNavigator } from './src/navigation/AppNavigator';
import { WorkoutProvider } from './src/state/WorkoutContext';
import { SettingsProvider } from './src/state/SettingsContext';
import { LanguageProvider } from './src/state/LanguageContext';
import { PlansProvider } from './src/state/PlansContext';
import { ForgeThemeProvider, useForgeTheme } from './src/theme/ThemeProvider';
import { ExerciseCatalogProvider } from './src/state/ExerciseCatalogContext';
import { ForgeLoadingScreen } from './src/components/ForgeLoadingScreen';
import { RestTimerProvider } from './src/state/RestTimerContext';
import { BackupScheduler } from './src/state/BackupScheduler';
import { NoticeProvider } from './src/state/NoticeContext';

export default function App() {
  const [fontsLoaded] = useFonts(
    embeddedFontsReady
      ? {}
      : {
          Manrope_400Regular,
          Manrope_500Medium,
          Manrope_600SemiBold,
          Manrope_700Bold,
        },
  );

  useEffect(() => {
    // RN Web's virtualized lists queue work through InteractionManager. A bounded
    // timer budget prevents idle callbacks from starving after continuous gestures.
    if (Platform.OS === 'web') InteractionManager.setDeadline(8);
  }, []);

  if (!fontsLoaded) return <ForgeLoadingScreen />;

  return (
    <SettingsProvider>
      <LanguageProvider>
        <ForgeThemeProvider>
          <ThemedApp />
        </ForgeThemeProvider>
      </LanguageProvider>
    </SettingsProvider>
  );
}

function ThemedApp() {
  const theme = useForgeTheme();
  const rootStyle = { flex: 1, backgroundColor: theme.background };

  return (
    <GestureHandlerRootView testID="app-root" style={rootStyle}>
      <SafeAreaProvider style={rootStyle}>
        <NoticeProvider>
          <ExerciseCatalogProvider>
            <PlansProvider>
              <WorkoutProvider>
                <RestTimerProvider>
                  <AppNavigator />
                  <BackupScheduler />
                </RestTimerProvider>
              </WorkoutProvider>
            </PlansProvider>
          </ExerciseCatalogProvider>
        </NoticeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
