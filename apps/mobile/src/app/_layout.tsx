import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { IntroVideo } from '@/components/IntroVideo';
import { resumeAccount } from '@/lib/account';
import { actions, hydrate, useStore } from '@/lib/store';
import { colors, fonts } from '@/lib/theme';
import { loadFishKey } from '@/lib/voice/session';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });
  const hydrated = useStore((s) => s.hydrated);
  const seenLaunch = useStore((s) => s.seenLaunchIntro);
  const [introDone, setIntroDone] = useState(false);

  useEffect(() => {
    hydrate().then(resumeAccount); // signed in → tasks and the timer start syncing with the Mac and the web
    loadFishKey(); // warm the Keychain read so the first spoken reply doesn't wait on it
  }, []);

  const ready = fontsLoaded && hydrated;
  useEffect(() => {
    // The splash is the same paper color + mark, so splash → intro video is seamless.
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.paper }} />;

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.paper },
          headerStyle: { backgroundColor: colors.paper },
          headerShadowVisible: false,
          headerTitleStyle: { fontFamily: fonts.semibold, color: colors.ink },
          headerTintColor: colors.ember,
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        <Stack.Screen name="settings" options={{ presentation: 'modal', headerShown: true, title: 'Settings' }} />
        <Stack.Screen name="account" options={{ presentation: 'modal', headerShown: true, title: 'Account' }} />
        <Stack.Screen name="key" options={{ presentation: 'modal', headerShown: true, title: 'Your own key' }} />
        <Stack.Screen name="voice" options={{ presentation: 'modal', headerShown: true, title: 'Voice' }} />
        <Stack.Screen name="consent" options={{ presentation: 'modal', headerShown: true, title: 'Your OK' }} />
      </Stack>
      {!introDone && (
        <IntroVideo
          variant={seenLaunch ? 'signature' : 'launch'}
          onDone={() => {
            if (!seenLaunch) actions.markLaunchIntroSeen();
            setIntroDone(true);
          }}
        />
      )}
    </SafeAreaProvider>
  );
}
